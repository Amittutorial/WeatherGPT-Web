/* =============================================================
   WEATHERGPT — INDIA'S INTELLIGENT WEATHER COMPANION
   COMPLETE FRONTEND JAVASCRIPT
   APIs: Open-Meteo (weather + air quality) · Nominatim (geocoding)
   All data is live. No mock data in production flows.
   ============================================================= */

"use strict";


/* =============================================================
   API ENDPOINTS  (all free — no key required)
   ============================================================= */

const API = {
    WEATHER:   "https://api.open-meteo.com/v1/forecast",
    GEO:       "https://geocoding-api.open-meteo.com/v1/search",
    PHOTON:    "https://photon.komoot.io/api/",
    AQI:       "https://air-quality-api.open-meteo.com/v1/air-quality",
    NOMINATIM: "https://nominatim.openstreetmap.org/search",
    REVERSE:   "https://nominatim.openstreetmap.org/reverse",
    RADAR:     "https://api.rainviewer.com/public/weather-maps.json",
};

const BACKEND = {
    HEALTH:       "/api/health",
    GEOCODE:      "/api/geocode",
    WEATHER:      "/api/weather",
    AQI:          "/api/aqi",
    AI:           "/api/ai",
    RADAR:        "/api/radar",
    WEATHER_TILE: "/api/weather-tile",
    MAP_TILE:     "/api/map-tile",
};

const REQUEST_TIMEOUT_MS = 15000;


/* =============================================================
   GLOBAL STATE
   ============================================================= */

const State = {
    weather:         null,
    location:        null,
    aqi:             null,
    isCelsius:       true,
    profession:      "Student",
    map:             null,
    mapMarker:       null,
    baseTileLayer:   null,
    mapCityMarkers:  [],
    mapTileLayer:    null,
    currentMapLayer: "radar",
    radar: {
        host:      "https://tilecache.rainviewer.com",
        frames:    [],
        index:     0,
        playing:   false,
        timer:     null,
    },
    indiaCitiesData: [],
    savedLocations:  [],
    searchTimer:     null,
    isLoading:       false,
    istTimer:        null,
    backend: {
        available:   false,
        openweather: false,
        gemini:      false,
        maptiler:    false,
        rainviewer:  true,
    },
};


/* =============================================================
   INDIA MAJOR CITIES (for India Dashboard)
   ============================================================= */

const INDIA_CITIES = [
    { name: "Delhi",      lat: 28.6139, lon: 77.2090, state: "Delhi" },
    { name: "Mumbai",     lat: 19.0760, lon: 72.8777, state: "Maharashtra" },
    { name: "Bengaluru",  lat: 12.9716, lon: 77.5946, state: "Karnataka" },
    { name: "Chennai",    lat: 13.0827, lon: 80.2707, state: "Tamil Nadu" },
    { name: "Kolkata",    lat: 22.5726, lon: 88.3639, state: "West Bengal" },
    { name: "Hyderabad",  lat: 17.3850, lon: 78.4867, state: "Telangana" },
    { name: "Ahmedabad",  lat: 23.0225, lon: 72.5714, state: "Gujarat" },
    { name: "Jaipur",     lat: 26.9124, lon: 75.7873, state: "Rajasthan" },
    { name: "Lucknow",    lat: 26.8467, lon: 80.9462, state: "Uttar Pradesh" },
    { name: "Chandigarh", lat: 30.7333, lon: 76.7794, state: "Punjab" },
    { name: "Bhopal",     lat: 23.2599, lon: 77.4126, state: "Madhya Pradesh" },
    { name: "Patna",      lat: 25.5941, lon: 85.1376, state: "Bihar" },
];


/* =============================================================
   DOM HELPERS
   ============================================================= */

const $ = (id) => document.getElementById(id);
const $$ = (sel, root = document) => root.querySelector(sel);

function setText(id, value) {
    const el = $(id);
    if (!el) return;
    el.textContent = (value === null || value === undefined || value === "") ? "--" : String(value);
}

function safeNum(v) {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
}

function fmtNum(v, dec = 0) {
    const n = safeNum(v);
    return n === null ? "--" : n.toFixed(dec);
}

function escapeHTML(s) {
    return String(s || "")
        .replace(/&/g,"&amp;")
        .replace(/</g,"&lt;")
        .replace(/>/g,"&gt;")
        .replace(/"/g,"&quot;");
}


/* =============================================================
   TEMPERATURE FORMATTING
   ============================================================= */

function fmtTemp(celsius) {
    const v = safeNum(celsius);
    if (v === null) return "--";
    if (State.isCelsius) return `${Math.round(v)}°C`;
    return `${Math.round(v * 9 / 5 + 32)}°F`;
}

function toggleTemperatureUnit() {
    State.isCelsius = !State.isCelsius;
    const lbl = $("unitLabel");
    if (lbl) lbl.textContent = State.isCelsius ? "°C" : "°F";
    setText("tempUnit", State.isCelsius ? "°C" : "°F");
    if (State.weather) refreshAllTemperatureDisplays();
}

function refreshAllTemperatureDisplays() {
    if (!State.weather) return;
    updateCurrentWeather(State.weather, State.location);
    updateDetailsPanel(State.weather);
    updateHourlyForecast(State.weather);
    updateDailyForecast(State.weather);
    updateWeatherStory(State.weather);
    updateHeroWeather(State.weather);
    updateProfessionAdvice(State.weather);
    updateFarming(State.weather);
    if (State.indiaCitiesData.length) renderIndiaDashboard();
    renderMapCityMarkers();
}


/* =============================================================
   TIME HELPERS — IST (Asia/Kolkata)
   ============================================================= */

function nowIST() {
    return new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" }));
}

function fmtTime(val) {
    if (!val) return "--";
    const d = new Date(val);
    if (isNaN(d.getTime())) return "--";
    return d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true });
}

function fmtDay(val, idx) {
    if (idx === 0) return "Today";
    if (!val) return "--";
    const d = new Date(`${val}T12:00:00`);
    if (isNaN(d.getTime())) return "--";
    return d.toLocaleDateString("en-IN", { weekday: "short" });
}

function fmtDate(val) {
    if (!val) return "--";
    const d = new Date(`${val}T12:00:00`);
    if (isNaN(d.getTime())) return "--";
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

function startISTClock() {
    if (State.istTimer) clearInterval(State.istTimer);
    function tick() {
        const el = $("istTime");
        if (!el) return;
        const ist = nowIST();
        el.textContent = ist.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true });
    }
    tick();
    State.istTimer = setInterval(tick, 1000);
}

function findCurrentHourIdx(times) {
    if (!Array.isArray(times) || !times.length) return 0;
    const now = Date.now();
    let best = 0, diff = Infinity;
    times.forEach((t, i) => {
        const d = Math.abs(new Date(t).getTime() - now);
        if (d < diff) { diff = d; best = i; }
    });
    return best;
}

function findHourByLocalHour(times, h) {
    if (!Array.isArray(times)) return -1;
    for (let i = 0; i < times.length; i++) {
        if (new Date(times[i]).getHours() === h) return i;
    }
    return -1;
}


/* =============================================================
   VISIBILITY FORMATTING
   ============================================================= */

function fmtVis(m) {
    const v = safeNum(m);
    if (v === null) return "--";
    return v >= 1000 ? `${(v / 1000).toFixed(1)} km` : `${Math.round(v)} m`;
}


/* =============================================================
   WEATHER CODE → TEXT / ICON
   ============================================================= */

const WMO_TEXT = {
    0:"Clear sky",1:"Mainly clear",2:"Partly cloudy",3:"Overcast",
    45:"Fog",48:"Rime fog",51:"Light drizzle",53:"Moderate drizzle",55:"Dense drizzle",
    56:"Freezing drizzle",57:"Heavy freezing drizzle",61:"Slight rain",63:"Moderate rain",
    65:"Heavy rain",66:"Light freezing rain",67:"Heavy freezing rain",71:"Slight snow",
    73:"Moderate snow",75:"Heavy snow",77:"Snow grains",80:"Slight showers",
    81:"Moderate showers",82:"Violent showers",85:"Slight snow showers",
    86:"Heavy snow showers",95:"Thunderstorm",96:"Thunderstorm + hail",99:"Thunderstorm + heavy hail"
};

function wmoText(code) {
    const v = safeNum(code);
    return (v !== null && WMO_TEXT[v]) ? WMO_TEXT[v] : "Weather unavailable";
}

function wmoIcon(code, isDay = 1) {
    const v = safeNum(code);
    if (v === null) return "fa-cloud";
    if (v === 0)         return isDay ? "fa-sun" : "fa-moon";
    if (v <= 2)          return isDay ? "fa-cloud-sun" : "fa-cloud-moon";
    if (v === 3)         return "fa-cloud";
    if (v <= 48)         return "fa-smog";
    if (v <= 67)         return "fa-cloud-rain";
    if (v <= 77)         return "fa-snowflake";
    if (v <= 82)         return "fa-cloud-showers-heavy";
    if (v <= 86)         return "fa-snowflake";
    return "fa-cloud-bolt";
}

function wmoBackground(code, isDay = 1) {
    const v = safeNum(code);
    if (v === null) return "linear-gradient(135deg, #07111F, #0b1728)";
    if (v === 0 && isDay)  return "linear-gradient(135deg, #1a4a7a, #2d7dd2, #07111F)";
    if (v === 0 && !isDay) return "linear-gradient(135deg, #07111F, #0d1f3c, #1a1a4e)";
    if (v <= 2)   return isDay ? "linear-gradient(135deg, #1a3a6a, #2868b8, #07111F)"
                               : "linear-gradient(135deg, #07111F, #0e1e3a, #1a2050)";
    if (v === 3)  return "linear-gradient(135deg, #1a2a3a, #2a3a4a, #07111F)";
    if (v <= 48)  return "linear-gradient(135deg, #1a2030, #2a3040, #07111F)";
    if (v <= 82)  return "linear-gradient(135deg, #0e2040, #1a3060, #07111F)";
    if (v >= 95)  return "linear-gradient(135deg, #1a1a2a, #0e1a2a, #07111F)";
    return "linear-gradient(135deg, #07111F, #0b1728)";
}


/* =============================================================
   PAGE LOADER
   ============================================================= */

function hideLoader() {
    const loader = $("pageLoader");
    if (!loader) return;
    loader.classList.add("hidden");
    setTimeout(() => { loader.style.display = "none"; }, 600);
}


/* =============================================================
   NAVBAR — SCROLL & ACTIVE
   ============================================================= */

function initNavbar() {
    const nav = $("navbar");
    if (!nav) return;

    window.addEventListener("scroll", () => {
        nav.classList.toggle("scrolled", window.scrollY > 20);
    }, { passive: true });

    window.addEventListener("resize", () => {
        if (window.innerWidth > 1024) closeMobileMenu();
    });

    // Active section highlighting
    const sections = document.querySelectorAll("section[id]");
    const links = document.querySelectorAll(".nav-link[data-section]");

    const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                const id = entry.target.id;
                links.forEach(l => {
                    l.classList.toggle("active", l.dataset.section === id);
                });
            }
        });
    }, { rootMargin: `-${68}px 0px -60% 0px`, threshold: 0 });

    sections.forEach(s => observer.observe(s));
}


/* =============================================================
   MOBILE MENU
   ============================================================= */

function toggleMobileMenu() {
    const menu = $("mobileMenu");
    const btn = $("hamburger");
    if (!menu || !btn) return;
    const isHidden = menu.hidden;
    menu.hidden = !isHidden;
    btn.classList.toggle("open", isHidden);
    btn.setAttribute("aria-expanded", String(isHidden));
}

function closeMobileMenu() {
    const menu = $("mobileMenu");
    const btn = $("hamburger");
    if (!menu || !btn) return;
    menu.hidden = true;
    btn.classList.remove("open");
    btn.setAttribute("aria-expanded", "false");
}


/* =============================================================
   THEME
   ============================================================= */

function initializeTheme() {
    const saved = localStorage.getItem("wgpt-theme") || "dark";
    applyTheme(saved);
}

function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    const icon = $("themeIcon");
    if (icon) {
        icon.className = theme === "light" ? "fa-solid fa-sun" : "fa-solid fa-moon";
    }
    localStorage.setItem("wgpt-theme", theme);
    updateBaseMapLayer();
}

function toggleTheme() {
    const current = document.documentElement.getAttribute("data-theme") || "dark";
    applyTheme(current === "dark" ? "light" : "dark");
}


/* =============================================================
   LOADING STATE
   ============================================================= */

function setLoading(on) {
    State.isLoading = on;
    const skeleton = $("weatherSkeleton");
    const grid     = $("currentWeatherGrid");
    const errorCard = $("errorCard");

    if (skeleton) skeleton.hidden = !on;
    if (grid)     grid.hidden     = on || !State.weather;
    if (errorCard && on) errorCard.hidden = true;
}


