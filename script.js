const API_KEY = '7770b866502e2b12ef91772124cb2858';
const API_URL = 'https://api.openweathermap.org/data/2.5';
const DEFAULT_CITY = 'Бишкек';

const $ = (selector) => document.querySelector(selector);

const form = $('.search');
const input = $('.input');
const geoBtn = $('.btn-geo');
const recent = $('.recent');
const statusText = $('.status');
const loader = $('.loader');
const content = $('.content');
const sky = $('.sky');

let controller; // отменяет предыдущий запрос, чтобы старый ответ не перетёр новый

// API отдаёт время в UTC и смещение города в секундах
const cityDate = (unix, offset) => new Date((unix + offset) * 1000);
const format = (date, options) => date.toLocaleString('ru-RU', { ...options, timeZone: 'UTC' });
const time = (unix, offset) => format(cityDate(unix, offset), { hour: '2-digit', minute: '2-digit' });
const temp = (value) => `${Math.round(value)}°`;

const ICONS = {
    '01': '☀️', '02': '🌤️', '03': '⛅', '04': '☁️', '09': '🌧️',
    '10': '🌦️', '11': '⛈️', '13': '❄️', '50': '🌫️',
};

const icon = (code) => {
    if (code === '01n') return '🌙';
    return ICONS[code.slice(0, 2)] || '🌡️';
};

const themeFor = (code) => {
    const group = code.slice(0, 2);
    if (group === '09' || group === '10') return 'rain';
    if (group === '11') return 'storm';
    if (group === '13') return 'snow';
    if (group === '50' || group === '03' || group === '04') return 'clouds';
    return code.endsWith('n') ? 'night' : 'clear';
};

async function request(endpoint, params, signal) {
    const query = new URLSearchParams({ ...params, appid: API_KEY, units: 'metric', lang: 'ru' });
    const response = await fetch(`${API_URL}/${endpoint}?${query}`, { signal });

    if (response.status === 404) throw new Error('Город не найден. Проверьте название.');
    if (!response.ok) throw new Error('Сервис погоды недоступен. Попробуйте позже.');

    return response.json();
}

async function loadWeather(params) {
    controller?.abort();
    controller = new AbortController();
    const { signal } = controller;

    statusText.textContent = '';
    loader.hidden = false;

    try {
        const [current, forecast] = await Promise.all([
            request('weather', params, signal),
            request('forecast', params, signal),
        ]);
        renderCurrent(current);
        renderHourly(forecast);
        renderDaily(forecast);
        saveCity(current.name);
        showContent();
        loader.hidden = true;
    } catch (error) {
        if (error.name === 'AbortError') return;
        loader.hidden = true;
        // TypeError приходит от fetch, когда нет сети
        statusText.textContent = error instanceof TypeError
            ? 'Нет соединения с интернетом.'
            : error.message;
    }
}

// перезапуск анимации появления при каждом новом городе
function showContent() {
    content.hidden = true;
    void content.offsetWidth;
    content.hidden = false;
}

function renderCurrent(data) {
    const { main, weather, wind, sys, timezone, dt } = data;

    $('.city').textContent = `${data.name}, ${sys.country}`;
    $('.date').textContent = format(cityDate(dt, timezone), {
        weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
    });
    $('.desc').textContent = weather[0].description;
    $('.icon').textContent = icon(weather[0].icon);
    $('.feels').textContent = temp(main.feels_like);
    $('.humd').textContent = `${main.humidity} %`;
    $('.wind').textContent = `${wind.speed.toFixed(1)} м/с`;
    $('.pressure').textContent = `${Math.round(main.pressure * 0.750062)} мм`;
    $('.sunrise').textContent = time(sys.sunrise, timezone);
    $('.sunset').textContent = time(sys.sunset, timezone);

    animateNumber($('.deg'), Math.round(main.temp));
    setTheme(themeFor(weather[0].icon));
}

