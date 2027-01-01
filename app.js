"use strict";

const GEOCODING_API =
    "https://geocoding-api.open-meteo.com/v1/search";

const FORECAST_API =
    "https://api.open-meteo.com/v1/forecast";

const STORAGE_KEY = "sarmila-weather-last-city";

const form = document.getElementById("sarmila-form");
const input = document.getElementById("sarmila-city");
const button = document.getElementById("sarmila-search");
const inputHint = document.getElementById("sarmila-input-hint");
const status = document.getElementById("sarmila-status");
const results = document.getElementById("sarmila-results");
const currentCard = document.getElementById("sarmila-current");
const forecast = document.getElementById("sarmila-forecast");

const WEATHER_CODES = {
    0: ["Clear", "clear"],
    1: ["Mostly clear", "clear"],
    2: ["Partly cloudy", "partly"],
    3: ["Cloudy", "cloud"],
    45: ["Fog", "fog"],
    48: ["Freezing fog", "fog"],
    51: ["Light drizzle", "rain"],
    53: ["Drizzle", "rain"],
    55: ["Heavy drizzle", "rain"],
    56: ["Freezing drizzle", "rain"],
    57: ["Heavy freezing drizzle", "rain"],
    61: ["Light rain", "rain"],
    63: ["Rain", "rain"],
    65: ["Heavy rain", "rain"],
    66: ["Freezing rain", "rain"],
    67: ["Heavy freezing rain", "rain"],
    71: ["Light snow", "snow"],
    73: ["Snow", "snow"],
    75: ["Heavy snow", "snow"],
    77: ["Snow grains", "snow"],
    80: ["Light showers", "rain"],
    81: ["Rain showers", "rain"],
    82: ["Heavy showers", "rain"],
    85: ["Snow showers", "snow"],
    86: ["Heavy snow showers", "snow"],
    95: ["Thunderstorm", "storm"],
    96: ["Storm with hail", "storm"],
    97: ["Heavy thunderstorm", "storm"],
    99: ["Severe storm with hail", "storm"]
};

const WEATHER_ICONS = {
    clear: "☀︎",
    night: "☾",
    partly: "⛅︎",
    cloud: "☁︎",
    fog: "≋",
    rain: "☂︎",
    snow: "❄︎",
    storm: "ϟ",
    unknown: "—"
};

let loading = false;
let validationTimer;

function createElement(tag, className = "", text = "") {
    const element = document.createElement(tag);

    if (className) {
        element.className = className;
    }

    if (text !== "") {
        element.textContent = text;
    }

    return element;
}

function showStatus(message, state = "") {
    status.textContent = message;
    status.className = "sarmila-status";

    if (state) {
        status.classList.add("sarmila-" + state);
    }
}

function setLoading(value) {
    loading = value;
    button.disabled = value;
    button.textContent = value ? "Loading..." : "Search weather";

    results.setAttribute(
        "aria-busy",
        String(value)
    );
}

function validateCity(name) {
    if (!name) {
        return "Type a city name.";
    }

    if (
        name.length < 2 ||
        name.length > 80 ||
        !/\p{L}/u.test(name)
    ) {
        return "Enter a valid city name between 2 and 80 characters.";
    }

    return "";
}

function updateInputHint(message = "") {
    inputHint.textContent =
        message ||
        "Enter a city name or a city and country.";

    inputHint.classList.toggle(
        "sarmila-invalid",
        Boolean(message)
    );

    input.setAttribute(
        "aria-invalid",
        String(Boolean(message))
    );
}