/* =============================================================
   ERROR HANDLING
   ============================================================= */

function showError(msg) {
    const card = $("errorCard");
    const msgEl = $("errorMessage");
    if (!card) return;
    card.hidden = false;
    if (msgEl) msgEl.textContent = msg || "Unable to load weather data.";
    hideLoader();
}

function hideError() {
    const card = $("errorCard");
    if (card) card.hidden = true;
}

function retryWeather() {
    if (State.location && Number.isFinite(State.location.latitude) && Number.isFinite(State.location.longitude)) {
        loadWeatherForLocation(State.location);
    } else if (State.location?.name) {
        searchCity(State.location.name);
    } else {
        getLocation();
    }
}

function showAlertBanner(msg) {
    const banner = $("alertBanner");
    const text   = $("alertBannerText");
    if (!banner || !text) return;
    text.textContent = msg;
    banner.hidden = false;
}

function closeAlertBanner() {
    const banner = $("alertBanner");
    if (banner) banner.hidden = true;
}


/* =============================================================
   GEOCODING
   ============================================================= */

async function fetchWithTimeout(url, options = {}) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);
    try {
        const res = await fetch(url, { ...options, signal: ctrl.signal });
        return res;
    } finally {
        clearTimeout(timer);
    }
}

async function geocodeCandidates(query) {
    const q = String(query || "").trim();
    if (!q) return [];

    // 1. Backend /api/geocode (OpenWeather Geo + ZIP + Open-Meteo + Nominatim with User-Agent)
    if (State.backend.available) {
        try {
            const res = await fetchWithTimeout(`${BACKEND.GEOCODE}?q=${encodeURIComponent(q)}`);
            if (res.ok) {
                const data = await res.json();
                if (Array.isArray(data?.results) && data.results.length) {
                    return data.results;
                }
            }
        } catch (e) {
            console.warn("Backend geocode fallback:", e.message);
        }
    }

    // 2. Open-Meteo geocoder
    try {
        const url = `${API.GEO}?name=${encodeURIComponent(q)}&count=10&language=en&format=json`;
        const res = await fetchWithTimeout(url);
        if (res.ok) {
            const data = await res.json();
            if (data?.results?.length) {
                const inList = data.results.filter(r => (r.country_code || "").toUpperCase() === "IN");
                const ordered = [...inList, ...data.results.filter(r => (r.country_code || "").toUpperCase() !== "IN")];
                return ordered.map(normalizeOpenMeteo);
            }
        }
    } catch (e) {
        console.warn("Open-Meteo geocoder:", e.message);
    }

    // 3. Photon (OSM CORS-friendly geocoder for Indian towns/tehsils/villages like Bakshi Ka Talab)
    try {
        const url = `${API.PHOTON}?q=${encodeURIComponent(q + " India")}&limit=6&lang=en`;
        const res = await fetchWithTimeout(url);
        if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data?.features) && data.features.length) {
                return data.features.map(normalizePhoton).filter(Boolean);
            }
        }
    } catch (e) {
        console.warn("Photon geocoder:", e.message);
    }

    // 4. Nominatim fallback
    try {
        const url = `${API.NOMINATIM}?q=${encodeURIComponent(q)}&format=json&addressdetails=1&limit=8&countrycodes=in`;
        const res = await fetchWithTimeout(url, { headers: { "Accept-Language": "en" } });
        if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data) && data.length) {
                return data.map(normalizeNominatim);
            }
        }
    } catch (e) {
        console.warn("Nominatim geocoder:", e.message);
    }

    return [];
}

async function geocodeLocation(query) {
    const list = await geocodeCandidates(query);
    if (!list.length) return null;
    const q = String(query || "").toLowerCase().trim();
    return list.find(r => (r.name || "").toLowerCase() === q) || list[0];
}

function normalizePhoton(f) {
    const coords = f?.geometry?.coordinates;
    const p = f?.properties || {};
    if (!Array.isArray(coords) || coords.length < 2) return null;
    const name = p.name || p.city || p.town || p.village || p.county || "Unknown";
    return {
        name,
        latitude:    safeNum(coords[1]),
        longitude:   safeNum(coords[0]),
        country:     p.country || "India",
        countryCode: p.countrycode || "IN",
        admin1:      p.state || "",
        district:    p.county || "",
        timezone:    "Asia/Kolkata",
        elevation:   null,
        type:        p.osm_value || "",
        displayName: [name, p.county, p.state, p.country].filter(Boolean).join(", "),
    };
}

function chooseBestOpenMeteo(results, query) {
    const q = query.toLowerCase().trim();
    return (
        results.find(r => (r.name || "").toLowerCase() === q) ||
        results.find(r => ["city","town","village","municipality","suburb"].includes((r.feature_code || "").toLowerCase())) ||
        results[0]
    );
}

function normalizeOpenMeteo(r) {
    return {
        name:        r.name || "Unknown",
        latitude:    safeNum(r.latitude),
        longitude:   safeNum(r.longitude),
        country:     r.country || "",
        countryCode: r.country_code || "",
        admin1:      r.admin1 || "",
        district:    r.admin2 || "",
        timezone:    r.timezone || "Asia/Kolkata",
        elevation:   safeNum(r.elevation),
        type:        r.feature_code || "",
        displayName: [r.name, r.admin2, r.admin1, r.country].filter(Boolean).join(", ")
    };
}

function normalizeNominatim(r) {
    const a = r.address || {};
    const name = a.city || a.town || a.village || a.municipality || a.suburb || a.county || r.display_name || "Unknown";
    return {
        name,
        latitude:    safeNum(r.lat),
        longitude:   safeNum(r.lon),
        country:     a.country || "India",
        countryCode: a.country_code || "in",
        admin1:      a.state || "",
        district:    a.state_district || a.county || "",
        timezone:    "Asia/Kolkata",
        elevation:   null,
        type:        r.type || "",
        displayName: r.display_name || name
    };
}


/* =============================================================
   CURRENT LOCATION (Geolocation API)
   ============================================================= */

function getLocation() {
    if (!navigator.geolocation) {
        showError("Geolocation is not supported by your browser.");
        return;
    }
    setLoading(true);
    hideError();
    navigator.geolocation.getCurrentPosition(
        async (pos) => {
            try {
                const lat = pos.coords.latitude;
                const lon = pos.coords.longitude;
                const loc  = await reverseGeocode(lat, lon);
                const name = loc?.name || "My Location";
                const finalLoc = loc || { name, latitude: lat, longitude: lon, displayName: name, timezone: "Asia/Kolkata", admin1: "", country: "India" };
                await loadWeatherForLocation(finalLoc);
            } catch (e) {
                showError(e.message || "Failed to load weather for your location.");
                setLoading(false);
            }
        },
        (err) => {
            setLoading(false);
            const msgs = { 1:"Location access denied.", 2:"Location unavailable.", 3:"Location request timed out." };
            showError(msgs[err.code] || "Unable to access your location.");
        },
        { timeout: 10000, maximumAge: 60000 }
    );
}

async function reverseGeocode(lat, lon) {
    try {
        const url = `${API.REVERSE}?lat=${lat}&lon=${lon}&format=json&addressdetails=1`;
        const res = await fetchWithTimeout(url, { headers: { "Accept-Language": "en" } });
        if (res.ok) {
            const data = await res.json();
            return normalizeNominatim(data);
        }
    } catch (e) {
        console.warn("Reverse geocode:", e.message);
    }
    return null;
}


/* =============================================================
   SEARCH
   ============================================================= */

async function loadWeatherForLocation(loc) {
    if (!loc || !Number.isFinite(loc.latitude) || !Number.isFinite(loc.longitude)) {
        throw new Error("Invalid coordinates for this location.");
    }

    setLoading(true);
    hideError();

    try {
        State.location = loc;
        updateLocationUI(loc);

        const [weather] = await Promise.all([
            loadWeather(loc.latitude, loc.longitude),
            loadAirQuality(loc.latitude, loc.longitude),
        ]);
        State.weather = weather;

        hideError();
        updateAllWeatherUI(weather, loc);
        saveRecentLocation(loc);
        updateInputValue(loc);
        document.title = `${loc.name} Weather | WeatherGPT`;
    } catch (err) {
        console.error("Weather load:", err);
        showError(err.message || "Unable to load weather data.");
    } finally {
        setLoading(false);
    }
}

async function searchWeather() {
    const input = $("cityInput");
    if (!input) return;
    const q = input.value.trim();
    if (!q) {
        input.focus();
        return;
    }
    hideLocationResults();
    await searchCity(q);
}

async function searchCity(query) {
    const q = String(query || "").trim();
    if (!q) return;

    setLoading(true);
    hideError();

    try {
        const loc = await geocodeLocation(q);
        if (!loc) throw new Error("Location not found. Try adding district, state or country.");
        await loadWeatherForLocation(loc);
    } catch (err) {
        console.error("Weather search:", err);
        showError(err.message || "Unable to load weather data.");
        setLoading(false);
    }
}

function selectCity(name) {
    const input = $("cityInput");
    if (input) input.value = name;
    hideLocationResults();
    closeMobileMenu();
    const known = INDIA_CITIES.find(c => c.name.toLowerCase() === String(name).toLowerCase());
    if (known) {
        loadWeatherForLocation({
            name: known.name,
            latitude: known.lat,
            longitude: known.lon,
            admin1: known.state,
            country: "India",
            timezone: "Asia/Kolkata",
            elevation: null,
            displayName: `${known.name}, ${known.state}, India`,
        });
        return;
    }
    searchCity(name);
}

function updateInputValue(loc) {
    const input = $("cityInput");
    if (input) input.value = loc.name || "";
}

function handleSearchKey(e) {
    if (e.key === "Enter") {
        hideLocationResults();
        searchWeather();
    }
    if (e.key === "Escape") {
        hideLocationResults();
    }
}


/* =============================================================
   LOCATION SUGGESTIONS (live search)
   ============================================================= */

function onSearchInput() {
    const input = $("cityInput");
    if (!input) return;
    const q = input.value.trim();
    clearTimeout(State.searchTimer);
    if (q.length < 2) { hideLocationResults(); return; }
    State.searchTimer = setTimeout(() => fetchSuggestions(q), 320);
}

async function fetchSuggestions(query) {
    try {
        const results = await geocodeCandidates(query);
        if (results.length) {
            showLocationResults(results);
        } else {
            hideLocationResults();
        }
    } catch (e) {
        hideLocationResults();
    }
}

function showLocationResults(results) {
    const container = $("locationResults");
    if (!container) return;
    container.innerHTML = "";
    results.slice(0, 7).forEach(r => {
        const div = document.createElement("div");
        div.className = "location-result-item";
        div.setAttribute("role", "option");
        div.tabIndex = 0;

        const detail = [r.district, r.admin1, r.country].filter(Boolean).join(", ");
        div.innerHTML = `<i class="fa-solid fa-location-dot" aria-hidden="true"></i>
            <div>
                <div class="result-name">${escapeHTML(r.name)}</div>
                <div class="result-detail">${escapeHTML(detail)}</div>
            </div>`;

        const onClick = () => {
            const input = $("cityInput");
            if (input) input.value = r.name;
            hideLocationResults();
            loadWeatherForLocation(r);
        };
        div.addEventListener("click", onClick);
        div.addEventListener("keydown", e => { if (e.key === "Enter") onClick(); });
        container.appendChild(div);
    });
}

function hideLocationResults() {
    const container = $("locationResults");
    if (container) container.innerHTML = "";
}

// Close suggestions on outside click
document.addEventListener("click", (e) => {
    if (!e.target.closest(".search-wrapper")) hideLocationResults();
});


/* =============================================================
   BACKEND HEALTH DETECTION
   ============================================================= */

async function detectBackend() {
    if (!window.location.protocol.startsWith("http")) {
        State.backend = { available: false, openweather: false, gemini: false, maptiler: false };
        return;
    }
    try {
        const res = await fetchWithTimeout(BACKEND.HEALTH, { cache: "no-store" });
        if (res.ok) {
            const info = await res.json();
            if (info?.ok && info.providers) {
                State.backend = {
                    available:   true,
                    openweather: Boolean(info.providers.openweather),
                    gemini:      Boolean(info.providers.gemini),
                    maptiler:    Boolean(info.providers.maptiler),
                };
                updateBackendStatusLabels();
                return;
            }
        }
    } catch {
        // Static-only fallback
    }
    State.backend = { available: false, openweather: false, gemini: false, maptiler: false };
    updateBackendStatusLabels();
}

function updateBackendStatusLabels() {
    const aiLabel = $("aiSourceLabel");
    if (aiLabel) {
        if (State.backend.available && State.backend.gemini) {
            aiLabel.textContent = "Powered by Google Gemini · Live weather";
        } else if (State.backend.available) {
            aiLabel.textContent = "Live summary · Add GEMINI_API_KEY in server env";
        } else {
            aiLabel.textContent = "Live weather data summary (Start server for Gemini AI)";
        }
    }
}