function renderHourly({ list, city }) {
    $('.hourly').replaceChildren(...list.slice(0, 8).map((item, index) => {
        const li = createItem(index, [
            time(item.dt, city.timezone),
            icon(item.weather[0].icon),
            temp(item.main.temp),
        ]);
        li.title = item.weather[0].description;
        return li;
    }));
}

function renderDaily({ list, city }) {
    const days = new Map();

    list.forEach((item) => {
        const key = cityDate(item.dt, city.timezone).toISOString().slice(0, 10);
        if (!days.has(key)) days.set(key, []);
        days.get(key).push(item);
    });

    const rows = [...days.values()].map((items, index) => {
        // значок берём из середины дня
        const middle = items[Math.floor(items.length / 2)];
        const li = createItem(index, [
            format(cityDate(items[0].dt, city.timezone), { weekday: 'short', day: 'numeric', month: 'short' }),
            icon(middle.weather[0].icon.replace('n', 'd')),
            middle.weather[0].description,
            `${temp(Math.min(...items.map((i) => i.main.temp_min)))} / ${temp(Math.max(...items.map((i) => i.main.temp_max)))}`,
        ]);
        return li;
    });

    $('.daily').replaceChildren(...rows);
}

function createItem(index, values) {
    const li = document.createElement('li');
    li.style.setProperty('--i', index);
    values.forEach((value) => {
        const span = document.createElement('span');
        span.textContent = value;
        li.append(span);
    });
    return li;
}

function animateNumber(element, target) {
    cancelAnimationFrame(element.frame);
    const start = performance.now();
    const duration = 800;

    const step = (now) => {
        const progress = Math.min(Math.max((now - start) / duration, 0), 1);
        element.textContent = `${Math.round(target * (1 - (1 - progress) ** 3))}°C`;
        if (progress < 1) element.frame = requestAnimationFrame(step);
    };
    element.frame = requestAnimationFrame(step);
}

// фон и частицы (дождь, снег, облака, звёзды) под текущую погоду
function setTheme(theme) {
    document.body.dataset.theme = theme;

    const effects = {
        rain: ['drop', 80], storm: ['drop', 120], snow: ['flake', 60],
        clouds: ['cloud', 6], night: ['star', 70], clear: ['sun', 1],
    };
    const [type, count] = effects[theme];

    sky.replaceChildren(...Array.from({ length: count }, () => {
        const particle = document.createElement('i');
        particle.className = type;
        particle.style.setProperty('--x', Math.random());
        particle.style.setProperty('--y', Math.random());
        particle.style.setProperty('--r', Math.random());
        return particle;
    }));
}

// localStorage может быть недоступен или повреждён
function getCities() {
    try {
        const cities = JSON.parse(localStorage.getItem('cities'));
        return Array.isArray(cities) ? cities : [];
    } catch {
        return [];
    }
}

function saveCity(name) {
    const cities = [name, ...getCities().filter((c) => c !== name)].slice(0, 5);
    try {
        localStorage.setItem('cities', JSON.stringify(cities));
    } catch {
        // без хранилища сайт работает, просто не помнит города
    }
    renderRecent(cities);
}

function renderRecent(cities) {
    recent.replaceChildren(...cities.map((name) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'chip';
        button.textContent = name;
        button.addEventListener('click', () => loadWeather({ q: name }));
        return button;
    }));
}

form.addEventListener('submit', (event) => {
    event.preventDefault();
    const value = input.value.trim();

    if (!value) {
        statusText.textContent = 'Введите название города.';
        input.focus();
        return;
    }
    loadWeather({ q: value });
});

geoBtn.addEventListener('click', () => {
    if (!navigator.geolocation) {
        statusText.textContent = 'Браузер не поддерживает геолокацию.';
        return;
    }
    statusText.textContent = 'Определяю местоположение…';
    navigator.geolocation.getCurrentPosition(
        ({ coords }) => loadWeather({ lat: coords.latitude, lon: coords.longitude }),
        () => { statusText.textContent = 'Не удалось определить местоположение.'; },
        { timeout: 10000 },
    );
});

const saved = getCities();
renderRecent(saved);
loadWeather({ q: saved[0] || DEFAULT_CITY });