async function fetchJson(url, failureMessage) {
    const controller = new AbortController();

    const timeout = setTimeout(() => {
        controller.abort();
    }, 12000);

    try {
        const response = await fetch(url, {
            signal: controller.signal
        });

        if (!response.ok) {
            throw new Error(failureMessage);
        }

        try {
            return await response.json();
        } catch (error) {
            if (error.name === "AbortError") {
                throw error;
            }

            throw new Error(
                "The weather service returned invalid data."
            );
        }
    } catch (error) {
        if (error.name === "AbortError") {
            throw new Error(
                "The request timed out. Please try again."
            );
        }

        if (error instanceof TypeError) {
            throw new Error(
                "Network problem. Check your internet connection."
            );
        }

        throw error;
    } finally {
        clearTimeout(timeout);
    }
}

async function findCity(name) {
    const url = GEOCODING_API +
        "?count=1&language=en&format=json&name=" +
        encodeURIComponent(name);

    const data = await fetchJson(
        url,
        "The city search service is not responding."
    );

    if (
        !Array.isArray(data?.results) ||
        data.results.length === 0
    ) {
        throw new Error(
            "City not found. Try another spelling or add the country."
        );
    }

    const city = data.results[0];

    if (
        !city ||
        typeof city.name !== "string" ||
        !Number.isFinite(city.latitude) ||
        !Number.isFinite(city.longitude)
    ) {
        throw new Error(
            "Location data is unavailable for this city."
        );
    }

    return {
        name: city.name,
        region: city.admin1 || "",
        country: city.country || "",
        lat: city.latitude,
        lon: city.longitude
    };
}

async function getWeather(lat, lon) {
    const parameters = new URLSearchParams({
        latitude: String(lat),
        longitude: String(lon),

        current:
            "temperature_2m,weather_code,relative_humidity_2m,apparent_temperature,wind_speed_10m,is_day",

        daily:
            "weather_code,temperature_2m_max,temperature_2m_min",

        forecast_days: "5",
        timezone: "auto",
        temperature_unit: "celsius",
        wind_speed_unit: "kmh"
    });

    const weather = await fetchJson(
        FORECAST_API + "?" + parameters.toString(),
        "Could not load the forecast. Please try again."
    );

    const daily = weather?.daily;

    if (
        !Number.isFinite(weather?.current?.temperature_2m) ||
        !daily ||
        ![
            "time",
            "weather_code",
            "temperature_2m_max",
            "temperature_2m_min"
        ].every(key =>
            Array.isArray(daily[key]) &&
            daily[key].length >= 5
        )
    ) {
        throw new Error(
            "The weather service did not provide a complete forecast."
        );
    }

    return weather;
}

function getCondition(code) {
    return WEATHER_CODES[code] ||
        ["Unknown conditions", "unknown"];
}

function createWeatherIcon(code, isDay = 1, extraClass = "") {
    let type = getCondition(code)[1];

    if (type === "clear" && isDay === 0) {
        type = "night";
    }

    const icon = createElement(
        "span",
        "sarmila-weather-icon " + extraClass,
        WEATHER_ICONS[type]
    );

    icon.dataset.weather = type;
    icon.setAttribute("aria-hidden", "true");

    return icon;
}

function formatValue(value, unit) {
    return Number.isFinite(value)
        ? Math.round(value) + unit
        : "Unavailable";
}

function formatDate(date) {
    const day = new Date(date + "T12:00:00Z");

    if (Number.isNaN(day.getTime())) {
        return "Date unavailable";
    }

    return day.toLocaleDateString("en-IN", {
        weekday: "short",
        month: "short",
        day: "numeric",
        timeZone: "UTC"
    });
}

function addMetric(group, label, value) {
    const metric = createElement(
        "div",
        "sarmila-metric"
    );

    metric.append(
        createElement("dt", "", label),
        createElement("dd", "", value)
    );

    group.append(metric);
}