/* =============================================================
   WEATHER API (Backend OpenWeather + Open-Meteo, or Open-Meteo fallback)
   ============================================================= */

async function loadWeather(lat, lon) {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        throw new Error("Invalid coordinates.");
    }

    if (State.backend.available) {
        try {
            const res = await fetchWithTimeout(`${BACKEND.WEATHER}?lat=${lat}&lon=${lon}`);
            if (res.ok) {
                const data = await res.json();
                if (data?.current) {
                    const sourcesText = (data.meta?.sources || ["OpenWeather", "Open-Meteo"]).join(" + ");
                    updateSourceTag("forecastSourceTag", sourcesText);
                    console.info("[WeatherGPT] Backend live weather loaded:", sourcesText, lat, lon);
                    return data;
                }
            }
        } catch (err) {
            console.warn("[WeatherGPT] Backend weather fallback to Open-Meteo:", err.message);
        }
    }

    const current = [
        "temperature_2m","relative_humidity_2m","apparent_temperature","is_day",
        "precipitation","rain","weather_code","cloud_cover","pressure_msl",
        "surface_pressure","wind_speed_10m","wind_direction_10m","wind_gusts_10m",
        "visibility","dew_point_2m"
    ].join(",");

    const hourly = [
        "temperature_2m","apparent_temperature","precipitation_probability",
        "precipitation","rain","weather_code","wind_speed_10m","relative_humidity_2m",
        "visibility","cloud_cover","uv_index"
    ].join(",");

    const daily = [
        "weather_code","temperature_2m_max","temperature_2m_min",
        "apparent_temperature_max","apparent_temperature_min",
        "sunrise","sunset","uv_index_max","precipitation_sum","rain_sum",
        "precipitation_probability_max","wind_speed_10m_max","wind_gusts_10m_max"
    ].join(",");

    const url = `${API.WEATHER}?latitude=${lat}&longitude=${lon}`
        + `&current=${current}&hourly=${hourly}&daily=${daily}`
        + `&forecast_days=10&timezone=auto`
        + `&temperature_unit=celsius&wind_speed_unit=kmh&precipitation_unit=mm`;

    const res = await fetchWithTimeout(url);
    if (!res.ok) throw new Error(`Weather API error: ${res.status}`);

    const data = await res.json();
    if (!data?.current || !data?.hourly || !data?.daily) {
        throw new Error("Weather API returned incomplete data.");
    }

    data.meta = { sources: ["Open-Meteo"], fetchedAt: new Date().toISOString(), cached: false };
    updateSourceTag("forecastSourceTag", "Open-Meteo");
    console.info("[WeatherGPT] Open-Meteo live weather loaded:", lat, lon);
    return data;
}

function updateSourceTag(id, text) {
    const el = $(id);
    if (!el) return;
    const span = el.querySelector("span");
    if (span) span.textContent = text;
}


/* =============================================================
   AIR QUALITY API (Backend OpenWeather Air Pollution + Open-Meteo fallback)
   ============================================================= */

async function loadAirQuality(lat, lon) {
    if (State.backend.available) {
        try {
            const res = await fetchWithTimeout(`${BACKEND.AQI}?lat=${lat}&lon=${lon}`);
            if (res.ok) {
                const aqiData = await res.json();
                if (aqiData && aqiData.aqi !== undefined) {
                    State.aqi = aqiData;
                    updateAQIUI(aqiData);
                    updateSourceTag("aqiSourceTag", aqiData.source || "OpenWeather Air Pollution API");
                    console.info("[WeatherGPT] Backend live AQI loaded:", aqiData);
                    return;
                }
            }
        } catch (err) {
            console.warn("[WeatherGPT] Backend AQI fallback:", err.message);
        }
    }

    try {
        const url = `${API.AQI}?latitude=${lat}&longitude=${lon}`
            + `&hourly=pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone`
            + `&forecast_days=1&timezone=auto`;

        const res = await fetchWithTimeout(url);
        if (!res.ok) throw new Error(`AQI API error: ${res.status}`);

        const data = await res.json();
        const hourly = data?.hourly;
        if (!hourly) throw new Error("AQI data incomplete.");

        const idx = findCurrentHourIdx(hourly.time || []);

        const aqiData = {
            pm25: safeNum(hourly.pm2_5?.[idx]),
            pm10: safeNum(hourly.pm10?.[idx]),
            no2:  safeNum(hourly.nitrogen_dioxide?.[idx]),
            so2:  safeNum(hourly.sulphur_dioxide?.[idx]),
            o3:   safeNum(hourly.ozone?.[idx]),
            co:   safeNum(hourly.carbon_monoxide?.[idx]),
            source: "Open-Meteo Air Quality",
        };

        aqiData.aqi = calculateAQI(aqiData.pm25, aqiData.pm10);

        State.aqi = aqiData;
        updateAQIUI(aqiData);
        updateSourceTag("aqiSourceTag", aqiData.source);
        console.info("[WeatherGPT] Open-Meteo AQI loaded:", aqiData);

    } catch (e) {
        console.warn("[WeatherGPT] AQI load failed:", e.message);
        updateAQIUI(null);
    }
}

function calculateAQI(pm25, pm10) {
    // Use PM2.5 as primary AQI indicator (Indian NAAQS-based approximation)
    // Returns a 0-500+ value
    if (pm25 !== null) {
        if (pm25 <= 12)   return Math.round(pm25 * 50 / 12);
        if (pm25 <= 35.4) return Math.round(50 + (pm25 - 12) * 50 / 23.4);
        if (pm25 <= 55.4) return Math.round(100 + (pm25 - 35.4) * 50 / 20);
        if (pm25 <= 150.4) return Math.round(150 + (pm25 - 55.4) * 50 / 95);
        if (pm25 <= 250.4) return Math.round(200 + (pm25 - 150.4) * 100 / 100);
        return Math.round(300 + (pm25 - 250.4) * 200 / 149.6);
    }
    if (pm10 !== null) {
        if (pm10 <= 54)   return Math.round(pm10 * 50 / 54);
        if (pm10 <= 154)  return Math.round(50 + (pm10 - 54) * 50 / 100);
        if (pm10 <= 254)  return Math.round(100 + (pm10 - 154) * 50 / 100);
        return Math.round(150 + (pm10 - 254) * 100 / 100);
    }
    return null;
}

function aqiCategory(aqi) {
    if (aqi === null) return { label: "--", color: "#94A3B8" };
    if (aqi <= 50)   return { label: "Good",         color: "#42d99b" };
    if (aqi <= 100)  return { label: "Satisfactory",  color: "#a0d16a" };
    if (aqi <= 150)  return { label: "Moderate",      color: "#ffc857" };
    if (aqi <= 200)  return { label: "Poor",           color: "#ff9f43" };
    if (aqi <= 300)  return { label: "Very Poor",      color: "#ff6b7a" };
    return { label: "Severe", color: "#cc0000" };
}

function aqiAdvice(aqi) {
    if (aqi === null) return [];
    if (aqi <= 50)   return [
        { icon:"fa-person-walking", text:"Outdoor activities are safe.", cls:"" },
        { icon:"fa-mask-face",      text:"Mask not required.",           cls:"" },
        { icon:"fa-child-reaching", text:"Safe for children and elderly.", cls:"" },
    ];
    if (aqi <= 100)  return [
        { icon:"fa-person-walking", text:"Generally safe for outdoor activities.", cls:"" },
        { icon:"fa-mask-face",      text:"Sensitive individuals may use a mask.", cls:"warn" },
    ];
    if (aqi <= 150)  return [
        { icon:"fa-person-walking", text:"Limit prolonged outdoor exertion.", cls:"warn" },
        { icon:"fa-mask-face",      text:"N95 mask recommended if outdoors.", cls:"warn" },
        { icon:"fa-child-reaching", text:"Sensitive groups: reduce outdoor time.", cls:"warn" },
    ];
    if (aqi <= 200)  return [
        { icon:"fa-house",          text:"Stay indoors if possible.", cls:"danger" },
        { icon:"fa-mask-face",      text:"N95/FFP2 mask essential when outdoors.", cls:"danger" },
        { icon:"fa-child-reaching", text:"Keep children and elderly indoors.", cls:"danger" },
    ];
    return [
        { icon:"fa-house",          text:"Stay indoors. Seal windows and doors.", cls:"danger" },
        { icon:"fa-mask-face",      text:"Avoid all outdoor exposure.", cls:"danger" },
        { icon:"fa-hospital",       text:"Seek medical advice for symptoms.", cls:"danger" },
    ];
}


/* =============================================================
   UPDATE ALL UI
   ============================================================= */

function updateAllWeatherUI(data, location) {
    if (!data?.current) return;

    updateLocationUI(location);
    updateCurrentWeather(data, location);
    updateDetailsPanel(data);
    updateHourlyForecast(data);
    updateDailyForecast(data);
    updateWeatherStory(data);
    updateDecisionEngine(data);
    updateOutdoorPlanner(data);
    updateProfessionAdvice(data);
    updateEmergencyAlert(data);
    updateFarming(data);
    updateHeroWeather(data);
    updateLastUpdated();

    if (location?.latitude && location?.longitude) {
        updateMap(location.latitude, location.longitude, location.name);
    }

    // Show grid
    const grid = $("currentWeatherGrid");
    if (grid) grid.hidden = false;
    hideLoader();
}


/* =============================================================
   LOCATION UI
   ============================================================= */

function updateLocationUI(loc) {
    if (!loc) return;
    setText("cityName",        loc.name || "--");
    setText("locationAddress", loc.displayName || loc.name || "--");
    setText("latitudeValue",   fmtNum(loc.latitude, 4));
    setText("longitudeValue",  fmtNum(loc.longitude, 4));
    setText("elevationValue",  loc.elevation !== null ? `${Math.round(loc.elevation)} m` : "--");
    setText("timezoneValue",   loc.timezone ? loc.timezone.split("/")[1] || "IST" : "IST");
}


/* =============================================================
   HERO WEATHER
   ============================================================= */

function resolveSkyPreset(code, isDay, cloudCover) {
    const v = safeNum(code);
    const day = isDay !== 0;
    if (v !== null && v >= 95) return "storm";
    if (v !== null && (v === 45 || v === 48)) return "fog";
    if (v !== null && ((v >= 51 && v <= 67) || (v >= 80 && v <= 82))) {
        return day ? "rain-day" : "rain-night";
    }
    if (v === 3 || (cloudCover !== null && cloudCover >= 75)) {
        return day ? "cloudy-day" : "cloudy-night";
    }
    if (v === 1 || v === 2 || (cloudCover !== null && cloudCover >= 25)) {
        return day ? "partly-cloudy-day" : "cloudy-night";
    }
    return day ? "clear-day" : "clear-night";
}

function updateHeroWeather(data) {
    if (!data?.current) return;
    const c = data.current;
    const daily = data.daily || {};

    const temp       = safeNum(c.temperature_2m);
    const wind       = safeNum(c.wind_speed_10m);
    const cloudCover = safeNum(c.cloud_cover);
    let rain         = safeNum(daily.precipitation_probability_max?.[0]);
    if (rain === null) rain = safeNum(getNextRainProb(data.hourly));

    const heroTemp = $("heroTemperature");
    if (heroTemp && temp !== null) {
        const displayTemp = State.isCelsius ? temp : (temp * 9 / 5 + 32);
        heroTemp.textContent = `${Math.round(displayTemp)}°`;
    }

    const heroRain = $("heroRain");
    if (heroRain) heroRain.textContent = rain !== null ? `${Math.round(rain)}%` : "--%";

    const heroWind = $("heroWind");
    if (heroWind && wind !== null) heroWind.textContent = `${Math.round(wind)} km/h`;

    const heroAQI = $("heroAQI");
    if (heroAQI && State.aqi?.aqi !== null && State.aqi?.aqi !== undefined) {
        heroAQI.textContent = State.aqi.aqi;
    }

    // Apply sky-type clouds & atmospheric preset on hero section
    const skyPreset = resolveSkyPreset(c.weather_code, c.is_day, cloudCover);
    const heroSection = $("home");
    if (heroSection) heroSection.setAttribute("data-sky", skyPreset);

    const skyScene = $("heroSkyScene");
    if (skyScene && cloudCover !== null) {
        const dynOpacity = Math.max(0.22, Math.min(0.96, cloudCover / 100));
        skyScene.style.setProperty("--cloud-opacity", dynOpacity.toFixed(2));
    }

    // Sky condition caption (prefers live OpenWeather sky description when available)
    const skyDesc = data.openweather?.conditionDescription
        ? data.openweather.conditionDescription.replace(/\b\w/g, ch => ch.toUpperCase())
        : wmoText(c.weather_code);
    const cloudText = cloudCover !== null ? ` · ${Math.round(cloudCover)}% Clouds` : "";
    setText("heroSkyCaption", `${skyDesc}${cloudText}`);

    // Hero icon
    const iconEl = $("heroIcon");
    if (iconEl) {
        const icon = wmoIcon(c.weather_code, c.is_day);
        iconEl.innerHTML = `<i class="fa-solid ${icon}"></i>`;
    }
}


/* =============================================================
   CURRENT WEATHER
   ============================================================= */

function updateCurrentWeather(data, location) {
    if (!data?.current) return;
    const c = data.current;

    const temp    = safeNum(c.temperature_2m);
    const feels   = safeNum(c.apparent_temperature);
    const humidity = safeNum(c.relative_humidity_2m);
    const wind    = safeNum(c.wind_speed_10m);
    const precip  = safeNum(c.precipitation);
    const vis     = safeNum(c.visibility);
    const pressure = safeNum(c.pressure_msl);
    const code    = safeNum(c.weather_code);

    const owDesc = data.openweather?.conditionDescription
        ? data.openweather.conditionDescription.replace(/\b\w/g, ch => ch.toUpperCase())
        : wmoText(code);

    setText("temperature",   temp !== null   ? String(Math.round(State.isCelsius ? temp : temp * 9/5 + 32)) : "--");
    setText("tempUnit",      State.isCelsius ? "°C" : "°F");
    setText("condition",     owDesc);
    setText("conditionDetail", data.meta?.sources?.length ? `Source: ${data.meta.sources.join(" + ")}` : wmoText(code));
    setText("feels",         feels !== null  ? fmtTemp(feels) : "--");
    setText("humidity",      humidity !== null ? `${Math.round(humidity)}%` : "--%");
    setText("wind",          wind !== null   ? `${Math.round(wind)} km/h` : "-- km/h");
    setText("visibility",    vis !== null    ? fmtVis(vis) : "--");
    setText("pressure",      pressure !== null ? `${Math.round(pressure)} hPa` : "-- hPa");
    setText("precipitation", precip !== null ? `${precip.toFixed(1)} mm` : "--");

    if (location) setText("cityName", location.name || "--");

    // Update weather icon
    const iconEl = $("weatherIconEl");
    if (iconEl) iconEl.innerHTML = `<i class="fa-solid ${wmoIcon(code, c.is_day)}"></i>`;
}


/* =============================================================
   WEATHER DETAILS PANEL
   ============================================================= */

function updateDetailsPanel(data) {
    if (!data?.current || !data?.daily) return;
    const c = data.current;
    const d = data.daily;

    setText("sunrise",    fmtTime(d.sunrise?.[0]));
    setText("sunset",     fmtTime(d.sunset?.[0]));
    setText("uvIndex",    d.uv_index_max?.[0] !== undefined ? fmtNum(d.uv_index_max[0], 1) : "--");
    setText("cloudCover", c.cloud_cover !== undefined ? `${Math.round(c.cloud_cover)}%` : "--%");
    setText("dewPoint",   c.dew_point_2m !== undefined ? fmtTemp(c.dew_point_2m) : "--");
    setText("windDirection", windDirLabel(c.wind_direction_10m));
    setText("windGusts",  c.wind_gusts_10m !== undefined ? `${Math.round(c.wind_gusts_10m)} km/h` : "-- km/h");
}

function windDirLabel(deg) {
    if (deg === null || deg === undefined) return "--";
    const dirs = ["N","NNE","NE","ENE","E","ESE","SE","SSE","S","SSW","SW","WSW","W","WNW","NW","NNW"];
    return dirs[Math.round(deg / 22.5) % 16];
}


/* =============================================================
   LAST UPDATED
   ============================================================= */

function updateLastUpdated() {
    const el = $("lastUpdated");
    if (!el) return;
    const now = nowIST();
    el.textContent = `Updated ${now.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true })} IST`;
}


/* =============================================================
   HOURLY FORECAST
   ============================================================= */

function updateHourlyForecast(data) {
    const hourly = data?.hourly;
    const track  = $("hourlyTrack");
    if (!hourly || !track) return;

    const startIdx = findCurrentHourIdx(hourly.time);
    const count    = Math.min(24, hourly.time.length - startIdx);

    track.innerHTML = "";
    for (let i = 0; i < count; i++) {
        const idx  = startIdx + i;
        const time = hourly.time[idx];
        const temp = hourly.temperature_2m?.[idx];
        const rain = hourly.precipitation_probability?.[idx];
        const code = hourly.weather_code?.[idx];

        const card = document.createElement("div");
        card.className = `hour-card${i === 0 ? " now" : ""}`;
        card.setAttribute("role", "listitem");
        card.setAttribute("aria-label", `${i === 0 ? "Now" : fmtTime(time)}: ${wmoText(code)}, ${fmtTemp(temp)}`);

        card.innerHTML = `
            <span class="hour-time">${i === 0 ? "NOW" : fmtTime(time)}</span>
            <i class="fa-solid ${wmoIcon(code, 1)} hour-icon" aria-hidden="true"></i>
            <span class="hour-temp">${temp !== undefined ? fmtTemp(temp) : "--"}</span>
            <span class="hour-rain"><i class="fa-solid fa-droplet" aria-hidden="true"></i> ${rain !== undefined ? Math.round(rain) + "%" : "--"}</span>
        `;
        track.appendChild(card);
    }
}


/* =============================================================
   10-DAY FORECAST
   ============================================================= */

function updateDailyForecast(data) {
    const daily = data?.daily;
    const grid  = $("forecastGrid");
    if (!daily || !grid) return;

    grid.innerHTML = "";
    const count = Math.min(10, daily.time?.length || 0);
    for (let i = 0; i < count; i++) {
        const date    = daily.time?.[i];
        const code    = daily.weather_code?.[i];
        const max     = daily.temperature_2m_max?.[i];
        const min     = daily.temperature_2m_min?.[i];
        const rain    = daily.precipitation_probability_max?.[i];
        const sunrise = daily.sunrise?.[i];
        const sunset  = daily.sunset?.[i];

        const card = document.createElement("div");
        card.className = `day-card${i === 0 ? " today" : ""}`;
        card.setAttribute("role", "listitem");
        card.setAttribute("aria-label", `${fmtDay(date, i)}: ${wmoText(code)}, High ${fmtTemp(max)}, Low ${fmtTemp(min)}`);

        card.innerHTML = `
            <span class="day-name">${fmtDay(date, i)}</span>
            <span class="day-date" style="font-size:0.6875rem;color:var(--text-muted)">${fmtDate(date)}</span>
            <i class="fa-solid ${wmoIcon(code, 1)} day-icon" aria-hidden="true"></i>
            <span class="day-temp">${max !== undefined ? fmtTemp(max) : "--"} / ${min !== undefined ? fmtTemp(min) : "--"}</span>
            <span class="day-condition">${wmoText(code)}</span>
            <span class="day-rain"><i class="fa-solid fa-droplet" aria-hidden="true"></i> ${rain !== undefined ? Math.round(rain) + "%" : "--"}</span>
            <span class="day-sunrise"><i class="fa-solid fa-sun" aria-hidden="true"></i> ${fmtTime(sunrise)} · <i class="fa-solid fa-moon" aria-hidden="true"></i> ${fmtTime(sunset)}</span>
        `;
        grid.appendChild(card);
    }
}


/* =============================================================
   AQI UI
   ============================================================= */

function updateAQIUI(aqi) {
    if (!aqi) {
        setText("aqiValue",    "--");
        setText("aqiCategory", "Data unavailable");
        setText("aqiHealth",   "Air quality data could not be loaded.");
        return;
    }

    const cat  = aqiCategory(aqi.aqi);
    const val  = aqi.aqi !== null ? Math.round(aqi.aqi) : "--";

    const aqiValEl = $("aqiValue");
    if (aqiValEl) { aqiValEl.textContent = val; aqiValEl.style.color = cat.color; }

    const catEl = $("aqiCategory");
    if (catEl)   { catEl.textContent = cat.label; catEl.style.color = cat.color; }

    setText("aqiHealth", getAQIHealthText(aqi.aqi));

    const attr = $("aqiAttribution");
    if (attr) {
        const srcName = aqi.source || "Open-Meteo Air Quality API";
        attr.innerHTML = `Data from ${escapeHTML(srcName)}. For official CPCB data visit <a href="https://app.cpcbccr.com/" target="_blank" rel="noopener noreferrer">cpcbccr.com</a>.`;
    }

    // Hero AQI
    const heroAQI = $("heroAQI");
    if (heroAQI) heroAQI.textContent = val;

    // Gauge
    const fill = $("gaugeFill");
    if (fill && aqi.aqi !== null) {
        const pct = Math.min(aqi.aqi / 500, 1);
        fill.style.strokeDashoffset = `${157 * (1 - pct)}`;
    }

    // Pollutants
    const pollutants = [
        { key: "pm25", id: "pm25",  barId: "pm25Bar",  max: 250 },
        { key: "pm10", id: "pm10",  barId: "pm10Bar",  max: 430 },
        { key: "no2",  id: "no2",   barId: "no2Bar",   max: 400 },
        { key: "o3",   id: "o3",    barId: "o3Bar",    max: 400 },
        { key: "so2",  id: "so2",   barId: "so2Bar",   max: 350 },
        { key: "co",   id: "co",    barId: "coBar",    max: 15400 },
    ];
    pollutants.forEach(p => {
        const val = aqi[p.key];
        setText(p.id, val !== null ? `${fmtNum(val, 1)} μg/m³` : "--");
        const bar = $(p.barId);
        if (bar && val !== null) {
            bar.style.width = `${Math.min((val / p.max) * 100, 100)}%`;
            bar.style.background = cat.color;
        }
    });

    // Health Advice
    const adviceList = $("aqiAdviceList");
    if (adviceList) {
        const advices = aqiAdvice(aqi.aqi);
        adviceList.innerHTML = advices.map(a =>
            `<div class="advice-item ${a.cls}"><i class="fa-solid ${a.icon}" aria-hidden="true"></i><span>${escapeHTML(a.text)}</span></div>`
        ).join("");
    }
}

function getAQIHealthText(aqi) {
    if (aqi === null) return "Data unavailable.";
    if (aqi <= 50)   return "Air quality is satisfactory. Outdoor activities are safe.";
    if (aqi <= 100)  return "Acceptable air quality. Sensitive individuals should limit prolonged outdoor exertion.";
    if (aqi <= 150)  return "Unhealthy for sensitive groups. Reduce outdoor activity duration.";
    if (aqi <= 200)  return "Unhealthy. Everyone should reduce outdoor activity. Use N95 masks.";
    if (aqi <= 300)  return "Very unhealthy. Avoid outdoor activities. Stay indoors.";
    return "Hazardous. Health emergency. Stay indoors with windows closed.";
}


/* =============================================================
   WEATHER STORY TIMELINE
   ============================================================= */

function updateWeatherStory(data) {
    const hourly = data?.hourly;
    if (!hourly) return;

    const slots = [
        { tempId: "timelineMorning",   condId: "timelineMorningCondition",   hour: 8  },
        { tempId: "timelineAfternoon", condId: "timelineAfternoonCondition", hour: 14 },
        { tempId: "timelineEvening",   condId: "timelineEveningCondition",   hour: 18 },
        { tempId: "timelineNight",     condId: "timelineNightCondition",     hour: 22 },
    ];

    const currentHour = nowIST().getHours();

    slots.forEach((slot, i) => {
        const idx = findHourByLocalHour(hourly.time, slot.hour);
        if (idx === -1) return;

        const temp = hourly.temperature_2m?.[idx];
        const code = hourly.weather_code?.[idx];

        setText(slot.tempId, temp !== undefined ? fmtTemp(temp) : "--");
        setText(slot.condId, wmoText(code));

        // Mark current/active slot
        const items = document.querySelectorAll(".timeline-item");
        if (items[i]) {
            const isActive = slot.hour <= currentHour && (i === slots.length - 1 || slots[i+1].hour > currentHour);
            items[i].classList.toggle("active", isActive || (i === 0 && currentHour < 8));
        }
    });
}


/* =============================================================
   DECISION ENGINE
   ============================================================= */