function renderCurrent(city, weather) {
    const data = weather.current;

    const information = createElement(
        "div",
        "sarmila-current-info"
    );

    const location = [
        ...new Set(
            [city.name, city.region, city.country]
                .filter(Boolean)
        )
    ].join(", ");

    const date = typeof data.time === "string"
        ? data.time.replace("T", " ") + " local time"
        : "";

    const reading = createElement(
        "div",
        "sarmila-current-reading"
    );

    reading.append(
        createWeatherIcon(
            data.weather_code,
            data.is_day,
            "sarmila-current-icon"
        ),

        createElement(
            "span",
            "sarmila-temperature",
            formatValue(data.temperature_2m, "°C")
        )
    );

    information.append(
        createElement("h2", "", location),

        createElement(
            "p",
            "sarmila-location-detail",
            date
        ),

        reading,

        createElement(
            "p",
            "sarmila-condition",
            getCondition(data.weather_code)[0]
        )
    );

    const metrics = createElement(
        "dl",
        "sarmila-metrics"
    );

    addMetric(
        metrics,
        "Feels like",
        formatValue(data.apparent_temperature, "°C")
    );

    addMetric(
        metrics,
        "Humidity",
        formatValue(data.relative_humidity_2m, "%")
    );

    addMetric(
        metrics,
        "Wind",
        formatValue(data.wind_speed_10m, " km/h")
    );

    currentCard.replaceChildren(information, metrics);
}

function renderForecast(weather) {
    const daily = weather.daily;

    forecast.replaceChildren();

    daily.time.slice(0, 5).forEach((date, index) => {
        const card = createElement(
            "article",
            "sarmila-forecast-card"
        );

        const code = daily.weather_code[index];

        const temperatures = createElement(
            "div",
            "sarmila-high-low"
        );

        temperatures.append(
            createElement(
                "span",
                "",
                "High " +
                formatValue(
                    daily.temperature_2m_max[index],
                    "°"
                )
            ),

            createElement(
                "span",
                "sarmila-low",
                "Low " +
                formatValue(
                    daily.temperature_2m_min[index],
                    "°"
                )
            )
        );

        card.append(
            createElement(
                "h3",
                "sarmila-day",
                index === 0
                    ? "Today · " + formatDate(date)
                    : formatDate(date)
            ),

            createWeatherIcon(
                code,
                1,
                "sarmila-forecast-icon"
            ),

            createElement(
                "p",
                "sarmila-day-condition",
                getCondition(code)[0]
            ),

            temperatures
        );

        forecast.append(card);
    });
}

function rememberCity(name) {
    try {
        localStorage.setItem(
            STORAGE_KEY,
            name
        );
    } catch (error) {
        return;
    }
}

function loadLastCity() {
    try {
        return localStorage.getItem(STORAGE_KEY) || "";
    } catch (error) {
        return "";
    }
}

async function searchWeather(name) {
    if (loading) {
        return;
    }

    name = name.trim();

    const validationError = validateCity(name);

    if (validationError) {
        results.hidden = true;
        updateInputHint(validationError);
        showStatus(validationError, "error");
        input.focus();
        return;
    }

    updateInputHint();
    setLoading(true);
    results.hidden = true;

    showStatus(
        "Loading weather for " + name + "...",
        "loading"
    );

    try {
        const city = await findCity(name);

        const weather = await getWeather(
            city.lat,
            city.lon
        );

        renderCurrent(city, weather);
        renderForecast(weather);

        results.hidden = false;

        showStatus(
            "Weather loaded for " + city.name + ".",
            "success"
        );

        rememberCity(name);
    } catch (error) {
        showStatus(
            error.message ||
            "Unable to load weather. Please try again.",
            "error"
        );

        results.hidden = true;
    } finally {
        setLoading(false);
    }
}

form.addEventListener("submit", event => {
    event.preventDefault();
    clearTimeout(validationTimer);
    searchWeather(input.value.trim());
});

input.addEventListener("input", () => {
    clearTimeout(validationTimer);

    validationTimer = setTimeout(() => {
        const name = input.value.trim();

        updateInputHint(
            name ? validateCity(name) : ""
        );
    }, 350);
});

const lastCity = loadLastCity();

if (lastCity && !validateCity(lastCity)) {
    input.value = lastCity;
    searchWeather(lastCity);
}