function updateDecisionEngine(data) {
    if (!data?.current) return;
    const c = data.current;

    const temp  = safeNum(c.temperature_2m);
    const rain  = getNextRainProb(data.hourly);
    const wind  = safeNum(c.wind_speed_10m);
    const hum   = safeNum(c.relative_humidity_2m);
    const vis   = safeNum(c.visibility);
    const uv    = safeNum(data.daily?.uv_index_max?.[0]);
    const aqi   = State.aqi?.aqi ?? null;

    // Overall score
    let score = 100;
    if (temp !== null && (temp < 8 || temp > 42)) score -= 25;
    else if (temp !== null && (temp < 15 || temp > 38)) score -= 10;
    if (rain !== null && rain > 70) score -= 30;
    else if (rain !== null && rain > 40) score -= 15;
    if (wind !== null && wind > 50) score -= 25;
    else if (wind !== null && wind > 30) score -= 10;
    if (vis !== null && vis < 1000) score -= 20;
    if (aqi !== null && aqi > 200) score -= 20;
    else if (aqi !== null && aqi > 100) score -= 8;
    score = Math.max(0, Math.min(100, score));

    setText("weatherScore", score);
    setText("scoreStatus",  getScoreLabel(score));
    setText("scoreDescription", getScoreDesc(score));

    // Ring visual
    const ring = $$(".score-ring");
    if (ring) ring.style.setProperty("--fill", `${score}%`);

    // Activity scores
    const activities = {
        travel:    calcScore(data, "travel"),
        exercise:  calcScore(data, "exercise"),
        photo:     calcScore(data, "photo"),
        farming:   calcScore(data, "farming"),
        driving:   calcScore(data, "driving"),
        outdoor:   calcScore(data, "outdoor"),
    };

    Object.entries(activities).forEach(([key, val]) => {
        const scoreId = `${key}Score`;
        const barId   = `${key}Bar`;
        setText(scoreId, `${val}%`);
        const bar = $(barId);
        if (bar) {
            bar.style.width = `${val}%`;
            bar.style.background = val >= 70 ? "var(--success)" : val >= 40 ? "var(--warning)" : "var(--danger)";
        }
    });
}

function getScoreLabel(score) {
    if (score >= 85) return "Excellent weather conditions";
    if (score >= 70) return "Good weather, minor factors";
    if (score >= 50) return "Fair — monitor conditions";
    if (score >= 30) return "Challenging conditions";
    return "Severe weather risk";
}

function getScoreDesc(score) {
    if (score >= 85) return "Weather conditions look highly favourable for outdoor plans today.";
    if (score >= 70) return "Generally good conditions with some factors worth monitoring.";
    if (score >= 50) return "Some weather factors may affect outdoor plans. Check hourly forecast.";
    if (score >= 30) return "Conditions require extra planning. Consider delaying outdoor activities.";
    return "Severe weather conditions detected. Exercise extreme caution.";
}

function calcScore(data, activity) {
    const c     = data?.current;
    if (!c) return 0;
    const temp  = safeNum(c.temperature_2m);
    const rain  = getNextRainProb(data.hourly);
    const wind  = safeNum(c.wind_speed_10m);
    const vis   = safeNum(c.visibility);
    const hum   = safeNum(c.relative_humidity_2m);
    const uv    = safeNum(data.daily?.uv_index_max?.[0]);
    const aqi   = State.aqi?.aqi ?? null;
    let score   = 100;

    switch (activity) {
        case "travel":
            if (rain !== null && rain > 60) score -= 30;
            if (wind !== null && wind > 40) score -= 20;
            if (vis  !== null && vis < 2000) score -= 25;
            if (temp !== null && (temp < 5 || temp > 42)) score -= 15;
            break;
        case "exercise":
            if (temp !== null && temp > 38) score -= 35;
            if (temp !== null && temp < 8)  score -= 20;
            if (hum  !== null && hum > 85)  score -= 20;
            if (rain !== null && rain > 50) score -= 20;
            if (uv   !== null && uv > 8)    score -= 10;
            if (aqi  !== null && aqi > 150) score -= 20;
            break;
        case "photo":
            if (rain !== null && rain > 60) score -= 20;
            if (wind !== null && wind > 30) score -= 10;
            const code = safeNum(c.weather_code);
            if (code === 0 || code === 1 || code === 2) score += 5; // bonus for clear skies
            if (code === 3) score -= 5;
            if (code !== null && code >= 45) score -= 20;
            break;
        case "farming":
            if (rain !== null && rain > 80) score -= 15;
            if (wind !== null && wind > 40) score -= 20;
            if (temp !== null && temp > 44) score -= 25;
            if (temp !== null && temp < 5)  score -= 20;
            break;
        case "driving":
            if (rain !== null && rain > 70) score -= 25;
            if (vis  !== null && vis < 1000) score -= 30;
            if (wind !== null && wind > 50) score -= 20;
            break;
        case "outdoor":
            if (temp !== null && temp > 40) score -= 25;
            if (rain !== null && rain > 60) score -= 25;
            if (wind !== null && wind > 40) score -= 15;
            if (uv   !== null && uv > 10)   score -= 15;
            if (aqi  !== null && aqi > 200) score -= 20;
            break;
    }
    return Math.max(0, Math.min(100, score));
}

function getNextRainProb(hourly) {
    if (!hourly?.precipitation_probability || !hourly?.time) return null;
    const idx = findCurrentHourIdx(hourly.time);
    return safeNum(hourly.precipitation_probability[idx]);
}


/* =============================================================
   WEATHER ALERTS
   ============================================================= */

function updateEmergencyAlert(data) {
    if (!data?.current) return;
    const c   = data.current;
    const d   = data.daily;

    const temp = safeNum(c.temperature_2m);
    const wind = safeNum(c.wind_speed_10m);
    const rain = getNextRainProb(data.hourly);
    const vis  = safeNum(c.visibility);
    const aqi  = State.aqi?.aqi ?? null;
    const code = safeNum(c.weather_code);

    const alerts = [];

    // Heatwave (IMD: >40°C plains, >37°C hills)
    if (temp !== null && temp >= 40) {
        alerts.push({ icon: "fa-sun", title: `Heatwave Alert — ${Math.round(temp)}°C`, msg: "Extreme heat. Avoid outdoor exposure. Stay hydrated. Seek shade or cool areas.", sev: "danger" });
    } else if (temp !== null && temp >= 36) {
        alerts.push({ icon: "fa-temperature-high", title: `High Temperature — ${Math.round(temp)}°C`, msg: "Very warm conditions. Limit outdoor exposure, especially 11am–4pm.", sev: "warning" });
    }

    // Cold wave (IMD: <10°C plains)
    if (temp !== null && temp <= 7) {
        alerts.push({ icon: "fa-snowflake", title: `Cold Wave — ${Math.round(temp)}°C`, msg: "Extreme cold. Bundle up. Vulnerable individuals should stay indoors.", sev: "danger" });
    }

    // Heavy rain
    if (rain !== null && rain >= 80) {
        alerts.push({ icon: "fa-cloud-showers-heavy", title: `Heavy Rain Alert — ${Math.round(rain)}%`, msg: "High probability of heavy rainfall. Carry umbrella. Avoid low-lying areas.", sev: "warning" });
    }

    // Thunderstorm
    if (code !== null && code >= 95) {
        alerts.push({ icon: "fa-cloud-bolt", title: "Thunderstorm Warning", msg: "Active thunderstorm detected. Stay indoors. Avoid open areas, trees and water bodies.", sev: "danger" });
    }

    // High winds
    if (wind !== null && wind >= 50) {
        alerts.push({ icon: "fa-wind", title: `Strong Wind Alert — ${Math.round(wind)} km/h`, msg: "Dangerous wind speeds. Secure loose objects. Avoid driving in exposed areas.", sev: "danger" });
    } else if (wind !== null && wind >= 30) {
        alerts.push({ icon: "fa-wind", title: `Gusty Winds — ${Math.round(wind)} km/h`, msg: "Strong gusts may affect travel and outdoor activities.", sev: "warning" });
    }

    // Fog
    if (code !== null && (code === 45 || code === 48)) {
        alerts.push({ icon: "fa-smog", title: "Fog Alert", msg: "Dense fog detected. Reduce driving speed. Use fog lights. Allow extra travel time.", sev: "warning" });
    } else if (vis !== null && vis < 1000) {
        alerts.push({ icon: "fa-eye-low-vision", title: `Poor Visibility — ${fmtVis(vis)}`, msg: "Reduced visibility. Drive carefully with headlights on.", sev: "warning" });
    }

    // AQI alert
    if (aqi !== null && aqi > 200) {
        const cat = aqiCategory(aqi);
        alerts.push({ icon: "fa-wind", title: `${cat.label} Air Quality — AQI ${Math.round(aqi)}`, msg: "Hazardous air quality. Avoid outdoor activities. Wear N95 mask if going out.", sev: "danger" });
    } else if (aqi !== null && aqi > 150) {
        const cat = aqiCategory(aqi);
        alerts.push({ icon: "fa-wind", title: `${cat.label} Air Quality — AQI ${Math.round(aqi)}`, msg: "Unhealthy air quality. Sensitive groups should stay indoors.", sev: "warning" });
    }

    // Update alerts container (preserve #noAlertsMsg)
    const container = $("alertsContainer");
    const noMsg     = $("noAlertsMsg");
    if (container) {
        container.querySelectorAll(".alert-item").forEach(el => el.remove());
        if (noMsg) noMsg.hidden = alerts.length > 0;
        alerts.forEach(a => {
            const div = document.createElement("div");
            div.className = `alert-item severity-${a.sev}`;
            div.setAttribute("role", "alert");
            div.innerHTML = `
                <i class="fa-solid ${a.icon}" aria-hidden="true"></i>
                <div><strong>${escapeHTML(a.title)}</strong><p>${escapeHTML(a.msg)}</p></div>
            `;
            container.appendChild(div);
        });
    }

    // Emergency card
    const icon = $$(".emergency-icon i");
    if (alerts.length > 0) {
        const main = alerts.find(a => a.sev === "danger") || alerts[0];
        setText("emergencyTitle",   main.title);
        setText("emergencyMessage", main.msg);
        if (icon) {
            icon.className = `fa-solid ${main.icon}`;
            icon.parentElement.style.background = main.sev === "danger"
                ? "rgba(255,107,122,0.1)" : "rgba(255,200,87,0.1)";
            icon.parentElement.style.color = main.sev === "danger"
                ? "var(--danger)" : "var(--warning)";
        }
    } else {
        setText("emergencyTitle",   "No major weather risk detected");
        setText("emergencyMessage", "Conditions are within normal parameters. Stay informed with hourly updates.");
        if (icon) {
            icon.className = "fa-solid fa-triangle-exclamation";
            icon.parentElement.style.background = "rgba(66,217,155,0.1)";
            icon.parentElement.style.color = "var(--success)";
        }
    }
}

function speakCurrentAlert() {
    if (!window.speechSynthesis) return;
    const title = $("emergencyTitle")?.textContent || "Weather update";
    const msg   = $("emergencyMessage")?.textContent || "";
    const utt   = new SpeechSynthesisUtterance(`${title}. ${msg}`);
    utt.rate = 0.9;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utt);
}

function stopVoiceAlert() {
    if (window.speechSynthesis) window.speechSynthesis.cancel();
}


/* =============================================================
   OUTDOOR PLANNER
   ============================================================= */

function updateOutdoorPlanner(data) {
    if (!data?.hourly) return;
    const hourly  = data.hourly;
    const times   = hourly.time || [];
    const startIdx = findCurrentHourIdx(times);

    let bestHour  = null;
    let bestScore = -1;

    for (let i = startIdx; i < Math.min(startIdx + 12, times.length); i++) {
        const temp = safeNum(hourly.temperature_2m?.[i]);
        const rain = safeNum(hourly.precipitation_probability?.[i]);
        const wind = safeNum(hourly.wind_speed_10m?.[i]);
        const uv   = safeNum(hourly.uv_index?.[i]);

        let score = 100;
        if (temp !== null && (temp < 10 || temp > 40)) score -= 30;
        else if (temp !== null && (temp < 15 || temp > 36)) score -= 10;
        if (rain !== null && rain > 60) score -= 40;
        else if (rain !== null && rain > 30) score -= 20;
        if (wind !== null && wind > 30) score -= 15;
        if (uv   !== null && uv > 8)   score -= 10;

        if (score > bestScore) {
            bestScore = score;
            bestHour  = times[i];
        }
    }

    if (bestHour) {
        const d = new Date(bestHour);
        setText("outdoorTime", d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true }));
        setText("outdoorMessage",
            bestScore >= 70
                ? `Best outdoor window in the next 12 hours. Conditions look favourable (score: ${Math.round(bestScore)}/100). Carry sun protection if UV is high.`
                : bestScore >= 40
                ? `Moderate conditions (score: ${Math.round(bestScore)}/100). Brief outdoor activity possible. Monitor the hourly forecast.`
                : "Conditions are challenging for the next 12 hours. Consider indoor activities or reschedule."
        );
    } else {
        setText("outdoorTime",    "Data unavailable");
        setText("outdoorMessage", "Could not determine the best outdoor window. Please check the hourly forecast.");
    }
}


/* =============================================================
   PROFESSION ADVISOR
   ============================================================= */

function selectProfession(btn) {
    document.querySelectorAll(".prof-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    State.profession = btn.dataset.profession || "Student";
    if (State.weather) updateProfessionAdvice(State.weather);
}

function updateProfessionAdvice(data) {
    if (!data?.current) return;
    const c    = data.current;
    const temp = safeNum(c.temperature_2m);
    const rain = getNextRainProb(data.hourly);
    const wind = safeNum(c.wind_speed_10m);
    const vis  = safeNum(c.visibility);
    const aqi  = State.aqi?.aqi ?? null;
    const p    = State.profession;

    const advice = getProfessionAdvice(p, temp, rain, wind, vis, aqi);
    setText("professionalAdviceTitle", advice.title);
    setText("professionalAdvice",      advice.message);

    const icon = $("profIcon");
    if (icon) icon.className = `fa-solid ${advice.icon}`;
}

function getProfessionAdvice(prof, temp, rain, wind, vis, aqi) {
    const isHot   = temp !== null && temp > 36;
    const isCold  = temp !== null && temp < 10;
    const isRainy = rain !== null && rain > 50;
    const isWindy = wind !== null && wind > 30;
    const isFoggy = vis  !== null && vis < 2000;
    const isAQIBad = aqi !== null && aqi > 150;

    const map = {
        "Student": {
            icon: "fa-graduation-cap",
            title: isRainy ? "Carry umbrella to school/college"
                           : isHot ? "Avoid outdoor activities during peak hours"
                           : "Normal commute conditions",
            message: isRainy
                ? `Rain probability is ${rain !== null ? Math.round(rain) : "--"}%. Carry an umbrella. Leave home early to avoid delays.`
                : isHot
                ? `Temperature is ${fmtTemp(temp)}. Avoid being outdoors between 11am–4pm. Stay hydrated.`
                : `Conditions look fine for commuting. Temperature is ${fmtTemp(temp)}.`,
        },
        "Farmer": {
            icon: "fa-seedling",
            title: isRainy ? "Good day for irrigation management"
                           : isHot ? "Limit field work to early morning"
                           : "Suitable for field activities",
            message: isRainy
                ? `Rain probability ${rain !== null ? Math.round(rain) : "--"}%. Check drainage. Avoid spraying pesticides. Good for soil moisture.`
                : isHot
                ? `Heat index high at ${fmtTemp(temp)}. Irrigate crops early morning. Workers should take shade breaks every 30 min.`
                : `Conditions are suitable for field work. Wind is ${wind !== null ? Math.round(wind) + " km/h" : "--"}.`,
        },
        "Driver": {
            icon: "fa-car",
            title: isFoggy ? "Foggy — Drive with caution"
                           : isRainy ? "Rainy roads — Reduce speed"
                           : isWindy ? "Gusty winds — Caution on highways"
                           : "Normal driving conditions",
            message: isFoggy
                ? `Visibility is ${fmtVis(vis)}. Use fog lights. Reduce speed. Maintain safe following distance.`
                : isRainy
                ? `Rain probability ${rain !== null ? Math.round(rain) : "--"}%. Expect slippery roads. Increase braking distance.`
                : `Road conditions look normal. Temperature ${fmtTemp(temp)}.`,
        },
        "Teacher": {
            icon: "fa-chalkboard-user",
            title: isRainy ? "Rainy day — Allow for late arrivals"
                           : isHot ? "Hot conditions — Ensure classroom ventilation"
                           : "Normal school day",
            message: isRainy
                ? `Rain expected. Consider indoor recess. Warn students and parents about wet conditions.`
                : isHot
                ? `Temperature ${fmtTemp(temp)}. Ensure fans/AC in classrooms. Limit outdoor PE sessions.`
                : `Comfortable teaching conditions expected.`,
        },
        "Construction Worker": {
            icon: "fa-helmet-safety",
            title: isHot ? "Heat safety protocol required"
                         : isRainy ? "Delay work on exposed structures"
                         : isWindy ? "High-rise work: wind safety check required"
                         : "Safe for construction work",
            message: isHot
                ? `Heat index ${fmtTemp(temp)}. Mandatory breaks every 30 min in shade. Ensure water supply. Avoid peak hours.`
                : isRainy
                ? `Rain probability ${rain !== null ? Math.round(rain) : "--"}%. Postpone concrete pours and exterior finishing work.`
                : isWindy
                ? `Wind ${wind !== null ? Math.round(wind) : "--"} km/h. Secure scaffolding. No lifting operations above 10m.`
                : `Conditions are suitable for construction activities.`,
        },
        "Doctor": {
            icon: "fa-stethoscope",
            title: isAQIBad ? "High AQI — Monitor respiratory patients"
                            : isHot ? "Heat-related illness risk elevated"
                            : isCold ? "Cold-related illness risk elevated"
                            : "Normal patient load expected",
            message: isAQIBad
                ? `AQI is ${aqi !== null ? Math.round(aqi) : "--"}. Expect increase in respiratory and asthma cases.`
                : isHot
                ? `Temperature ${fmtTemp(temp)}. Watch for heatstroke and dehydration presentations. High-risk: elderly, children.`
                : `Conditions are within normal ranges.`,
        },
        "Athlete": {
            icon: "fa-person-running",
            title: isHot ? "High heat — Indoor training recommended"
                         : isRainy ? "Avoid outdoor training"
                         : "Good training conditions",
            message: isHot
                ? `Temperature ${fmtTemp(temp)}. High risk of heat exhaustion. Train indoors or early morning before 7am.`
                : isRainy
                ? `Rain probability ${rain !== null ? Math.round(rain) : "--"}%. Surface may be slippery. Indoor workout advised.`
                : `Good conditions for outdoor training. Temperature ${fmtTemp(temp)}.`,
        },
        "Photographer": {
            icon: "fa-camera",
            title: isRainy ? "Protect gear — Rain risk"
                           : (temp !== null && (temp <= 25 && temp >= 15)) ? "Excellent light conditions"
                           : "Good photography conditions",
            message: isRainy
                ? `Rain probability ${rain !== null ? Math.round(rain) : "--"}%. Use weather-sealed equipment. Golden hour may be obscured.`
                : `Temperature ${fmtTemp(temp)}, wind ${wind !== null ? Math.round(wind) + " km/h" : "--"}. Sunrise/sunset times from forecast available. Check hourly for golden hour conditions.`,
        },
    };

    return map[prof] || { icon: "fa-briefcase", title: "Professional weather advice", message: `Current temperature: ${fmtTemp(temp)}.` };
}


/* =============================================================
   FARMING INTELLIGENCE
   ============================================================= */

function updateFarming(data) {
    if (!data?.current) return;
    const c    = data.current;
    const d    = data.daily;

    const temp = safeNum(c.temperature_2m);
    const rain = getNextRainProb(data.hourly);
    const wind = safeNum(c.wind_speed_10m);
    const uv   = safeNum(d?.uv_index_max?.[0]);
    const hum  = safeNum(c.relative_humidity_2m);
    const precip = safeNum(d?.precipitation_sum?.[0]);

    // Soil moisture estimate from humidity + recent precip
    let soilEst = "--";
    if (hum !== null && precip !== null) {
        const idx = hum > 70 ? "High" : hum > 50 ? "Moderate" : "Low";
        soilEst = `${idx} (est.)`;
    }
    setText("soilMoisture", soilEst);
    setText("farmUV",   uv   !== null ? fmtNum(uv, 1) : "--");
    setText("farmWind", wind !== null ? `${Math.round(wind)} km/h` : "--");
    setText("farmRain", rain !== null ? `${Math.round(rain)}%` : "--%");

    // Activity score
    const score = calcScore(data, "farming");
    let title, msg;

    if (score >= 70) {
        title = "Good day for field activities";
        msg   = `Temperature ${fmtTemp(temp)}, rain probability ${rain !== null ? Math.round(rain) : "--"}%. Suitable for sowing, irrigation checks and harvesting.`;
    } else if (rain !== null && rain > 60) {
        title = "Rain expected — plan accordingly";
        msg   = `${Math.round(rain)}% rain probability. Postpone spraying. Check drainage. Good day for soil preparation indoors.`;
    } else if (temp !== null && temp > 40) {
        title = "Extreme heat — limit field hours";
        msg   = `Heat index ${fmtTemp(temp)}. Work only in early morning (before 9am) and evening (after 5pm). Irrigate before dawn.`;
    } else {
        title = "Moderate conditions — monitor weather";
        msg   = `Conditions are variable. Temperature: ${fmtTemp(temp)}, wind: ${wind !== null ? Math.round(wind) + " km/h" : "--"}. Check the 10-day forecast for crop planning.`;
    }

    setText("farmingTitle",   title);
    setText("farmingMessage", msg);
}


/* =============================================================
   INDIA DASHBOARD
   ============================================================= */

async function loadIndiaDashboard() {
    const grid = $("indiaCitiesGrid");
    if (!grid) return;

    // Show skeletons
    grid.innerHTML = INDIA_CITIES.map(c => `
        <div class="india-city-card city-card-loading" role="listitem" aria-label="${c.name}">
            <div class="skel skel-sm" style="width:60%;margin-bottom:0.5rem"></div>
            <div class="skel skel-lg" style="width:40%;height:2rem"></div>
            <div class="skel skel-sm" style="width:70%;margin-top:0.5rem"></div>
        </div>
    `).join("");

    // Load cities in parallel, with rate limiting (3 at a time)
    const results = [];
    for (let i = 0; i < INDIA_CITIES.length; i += 3) {
        const batch = INDIA_CITIES.slice(i, i + 3);
        const batchResults = await Promise.allSettled(
            batch.map(city => loadCityWeather(city))
        );
        results.push(...batchResults);
        await new Promise(r => setTimeout(r, 300)); // small delay to be respectful
    }

    // Render
    State.indiaCitiesData = INDIA_CITIES.map((city, idx) => ({
        city,
        data: results[idx].status === "fulfilled" ? results[idx].value : null,
    }));
    renderIndiaDashboard();
    renderMapCityMarkers();
}

function renderIndiaDashboard() {
    const grid = $("indiaCitiesGrid");
    if (!grid) return;

    grid.innerHTML = "";
    State.indiaCitiesData.forEach(({ city, data }) => {
        const card = document.createElement("div");
        card.className = "india-city-card";
        card.setAttribute("role", "listitem");
        card.setAttribute("aria-label", `${city.name} weather`);
        card.onclick = () => selectCity(city.name);
        card.style.cursor = "pointer";

        if (data?.current) {
            const temp = safeNum(data.current.temperature_2m);
            const code = safeNum(data.current.weather_code);
            const wind = safeNum(data.current.wind_speed_10m);
            const hum  = safeNum(data.current.relative_humidity_2m);

            card.innerHTML = `
                <div class="city-card-name">
                    <span>${escapeHTML(city.name)}</span>
                    <i class="fa-solid ${wmoIcon(code, data.current.is_day)}" aria-hidden="true"></i>
                </div>
                <div class="city-card-temp">${temp !== null ? fmtTemp(temp) : "--"}</div>
                <div class="city-card-condition">${wmoText(code)}</div>
                <div class="city-card-meta">
                    <span><i class="fa-solid fa-wind" aria-hidden="true"></i> ${wind !== null ? Math.round(wind) + " km/h" : "--"}</span>
                    <span><i class="fa-solid fa-droplet" aria-hidden="true"></i> ${hum !== null ? Math.round(hum) + "%" : "--"}</span>
                    <span style="font-size:0.625rem;color:var(--text-muted)">${city.state}</span>
                </div>
            `;
        } else {
            card.innerHTML = `
                <div class="city-card-name"><span>${escapeHTML(city.name)}</span></div>
                <div class="city-card-temp" style="color:var(--text-muted)">--</div>
                <div class="city-card-condition" style="color:var(--text-muted)">Data unavailable</div>
            `;
        }
        grid.appendChild(card);
    });
}

async function loadCityWeather(city) {
    const url = `${API.WEATHER}?latitude=${city.lat}&longitude=${city.lon}`
        + `&current=temperature_2m,weather_code,wind_speed_10m,relative_humidity_2m,precipitation,cloud_cover,pressure_msl,is_day`
        + `&timezone=Asia%2FKolkata`;
    const res = await fetchWithTimeout(url);
    if (!res.ok) throw new Error(`City weather error: ${res.status}`);
    return res.json();
}


/* =============================================================
   LEAFLET MAP
   ============================================================= */

const OW_TILE_LAYERS = {
    temperature:   "temp_new",
    precipitation: "precipitation_new",
    wind:          "wind_new",
    clouds:        "clouds_new",
    pressure:      "pressure_new",
};

function initializeMap() {
    const container = $("weatherMap");
    if (!container || !window.L) return;

    // Initialize map centered on India
    State.map = L.map("weatherMap", {
        center: [20.5937, 78.9629],
        zoom: 5,
        zoomControl: true,
        attributionControl: true,
    });

    updateBaseMapLayer();
    applyWeatherTileOverlay(State.currentMapLayer);

    console.info("[WeatherGPT] Map initialized.");
}

function updateBaseMapLayer() {
    if (!State.map || !window.L) return;
    const theme = document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";

    if (State.baseTileLayer) {
        State.baseTileLayer.remove();
        State.baseTileLayer = null;
    }

    if (State.backend.available) {
        State.baseTileLayer = L.tileLayer(`${BACKEND.MAP_TILE}?theme=${theme}&z={z}&x={x}&y={y}`, {
            attribution: '© <a href="https://www.maptiler.com/copyright/">MapTiler</a> © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
            maxZoom: 18,
            tileSize: 256,
        }).addTo(State.map);
    } else {
        State.baseTileLayer = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
            attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
            maxZoom: 18,
        }).addTo(State.map);
    }

    if (State.mapTileLayer) {
        State.mapTileLayer.bringToFront();
    }
}

async function loadRadarFrames() {
    try {
        const url = State.backend.available ? BACKEND.RADAR : API.RADAR;
        const res = await fetchWithTimeout(url);
        if (!res.ok) throw new Error(`Radar HTTP ${res.status}`);
        const data = await res.json();
        const frames = Array.isArray(data?.frames)
            ? data.frames
            : [...(data?.radar?.past || []), ...(data?.radar?.nowcast || [])];
        if (frames.length > 0) {
            State.radar.host = data.host || "https://tilecache.rainviewer.com";
            State.radar.frames = frames;
            State.radar.index = frames.length - 1; // Latest live frame
            if (State.currentMapLayer === "radar") {
                renderRadarFrame(State.radar.index);
            }
            return;
        }
    } catch (err) {
        console.warn("[WeatherGPT] Radar load failed:", err.message);
    }
    setText("radarTimestamp", "Radar unavailable");
}

function renderRadarFrame(index) {
    if (!State.map || !window.L || !State.radar.frames.length) return;
    const frame = State.radar.frames[index];
    if (!frame) return;

    if (State.mapTileLayer) {
        State.mapTileLayer.remove();
        State.mapTileLayer = null;
    }

    const tileUrl = `${State.radar.host}${frame.path}/256/{z}/{x}/{y}/2/1_1.png`;
    State.mapTileLayer = L.tileLayer(tileUrl, {
        opacity: 0.78,
        maxNativeZoom: 7,
        maxZoom: 18,
        attribution: 'Radar © <a href="https://www.rainviewer.com/">RainViewer</a>',
    }).addTo(State.map);

    const timeStr = new Date(frame.time * 1000).toLocaleTimeString("en-IN", {
        timeZone: "Asia/Kolkata",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
    });
    setText("radarTimestamp", `Radar: ${timeStr} IST`);
}

function stopRadarPlayback() {
    if (State.radar.timer) {
        clearInterval(State.radar.timer);
        State.radar.timer = null;
    }
    State.radar.playing = false;
    const icon = $("radarPlayIcon");
    if (icon) icon.className = "fa-solid fa-play";
    const btn = $("radarPlayBtn");
    const span = btn?.querySelector("span");
    if (span) span.textContent = "Play Radar";
}

function toggleRadarPlayback() {
    if (State.currentMapLayer !== "radar") {
        switchMapLayer("radar");
    }
    if (!State.radar.frames.length) return;

    if (State.radar.playing) {
        stopRadarPlayback();
        return;
    }

    State.radar.playing = true;
    const icon = $("radarPlayIcon");
    if (icon) icon.className = "fa-solid fa-pause";
    const btn = $("radarPlayBtn");
    const span = btn?.querySelector("span");
    if (span) span.textContent = "Pause";

    State.radar.timer = setInterval(() => {
        if (!State.radar.frames.length || State.currentMapLayer !== "radar") {
            stopRadarPlayback();
            return;
        }
        State.radar.index = (State.radar.index + 1) % State.radar.frames.length;
        renderRadarFrame(State.radar.index);
    }, 900);
}

function applyWeatherTileOverlay(layerName) {
    if (!State.map || !window.L) return;
    if (State.mapTileLayer) {
        State.mapTileLayer.remove();
        State.mapTileLayer = null;
    }

    const controls = $("radarControls");
    if (layerName === "radar") {
        if (controls) controls.hidden = false;
        updateSourceTag("mapLayerStatus", "Live Radar · RainViewer");
        if (State.radar.frames.length) {
            renderRadarFrame(State.radar.index);
        } else {
            loadRadarFrames();
        }
        return;
    }

    stopRadarPlayback();
    if (controls) controls.hidden = true;

    const owLayer = OW_TILE_LAYERS[layerName];
    if (State.backend.available && State.backend.openweather && owLayer) {
        State.mapTileLayer = L.tileLayer(`${BACKEND.WEATHER_TILE}?layer=${owLayer}&z={z}&x={x}&y={y}`, {
            opacity: 0.65,
            maxZoom: 18,
            attribution: 'Weather © <a href="https://openweathermap.org/">OpenWeather</a>',
        }).addTo(State.map);
        updateSourceTag("mapLayerStatus", `OpenWeather · ${layerName.replace(/^\w/, c => c.toUpperCase())}`);
    } else {
        updateSourceTag("mapLayerStatus", `Open-Meteo City Layer · ${layerName.replace(/^\w/, c => c.toUpperCase())}`);
    }
}

function updateMap(lat, lon, name) {
    if (!State.map) return;

    State.map.setView([lat, lon], 9, { animate: true });

    if (State.mapMarker) {
        State.mapMarker.remove();
    }

    State.mapMarker = L.marker([lat, lon])
        .bindPopup(`
            <strong>${escapeHTML(name || "Location")}</strong><br>
            ${lat.toFixed(4)}, ${lon.toFixed(4)}
        `, { className: "wgpt-popup" })
        .addTo(State.map)
        .openPopup();
}

function switchMapLayer(layerName) {
    // Update button active states
    document.querySelectorAll(".map-layer-btn").forEach(b => {
        b.classList.toggle("active", b.dataset.layer === layerName);
    });

    State.currentMapLayer = layerName;

    applyWeatherTileOverlay(layerName);
    updateLegend(layerName);
    renderMapCityMarkers();
    console.info(`[WeatherGPT] Map layer switched to: ${layerName}`);
}

function renderMapCityMarkers() {
    if (!State.map || !window.L) return;

    // Clear previous city markers
    State.mapCityMarkers.forEach(m => m.remove());
    State.mapCityMarkers = [];

    const layer = State.currentMapLayer;
    State.indiaCitiesData.forEach(({ city, data }) => {
        if (!data?.current) return;
        const c = data.current;
        let label = "";
        let icon = "fa-temperature-half";

        if (layer === "temperature") {
            label = fmtTemp(c.temperature_2m);
            icon = wmoIcon(c.weather_code, c.is_day);
        } else if (layer === "radar" || layer === "precipitation") {
            const p = safeNum(c.precipitation);
            label = p !== null ? `${p.toFixed(1)}mm` : "--";
            icon = layer === "radar" ? "fa-satellite-dish" : "fa-cloud-rain";
        } else if (layer === "wind") {
            const w = safeNum(c.wind_speed_10m);
            label = w !== null ? `${Math.round(w)}km/h` : "--";
            icon = "fa-wind";
        } else if (layer === "clouds") {
            const cl = safeNum(c.cloud_cover);
            label = cl !== null ? `${Math.round(cl)}%` : "--";
            icon = "fa-cloud";
        } else if (layer === "pressure") {
            const pr = safeNum(c.pressure_msl);
            label = pr !== null ? `${Math.round(pr)}hPa` : "--";
            icon = "fa-gauge-high";
        }

        const pinIcon = L.divIcon({
            className: "",
            html: `<div class="map-weather-pin"><i class="fa-solid ${icon}"></i><span>${escapeHTML(city.name)} ${escapeHTML(label)}</span></div>`,
            iconSize: [0, 0],
            iconAnchor: [40, 12],
        });

        const marker = L.marker([city.lat, city.lon], { icon: pinIcon })
            .on("click", () => selectCity(city.name))
            .addTo(State.map);
        State.mapCityMarkers.push(marker);
    });
}

function updateLegend(layer) {
    const grad   = $("legendGradient");
    const labels = $("legendLabels");
    if (!grad || !labels) return;

    const legends = {
        radar:         { grad: "linear-gradient(90deg,#38bdf8,#22c55e,#eab308,#f97316,#ef4444,#a855f7)", labels: "Light Rain · Moderate · Heavy · Intense · Hail/Storm" },
        temperature:   { grad: "linear-gradient(90deg,#3B82F6,#39D5FF,#42d99b,#ffc857,#ff9f43,#ff6b7a)", labels: "-20°C · 0°C · 15°C · 25°C · 35°C · 45°C" },
        precipitation: { grad: "linear-gradient(90deg,#c5e8ff,#60a5fa,#3B82F6,#1d4ed8,#1e3a8a)", labels: "0 · 1 · 5 · 10 · 20+ mm" },
        wind:          { grad: "linear-gradient(90deg,#c5e8ff,#60a5fa,#39D5FF,#ffc857,#ff6b7a)", labels: "0 · 20 · 40 · 60 · 80+ km/h" },
        clouds:        { grad: "linear-gradient(90deg,#f0f9ff,#bae6fd,#7dd3fc,#38bdf8,#0369a1)", labels: "0% · 25% · 50% · 75% · 100%" },
        pressure:      { grad: "linear-gradient(90deg,#ff6b7a,#ffc857,#42d99b,#39D5FF,#3B82F6)", labels: "980 · 990 · 1010 · 1020 · 1030 hPa" },
    };

    const l = legends[layer] || legends.radar;
    grad.style.background = l.grad;
    labels.textContent = l.labels.replace(/ · /g, "   ");
}


/* =============================================================
   SAVED LOCATIONS
   ============================================================= */

function loadSavedLocations() {
    try {
        const data = localStorage.getItem("wgpt-locations");
        State.savedLocations = data ? JSON.parse(data) : [];
    } catch {
        State.savedLocations = [];
    }
    renderSavedLocations();
}

function saveRecentLocation(loc) {
    if (!loc?.name) return;
    State.savedLocations = State.savedLocations.filter(l => l.name !== loc.name);
    State.savedLocations.unshift({
        name:        loc.name,
        latitude:    loc.latitude,
        longitude:   loc.longitude,
        admin1:      loc.admin1 || "",
        country:     loc.country || "",
        timezone:    loc.timezone || "Asia/Kolkata",
        elevation:   loc.elevation ?? null,
        displayName: loc.displayName || loc.name,
    });
    if (State.savedLocations.length > 8) State.savedLocations.pop();
    try { localStorage.setItem("wgpt-locations", JSON.stringify(State.savedLocations)); } catch {}
    renderSavedLocations();
}

function renderSavedLocations() {
    const grid  = $("savedLocationGrid");
    const empty = $("emptySavedMsg");
    if (!grid) return;

    grid.querySelectorAll(".saved-card").forEach(el => el.remove());

    if (!State.savedLocations.length) {
        if (empty) empty.hidden = false;
        return;
    }
    if (empty) empty.hidden = true;

    State.savedLocations.forEach(loc => {
        const card = document.createElement("div");
        card.className = "saved-card";
        card.setAttribute("role", "listitem");
        card.setAttribute("tabindex", "0");
        card.setAttribute("aria-label", `View weather for ${loc.name}`);
        card.innerHTML = `
            <div class="saved-card-name"><i class="fa-solid fa-location-dot" style="color:var(--accent);margin-right:0.375rem" aria-hidden="true"></i>${escapeHTML(loc.name)}</div>
            <div class="saved-card-detail">${escapeHTML(loc.admin1 || loc.displayName || "")}</div>
        `;
        const openSaved = () => {
            if (Number.isFinite(loc.latitude) && Number.isFinite(loc.longitude)) {
                loadWeatherForLocation(loc);
            } else {
                selectCity(loc.name);
            }
        };
        card.onclick = openSaved;
        card.onkeydown = e => { if (e.key === "Enter") openSaved(); };
        grid.appendChild(card);
    });
}

function clearSavedLocations() {
    State.savedLocations = [];
    try { localStorage.removeItem("wgpt-locations"); } catch {}
    renderSavedLocations();
}


/* =============================================================
   AI WEATHER ASSISTANT
   ============================================================= */

function toggleAIChat() {
    const win = $("aiChatWindow");
    const btn = $("aiFloatBtn");
    if (!win || !btn) return;
    const isOpen = win.classList.contains("open");
    win.classList.toggle("open", !isOpen);
    win.setAttribute("aria-hidden", String(isOpen));
    btn.setAttribute("aria-expanded", String(!isOpen));
}

function closeAIChat() {
    const win = $("aiChatWindow");
    const btn = $("aiFloatBtn");
    if (!win || !btn) return;
    win.classList.remove("open");
    win.setAttribute("aria-hidden", "true");
    btn.setAttribute("aria-expanded", "false");
}

function handleAIKey(e) {
    if (e.key === "Enter") askAI();
}

async function askAI(question) {
    const input = $("aiQuestion");
    const q = question || (input?.value?.trim() || "");
    if (!q) return;
    if (input) input.value = "";

    const body = $("aiChatBody");
    if (!body) return;

    // Add user message
    appendChatMessage(body, "user", q);

    // Show thinking
    const thinkingRow = document.createElement("div");
    thinkingRow.className = "ai-message-row";
    thinkingRow.innerHTML = `
        <div class="ai-message-avatar" aria-hidden="true"><i class="fa-solid fa-wand-magic-sparkles"></i></div>
        <div class="ai-thinking"><span></span><span></span><span></span></div>
    `;
    body.appendChild(thinkingRow);
    body.scrollTop = body.scrollHeight;

    // Call secure Gemini backend proxy when available
    if (State.backend.available) {
        try {
            const res = await fetchWithTimeout(BACKEND.AI, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    question: q,
                    weather: State.weather,
                    location: State.location,
                    aqi: State.aqi,
                    unit: State.isCelsius ? "C" : "F",
                }),
            });
            const data = await res.json().catch(() => ({}));
            thinkingRow.remove();
            if (res.ok && data?.answer) {
                appendChatMessage(body, "ai", data.answer, `Google Gemini (${data.model || "flash"})`);
                return;
            }
            const errNote = data?.code === "MISSING_API_KEY"
                ? "Gemini API key is not configured on the server. Showing live data summary instead:\n"
                : `Gemini AI is temporarily unavailable (${data?.error || res.status}). Live data summary:\n`;
            appendChatMessage(body, "ai", errNote + generateWeatherAnswer(q), "WeatherGPT Local Summary");
            return;
        } catch (err) {
            thinkingRow.remove();
            appendChatMessage(
                body,
                "ai",
                `Unable to reach Gemini backend (${err.message}). Live data summary:\n` + generateWeatherAnswer(q),
                "WeatherGPT Local Summary"
            );
            return;
        }
    }

    // Static-only mode (no backend server running)
    setTimeout(() => {
        thinkingRow.remove();
        const answer = generateWeatherAnswer(q);
        appendChatMessage(body, "ai", answer, "Live Weather Summary");
    }, 350);
}

function appendChatMessage(body, role, text, sourceLabel = "WeatherGPT AI") {
    const row = document.createElement("div");
    row.className = `ai-message-row${role === "user" ? " user" : ""}`;

    if (role === "user") {
        row.innerHTML = `
            <div class="user-avatar" aria-hidden="true"><i class="fa-solid fa-user"></i></div>
            <div class="ai-message user-msg"><p>${escapeHTML(text)}</p></div>
        `;
    } else {
        row.innerHTML = `
            <div class="ai-message-avatar" aria-hidden="true"><i class="fa-solid fa-wand-magic-sparkles"></i></div>
            <div class="ai-message">
                <span>${escapeHTML(sourceLabel)}</span>
                <p>${escapeHTML(text).replace(/\n/g, "<br>")}</p>
            </div>
        `;
    }
    body.appendChild(row);
    body.scrollTop = body.scrollHeight;
}

function containsAny(text, words) {
    return words.some(w => text.includes(w.toLowerCase()));
}

function generateWeatherAnswer(question) {
    const q = question.toLowerCase().trim();
    const data = State.weather;
    const loc  = State.location;
    const aqi  = State.aqi;

    if (!data?.current) {
        return "Live weather data isn't loaded yet. Please search for a city first, then ask again!";
    }

    const c    = data.current;
    const d    = data.daily;
    const temp = safeNum(c.temperature_2m);
    const feels = safeNum(c.apparent_temperature);
    const hum  = safeNum(c.relative_humidity_2m);
    const wind = safeNum(c.wind_speed_10m);
    const rain = getNextRainProb(data.hourly);
    const vis  = safeNum(c.visibility);
    const uv   = safeNum(d?.uv_index_max?.[0]);
    const code = safeNum(c.weather_code);
    const condition = wmoText(code);
    const city = loc?.name || "this location";

    // Rain / umbrella
    if (containsAny(q, ["rain","barish","baarish","बारिश","umbrella","chata","chatri","छाता","برسات"])) {
        const prob = rain !== null ? Math.round(rain) : null;
        if (prob === null) return "Rain probability data is not available right now.";
        if (prob >= 70) return `🌧️ Yes, rain is very likely in ${city} today — ${prob}% probability. Definitely carry an umbrella. Check the hourly forecast for timing.`;
        if (prob >= 40) return `🌦️ Moderate rain chance (${prob}%) in ${city}. I'd recommend keeping an umbrella handy, just in case.`;
        return `☀️ Rain is unlikely in ${city} right now — only ${prob}% probability. You probably won't need an umbrella.`;
    }

    // Temperature / hot / cold
    if (containsAny(q, ["temperature","temp","hot","cold","garmi","sardi","गरमी","ठंड","kitna","कितना","heat"])) {
        const tempStr = fmtTemp(temp);
        const feelsStr = fmtTemp(feels);
        let extra = "";
        if (temp !== null && temp > 38) extra = " ⚠️ This is very hot. Stay hydrated and avoid peak sun hours.";
        else if (temp !== null && temp < 10) extra = " 🧥 Bundle up warmly!";
        return `🌡️ ${city} is currently ${tempStr}, feeling like ${feelsStr}.${extra}`;
    }

    // AQI / air quality
    if (containsAny(q, ["aqi","air quality","pollution","pm2","pm10","smog","pradushan","प्रदूषण","safe outside","safe to go"])) {
        if (!aqi) return "Air quality data isn't available yet. Please wait for the AQI section to load.";
        const cat = aqiCategory(aqi.aqi);
        const aqiVal = aqi.aqi !== null ? Math.round(aqi.aqi) : "--";
        return `💨 Air Quality in ${city}: AQI ${aqiVal} — ${cat.label}. ${getAQIHealthText(aqi.aqi)}`;
    }

    // Travel
    if (containsAny(q, ["travel","trip","journey","yatra","यात्रा","safe to travel","drive","driving"])) {
        const score = calcScore(data, "travel");
        let assessment;
        if (score >= 75) assessment = "Weather looks good for travel.";
        else if (score >= 50) assessment = "Travel conditions are fair — monitor the route forecast.";
        else assessment = "Challenging conditions for travel. Exercise extra caution.";
        return `✈️ ${assessment} In ${city}: ${condition}, ${fmtTemp(temp)}, wind ${wind !== null ? Math.round(wind) + " km/h" : "--"}, rain chance ${rain !== null ? Math.round(rain) + "%" : "--"}.`;
    }

    // Exercise / outdoor activity
    if (containsAny(q, ["exercise","workout","run","running","gym","sport","bahar","बाहर","outdoor","jogging"])) {
        const score = calcScore(data, "exercise");
        let advice;
        if (score >= 70) advice = "Great conditions for outdoor exercise!";
        else if (temp !== null && temp > 36) advice = "Too hot for outdoor exercise. Train indoors or early morning.";
        else if (rain !== null && rain > 60) advice = "Rain expected. Consider indoor workouts.";
        else advice = "Moderate conditions. Exercise with caution.";
        return `🏃 ${advice} ${city}: ${fmtTemp(temp)}, humidity ${hum !== null ? Math.round(hum) + "%" : "--"}, UV index ${uv !== null ? fmtNum(uv, 1) : "--"}.`;
    }

    // Farming
    if (containsAny(q, ["farm","crop","khet","kisaan","kisan","खेत","किसान","agriculture","irrigation","fasal","फसल"])) {
        const score = calcScore(data, "farming");
        const advice = getProfessionAdvice("Farmer", temp, rain, wind, vis, aqi?.aqi);
        return `🌾 ${advice.title}. ${advice.message}`;
    }

    // Humidity
    if (containsAny(q, ["humidity","moisture","nami","नमी","humid"])) {
        return `💧 Relative humidity in ${city} is currently ${hum !== null ? Math.round(hum) + "%" : "--"}. ${hum !== null && hum > 80 ? "It feels quite muggy." : hum !== null && hum < 30 ? "Air is quite dry." : "Humidity is at comfortable levels."}`;
    }

    // Wind
    if (containsAny(q, ["wind","hawa","हवा","breeze","storm","aandhi","आंधी","gust"])) {
        const dir = windDirLabel(c.wind_direction_10m);
        return `💨 Wind in ${city}: ${wind !== null ? Math.round(wind) + " km/h" : "--"} from ${dir}. Gusts up to ${safeNum(c.wind_gusts_10m) !== null ? Math.round(safeNum(c.wind_gusts_10m)) + " km/h" : "--"}.`;
    }

    // UV
    if (containsAny(q, ["uv","ultraviolet","sunscreen","sun protection","धूप"])) {
        const uvVal = uv !== null ? fmtNum(uv, 1) : "--";
        let advice = "";
        if (uv !== null && uv >= 11) advice = "Extreme UV. Avoid all outdoor exposure 10am–4pm. Apply SPF 50+.";
        else if (uv !== null && uv >= 8) advice = "Very high UV. Apply SPF 30+. Wear protective clothing.";
        else if (uv !== null && uv >= 6) advice = "High UV. Sunscreen recommended.";
        else advice = "UV is moderate or low today.";
        return `☀️ UV Index today in ${city}: ${uvVal}. ${advice}`;
    }

    // Fog / visibility
    if (containsAny(q, ["fog","dhund","धुंध","visibility","kohra","कोहरा","smog"])) {
        return `👁️ Visibility in ${city}: ${fmtVis(vis)}. ${vis !== null && vis < 2000 ? "⚠️ Reduced visibility. Take extra care while driving." : "Visibility is good."}`;
    }

    // General weather
    if (containsAny(q, ["weather","mausam","मौसम","forecast","condition","today","aaj","आज","abhi","अभी"])) {
        return `🌤️ ${city} right now: ${condition}, ${fmtTemp(temp)} (feels ${fmtTemp(feels)}). Humidity ${hum !== null ? Math.round(hum) + "%" : "--"}, wind ${wind !== null ? Math.round(wind) + " km/h" : "--"}, rain ${rain !== null ? Math.round(rain) + "%" : "--"} chance. ${aqi ? `AQI: ${aqi.aqi !== null ? Math.round(aqi.aqi) : "--"} (${aqiCategory(aqi.aqi).label}).` : ""}`;
    }

    return `🤖 I can answer questions about weather in ${city}! Try: "Will it rain?", "Is it safe to travel?", "What's the AQI?", "Should I exercise outside?", "What's the temperature?" — in Hindi or English.`;
}


/* =============================================================
   VOICE ALERT
   ============================================================= */

// (functions speakCurrentAlert and stopVoiceAlert defined in alerts section above)


/* =============================================================
   SCROLL TO TOP / SMOOTH NAV
   ============================================================= */

// Smooth scroll for anchor links
document.addEventListener("click", e => {
    const a = e.target.closest("a[href^='#']");
    if (!a) return;
    const id = a.getAttribute("href").slice(1);
    const target = document.getElementById(id);
    if (target) {
        e.preventDefault();
        target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
});


/* =============================================================
   INITIALIZE
   ============================================================= */

document.addEventListener("DOMContentLoaded", async () => {

    // 1. UI init
    initializeTheme();
    initNavbar();
    startISTClock();

    // 2. Detect backend proxy (/api/health) before initializing map & weather
    await detectBackend();

    // 3. Map (uses Live Radar + MapTiler/OpenWeather tiles when backend is available)
    initializeMap();

    // 4. Saved locations
    loadSavedLocations();

    // 5. India dashboard (async, non-blocking)
    loadIndiaDashboard().catch(e => console.warn("India dashboard:", e.message));

    // 6. Load default city (Lucknow — India focus)
    selectCity("Lucknow");

    // 7. Set initial map legend
    updateLegend("radar");

    console.info("[WeatherGPT] Application initialized. India's Intelligent Weather Companion.");
});


/* =============================================================
   KEYBOARD SHORTCUTS
   ============================================================= */

document.addEventListener("keydown", e => {
    // Escape closes AI chat and mobile menu
    if (e.key === "Escape") {
        closeAIChat();
        closeMobileMenu();
        hideLocationResults();
    }
    // Ctrl+/ focuses search
    if (e.ctrlKey && e.key === "/") {
        e.preventDefault();
        const input = $("cityInput");
        if (input) { input.focus(); input.select(); }
    }
});
