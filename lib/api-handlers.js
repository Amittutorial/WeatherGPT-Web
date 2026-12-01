/* =============================================================
   WEATHERGPT — SHARED BACKEND API HANDLERS
   Works identically in Vercel Serverless (/api/*) and local server.js
   Keeps OPENWEATHER_API_KEY, GEMINI_API_KEY, MAPTILER_API_KEY server-side.
   ============================================================= */

"use strict";

const dns = require("dns");
const fs = require("fs");
const https = require("https");
const path = require("path");

// Prefer IPv4 on Windows/NAT64 networks where IPv6 stalls
if (typeof dns.setDefaultResultOrder === "function") {
    dns.setDefaultResultOrder("ipv4first");
}

/* -------------------------------------------------------------
   LOAD .env (local development; Vercel injects process.env)
   ------------------------------------------------------------- */
function loadDotEnv() {
    const envPath = path.join(__dirname, "..", ".env");
    if (!fs.existsSync(envPath)) return;
    try {
        const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
        for (const raw of lines) {
            const line = raw.trim();
            if (!line || line.startsWith("#")) continue;
            const eq = line.indexOf("=");
            if (eq <= 0) continue;
            const key = line.slice(0, eq).trim();
            let val = line.slice(eq + 1).trim();
            if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
                val = val.slice(1, -1);
            }
            if (!(key in process.env)) {
                process.env[key] = val;
            }
        }
    } catch (err) {
        console.warn("[WeatherGPT API] Could not parse .env:", err.message);
    }
}
loadDotEnv();

/* -------------------------------------------------------------
   IN-MEMORY TTL CACHE & SLIDING-WINDOW RATE LIMITER
   ------------------------------------------------------------- */
const cache = new Map();
const MAX_CACHE_ENTRIES = 400;

function getCache(key) {
    const entry = cache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
        cache.delete(key);
        return null;
    }
    return entry;
}

function setCache(key, value, ttlMs) {
    if (cache.size >= MAX_CACHE_ENTRIES) {
        const firstKey = cache.keys().next().value;
        if (firstKey !== undefined) cache.delete(firstKey);
    }
    cache.set(key, {
        value,
        cachedAt: new Date().toISOString(),
        expiresAt: Date.now() + ttlMs,
    });
}

const rateBuckets = new Map();
function checkRateLimit(req, bucketName, maxRequests, windowMs = 60000) {
    const ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "local")
        .split(",")[0]
        .trim();
    const key = `${bucketName}:${ip}`;
    const now = Date.now();
    let bucket = rateBuckets.get(key);
    if (!bucket || now - bucket.windowStart > windowMs) {
        bucket = { windowStart: now, count: 0 };
    }
    bucket.count += 1;
    rateBuckets.set(key, bucket);
    if (rateBuckets.size > 2000) rateBuckets.clear();
    return bucket.count <= maxRequests;
}

/* -------------------------------------------------------------
   HTTP & FETCH HELPERS
   ------------------------------------------------------------- */
function getQuery(req) {
    if (req.query && typeof req.query === "object") return req.query;
    const urlObj = new URL(req.url || "/", "http://localhost");
    const out = {};
    for (const [k, v] of urlObj.searchParams.entries()) out[k] = v;
    return out;
}

async function readJsonBody(req) {
    if (req.body && typeof req.body === "object") return req.body;
    if (typeof req.body === "string") return JSON.parse(req.body);
    return new Promise((resolve, reject) => {
        let size = 0;
        const chunks = [];
        req.on("data", (chunk) => {
            size += chunk.length;
            if (size > 100 * 1024) {
                reject(new Error("Payload too large"));
                req.destroy();
                return;
            }
            chunks.push(chunk);
        });
        req.on("end", () => {
            if (!chunks.length) return resolve({});
            try {
                resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
            } catch {
                reject(new Error("Invalid JSON body"));
            }
        });
        req.on("error", reject);
    });
}

function sendJson(res, status, data, cacheHeader = "no-store") {
    res.statusCode = status;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", cacheHeader);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.end(JSON.stringify(data));
}

async function fetchWithRetry(url, options = {}, timeoutMs = 10000, retries = 1) {
    let lastError = null;
    for (let attempt = 0; attempt <= retries; attempt++) {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), timeoutMs);
        try {
            const resp = await fetch(url, { ...options, signal: ctrl.signal });
            clearTimeout(timer);
            if (resp.status >= 500 && attempt < retries) {
                await new Promise((r) => setTimeout(r, 350));
                continue;
            }
            return resp;
        } catch (err) {
            clearTimeout(timer);
            lastError = err;
            if (attempt < retries) {
                await new Promise((r) => setTimeout(r, 350));
                continue;
            }
        }
    }
    throw lastError || new Error("Upstream fetch failed");
}

function parseCoords(query) {
    const lat = Number(query.lat);
    const lon = Number(query.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
        return null;
    }
    return { lat, lon };
}

/* -------------------------------------------------------------
   WEATHER CODE MAPPING (OpenWeather ID -> WMO code)
   ------------------------------------------------------------- */
function owIdToWmo(owId) {
    const id = Number(owId);
    if (!Number.isFinite(id)) return 0;
    if (id === 800) return 0;
    if (id === 801) return 1;
    if (id === 802) return 2;
    if (id === 803 || id === 804) return 3;
    if (id >= 200 && id <= 232) return id >= 210 && id <= 221 ? 95 : 96;
    if (id >= 300 && id <= 321) return id >= 312 ? 55 : 51;
    if (id === 500) return 61;
    if (id === 501) return 63;
    if (id >= 502 && id <= 504) return 65;
    if (id === 511) return 66;
    if (id >= 520 && id <= 531) return id >= 522 ? 82 : 80;
    if (id >= 600 && id <= 622) return id >= 602 ? 75 : 71;
    if (id >= 701 && id <= 741) return 45;
    if (id >= 751 && id <= 781) return 48;
    return 2;
}

/* -------------------------------------------------------------
   1. HEALTH HANDLER
   ------------------------------------------------------------- */
async function handleHealth(req, res) {
    if (req.method !== "GET") return sendJson(res, 405, { error: "Method not allowed" });
    return sendJson(res, 200, {
        ok: true,
        providers: {
            openweather: Boolean(process.env.OPENWEATHER_API_KEY),
            gemini: Boolean(process.env.GEMINI_API_KEY),
            maptiler: Boolean(process.env.MAPTILER_API_KEY),
            openmeteo: true,
            rainviewer: true,
        },
        timestamp: new Date().toISOString(),
    });
}

/* -------------------------------------------------------------
   2. GEOCODING + WEATHER HANDLER (OpenWeather + Open-Meteo + Nominatim)
   ------------------------------------------------------------- */
async function geocodeList(q) {
    const clean = String(q || "").trim();
    if (!clean) return [];

    const owKey = process.env.OPENWEATHER_API_KEY;
    const isPin = /^\d{6}$/.test(clean);
    const results = [];

    // Indian 6-digit PIN code via OpenWeather ZIP API
    if (isPin && owKey) {
        try {
            const url = `https://api.openweathermap.org/geo/1.0/zip?zip=${clean},IN&appid=${encodeURIComponent(owKey)}`;
            const r = await fetchWithRetry(url, {}, 7000, 0);
            if (r.ok) {
                const z = await r.json();
                if (Number.isFinite(z?.lat) && Number.isFinite(z?.lon)) {
                    results.push({
                        name: z.name || `PIN ${clean}`,
                        latitude: Number(z.lat),
                        longitude: Number(z.lon),
                        country: "India",
                        countryCode: "IN",
                        admin1: "",
                        district: "",
                        timezone: "Asia/Kolkata",
                        elevation: null,
                        displayName: `${z.name || clean}, India (${clean})`,
                        geocoder: "OpenWeather ZIP",
                    });
                }
            }
        } catch {}
    }

    // 1. OpenWeather Direct Geocoding
    if (!isPin && owKey) {
        try {
            const url = `https://api.openweathermap.org/geo/1.0/direct?q=${encodeURIComponent(clean)}&limit=6&appid=${encodeURIComponent(owKey)}`;
            const res = await fetchWithRetry(url, {}, 7000, 1);
            if (res.ok) {
                const list = await res.json();
                if (Array.isArray(list)) {
                    for (const item of list) {
                        results.push({
                            name: item.name || clean,
                            latitude: Number(item.lat),
                            longitude: Number(item.lon),
                            country: item.country === "IN" ? "India" : (item.country || ""),
                            countryCode: item.country || "",
                            admin1: item.state || "",
                            district: "",
                            timezone: item.country === "IN" ? "Asia/Kolkata" : "",
                            elevation: null,
                            displayName: [item.name, item.state, item.country === "IN" ? "India" : item.country].filter(Boolean).join(", "),
                            geocoder: "OpenWeather Geo",
                        });
                    }
                }
            }
        } catch (err) {
            console.warn("[WeatherGPT API] OpenWeather geo failed:", err.message);
        }
    }

    // 2. Open-Meteo Geocoding
    if (!isPin && results.length < 3) {
        try {
            const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(clean)}&count=8&language=en&format=json`;
            const res = await fetchWithRetry(url, {}, 7000, 1);
            if (res.ok) {
                const data = await res.json();
                if (Array.isArray(data?.results)) {
                    for (const r of data.results) {
                        results.push({
                            name: r.name || clean,
                            latitude: Number(r.latitude),
                            longitude: Number(r.longitude),
                            country: r.country || "",
                            countryCode: r.country_code || "",
                            admin1: r.admin1 || "",
                            district: r.admin2 || "",
                            timezone: r.timezone || "Asia/Kolkata",
                            elevation: Number.isFinite(Number(r.elevation)) ? Number(r.elevation) : null,
                            displayName: [r.name, r.admin2, r.admin1, r.country].filter(Boolean).join(", "),
                            geocoder: "Open-Meteo Geo",
                        });
                    }
                }
            }
        } catch (err) {
            console.warn("[WeatherGPT API] Open-Meteo geo failed:", err.message);
        }
    }

    // 3. Nominatim server-side (handles Indian towns/tehsils/villages like Bakshi Ka Talab and PIN codes)
    if (results.length === 0) {
        try {
            const nomUrl = isPin
                ? `https://nominatim.openstreetmap.org/search?postalcode=${clean}&country=India&format=json&addressdetails=1&limit=5`
                : `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(clean)}&format=json&addressdetails=1&limit=6&countrycodes=in`;
            const res = await fetchWithRetry(nomUrl, { headers: { "User-Agent": "WeatherGPT-India/2.0 (https://weather-gpt-web-kw7p.vercel.app)" } }, 8000, 0);
            if (res.ok) {
                const list = await res.json();
                if (Array.isArray(list)) {
                    for (const item of list) {
                        const a = item.address || {};
                        const name = a.city || a.town || a.village || a.suburb || a.municipality || a.county || item.name || clean;
                        results.push({
                            name,
                            latitude: Number(item.lat),
                            longitude: Number(item.lon),
                            country: a.country || "India",
                            countryCode: (a.country_code || "in").toUpperCase(),
                            admin1: a.state || "",
                            district: a.state_district || a.county || "",
                            timezone: "Asia/Kolkata",
                            elevation: null,
                            displayName: item.display_name || name,
                            geocoder: "OpenStreetMap Nominatim",
                        });
                    }
                }
            }
        } catch (err) {
            console.warn("[WeatherGPT API] Nominatim geo failed:", err.message);
        }
    }

    // Prioritize India results first, deduplicate by ~5km grid
    const seen = new Set();
    const sorted = [
        ...results.filter((r) => (r.countryCode || "").toUpperCase() === "IN"),
        ...results.filter((r) => (r.countryCode || "").toUpperCase() !== "IN"),
    ];
    return sorted.filter((r) => {
        if (!Number.isFinite(r.latitude) || !Number.isFinite(r.longitude)) return false;
        const key = `${r.name.toLowerCase()}:${r.latitude.toFixed(1)},${r.longitude.toFixed(1)}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    }).slice(0, 8);
}

async function geocodeQuery(q) {
    const list = await geocodeList(q);
    return list[0] || null;
}

async function handleGeocode(req, res) {
    if (req.method !== "GET") return sendJson(res, 405, { error: "Method not allowed" });
    if (!checkRateLimit(req, "geocode", 180)) {
        return sendJson(res, 429, { error: "Too many search requests." });
    }
    const q = String(getQuery(req).q || "").trim();
    if (q.length < 2 || q.length > 120) {
        return sendJson(res, 400, { error: "Query must be 2-120 characters." });
    }
    const cacheKey = `geo:${q.toLowerCase()}`;
    const cached = getCache(cacheKey);
    if (cached) return sendJSONCached(res, cached.value);

    const results = await geocodeList(q);
    setCache(cacheKey, { results }, 30 * 60 * 1000);
    return sendJson(res, 200, { results });
}

function sendJSONCached(res, value) {
    return sendJson(res, 200, value);
}

async function handleWeather(req, res) {
    if (req.method !== "GET") return sendJson(res, 405, { error: "Method not allowed" });
    if (!checkRateLimit(req, "weather", 120)) {
        return sendJson(res, 429, { error: "Too many weather requests. Please wait a minute." });
    }

    const query = getQuery(req);
    let coords = parseCoords(query);
    let resolvedLocation = null;

    if (!coords) {
        const q = String(query.q || "").trim();
        if (!q || q.length > 120) {
            return sendJson(res, 400, { error: "Provide valid lat/lon or location query q." });
        }
        resolvedLocation = await geocodeQuery(q);
        if (!resolvedLocation) {
            return sendJson(res, 404, { error: "Location not found. Try adding district, state, or country." });
        }
        coords = { lat: resolvedLocation.latitude, lon: resolvedLocation.longitude };
    }

    const cacheKey = `weather:${coords.lat.toFixed(3)},${coords.lon.toFixed(3)}`;
    const cached = getCache(cacheKey);
    if (cached) {
        return sendJson(res, 200, {
            ...cached.value,
            location: resolvedLocation || cached.value.location,
            meta: {
                ...cached.value.meta,
                cached: true,
                cachedAt: cached.cachedAt,
            },
        });
    }

    const owKey = process.env.OPENWEATHER_API_KEY;

    const currentVars = [
        "temperature_2m", "relative_humidity_2m", "apparent_temperature", "is_day",
        "precipitation", "rain", "weather_code", "cloud_cover", "pressure_msl",
        "surface_pressure", "wind_speed_10m", "wind_direction_10m", "wind_gusts_10m",
        "visibility", "dew_point_2m",
    ].join(",");

    const hourlyVars = [
        "temperature_2m", "apparent_temperature", "precipitation_probability",
        "precipitation", "rain", "weather_code", "wind_speed_10m", "relative_humidity_2m",
        "visibility", "cloud_cover", "uv_index",
    ].join(",");

    const dailyVars = [
        "weather_code", "temperature_2m_max", "temperature_2m_min",
        "apparent_temperature_max", "apparent_temperature_min",
        "sunrise", "sunset", "uv_index_max", "precipitation_sum", "rain_sum",
        "precipitation_probability_max", "wind_speed_10m_max", "wind_gusts_10m_max",
    ].join(",");

    const omUrl = `https://api.open-meteo.com/v1/forecast?latitude=${coords.lat}&longitude=${coords.lon}`
        + `&current=${currentVars}&hourly=${hourlyVars}&daily=${dailyVars}`
        + `&forecast_days=10&timezone=auto&temperature_unit=celsius&wind_speed_unit=kmh&precipitation_unit=mm`;

    const owUrl = owKey
        ? `https://api.openweathermap.org/data/2.5/weather?lat=${coords.lat}&lon=${coords.lon}&units=metric&appid=${encodeURIComponent(owKey)}`
        : null;

    const owForecastUrl = owKey
        ? `https://api.openweathermap.org/data/2.5/forecast?lat=${coords.lat}&lon=${coords.lon}&units=metric&appid=${encodeURIComponent(owKey)}`
        : null;

    const [omResult, owResult, owForecastResult] = await Promise.allSettled([
        fetchWithRetry(omUrl, {}, 10000, 1).then(async (r) => {
            if (!r.ok) throw new Error(`Open-Meteo HTTP ${r.status}`);
            return r.json();
        }),
        owUrl
            ? fetchWithRetry(owUrl, {}, 10000, 1).then(async (r) => {
                if (!r.ok) throw new Error(`OpenWeather HTTP ${r.status}`);
                return r.json();
            })
            : Promise.resolve(null),
        owForecastUrl
            ? fetchWithRetry(owForecastUrl, {}, 10000, 1).then(async (r) => {
                if (!r.ok) throw new Error(`OpenWeather Forecast HTTP ${r.status}`);
                return r.json();
            })
            : Promise.resolve(null),
    ]);

    const omData = omResult.status === "fulfilled" ? omResult.value : null;
    const owData = owResult.status === "fulfilled" ? owResult.value : null;
    const owForecast = owForecastResult.status === "fulfilled" ? owForecastResult.value : null;

    if (!omData && !owData) {
        return sendJson(res, 502, {
            error: "Both OpenWeather and Open-Meteo providers failed to respond.",
            details: {
                openweather: owResult.reason?.message || "Unavailable",
                openmeteo: omResult.reason?.message || "Unavailable",
            },
        });
    }

    const sources = [];
    if (owData) sources.push("OpenWeather");
    if (omData) sources.push("Open-Meteo");

    // Start from Open-Meteo structure (guaranteed 10-day + hourly) or synthesize if only OpenWeather succeeded
    const merged = omData ? { ...omData } : {
        latitude: coords.lat,
        longitude: coords.lon,
        timezone: "Asia/Kolkata",
        current: {},
        hourly: { time: [], temperature_2m: [], precipitation_probability: [], weather_code: [], wind_speed_10m: [], uv_index: [] },
        daily: { time: [], weather_code: [], temperature_2m_max: [], temperature_2m_min: [], sunrise: [], sunset: [], precipitation_probability_max: [] },
    };

    // Enrich current conditions with live OpenWeather station observation
    if (owData && owData.main) {
        const owWeather = owData.weather?.[0] || {};
        const iconCode = String(owWeather.icon || "");
        const owIsDay = iconCode ? (iconCode.endsWith("d") ? 1 : 0) : (merged.current?.is_day ?? 1);
        const owWindKmh = Number.isFinite(owData.wind?.speed) ? owData.wind.speed * 3.6 : merged.current?.wind_speed_10m;
        const owGustKmh = Number.isFinite(owData.wind?.gust) ? owData.wind.gust * 3.6 : merged.current?.wind_gusts_10m;
        const owRain1h = owData.rain?.["1h"] ?? owData.rain?.["3h"];

        merged.current = {
            ...merged.current,
            temperature_2m: owData.main.temp ?? merged.current?.temperature_2m,
            apparent_temperature: owData.main.feels_like ?? merged.current?.apparent_temperature,
            relative_humidity_2m: owData.main.humidity ?? merged.current?.relative_humidity_2m,
            pressure_msl: owData.main.pressure ?? merged.current?.pressure_msl,
            cloud_cover: owData.clouds?.all ?? merged.current?.cloud_cover,
            wind_speed_10m: owWindKmh,
            wind_direction_10m: owData.wind?.deg ?? merged.current?.wind_direction_10m,
            wind_gusts_10m: owGustKmh,
            visibility: owData.visibility ?? merged.current?.visibility,
            precipitation: owRain1h !== undefined ? owRain1h : (merged.current?.precipitation ?? 0),
            weather_code: owWeather.id ? owIdToWmo(owWeather.id) : merged.current?.weather_code,
            is_day: owIsDay,
        };

        merged.openweather = {
            stationName: owData.name || "",
            conditionMain: owWeather.main || "",
            conditionDescription: owWeather.description || "",
            conditionId: owWeather.id || null,
            icon: iconCode,
            sunriseEpoch: owData.sys?.sunrise || null,
            sunsetEpoch: owData.sys?.sunset || null,
            observedAtEpoch: owData.dt || null,
        };

        // If Open-Meteo failed, populate hourly & daily fallbacks from OpenWeather 5-day 3h forecast
        if (!omData && owForecast?.list?.length) {
            merged.hourly.time = owForecast.list.map((item) => new Date(item.dt * 1000).toISOString());
            merged.hourly.temperature_2m = owForecast.list.map((item) => item.main?.temp);
            merged.hourly.precipitation_probability = owForecast.list.map((item) => Math.round((item.pop || 0) * 100));
            merged.hourly.weather_code = owForecast.list.map((item) => owIdToWmo(item.weather?.[0]?.id));
            merged.hourly.wind_speed_10m = owForecast.list.map((item) => (item.wind?.speed || 0) * 3.6);

            const byDay = new Map();
            for (const item of owForecast.list) {
                const day = new Date(item.dt * 1000).toISOString().slice(0, 10);
                if (!byDay.has(day)) byDay.set(day, []);
                byDay.get(day).push(item);
            }
            for (const [day, items] of byDay.entries()) {
                merged.daily.time.push(day);
                merged.daily.temperature_2m_max.push(Math.max(...items.map((x) => x.main?.temp_max ?? x.main?.temp ?? 0)));
                merged.daily.temperature_2m_min.push(Math.min(...items.map((x) => x.main?.temp_min ?? x.main?.temp ?? 0)));
                merged.daily.precipitation_probability_max.push(Math.max(...items.map((x) => Math.round((x.pop || 0) * 100))));
                merged.daily.weather_code.push(owIdToWmo(items[Math.floor(items.length / 2)]?.weather?.[0]?.id));
                merged.daily.sunrise.push(owData.sys?.sunrise ? new Date(owData.sys.sunrise * 1000).toISOString() : null);
                merged.daily.sunset.push(owData.sys?.sunset ? new Date(owData.sys.sunset * 1000).toISOString() : null);
            }
        }
    }

    const payload = {
        ...merged,
        location: resolvedLocation,
        meta: {
            sources,
            fetchedAt: new Date().toISOString(),
            cached: false,
            units: "metric",
        },
    };

    setCache(cacheKey, payload, 5 * 60 * 1000); // 5-minute TTL
    return sendJson(res, 200, payload);
}

/* -------------------------------------------------------------
   3. AIR QUALITY HANDLER (OpenWeather Air Pollution + Open-Meteo fallback)
   ------------------------------------------------------------- */
function calcAqiFromPM(pm25, pm10) {
    if (Number.isFinite(pm25)) {
        if (pm25 <= 12) return Math.round((pm25 * 50) / 12);
        if (pm25 <= 35.4) return Math.round(50 + ((pm25 - 12) * 50) / 23.4);
        if (pm25 <= 55.4) return Math.round(100 + ((pm25 - 35.4) * 50) / 20);
        if (pm25 <= 150.4) return Math.round(150 + ((pm25 - 55.4) * 50) / 95);
        if (pm25 <= 250.4) return Math.round(200 + ((pm25 - 150.4) * 100) / 100);
        return Math.round(300 + ((pm25 - 250.4) * 200) / 149.6);
    }
    if (Number.isFinite(pm10)) {
        if (pm10 <= 54) return Math.round((pm10 * 50) / 54);
        if (pm10 <= 154) return Math.round(50 + ((pm10 - 54) * 50) / 100);
        if (pm10 <= 254) return Math.round(100 + ((pm10 - 154) * 50) / 100);
        return Math.round(150 + ((pm10 - 254) * 100) / 100);
    }
    return null;
}

async function handleAQI(req, res) {
    if (req.method !== "GET") return sendJson(res, 405, { error: "Method not allowed" });
    if (!checkRateLimit(req, "aqi", 120)) {
        return sendJson(res, 429, { error: "Too many AQI requests." });
    }

    const coords = parseCoords(getQuery(req));
    if (!coords) return sendJson(res, 400, { error: "Valid lat and lon are required." });

    const cacheKey = `aqi:${coords.lat.toFixed(3)},${coords.lon.toFixed(3)}`;
    const cached = getCache(cacheKey);
    if (cached) {
        return sendJson(res, 200, { ...cached.value, cached: true, cachedAt: cached.cachedAt });
    }

    const owKey = process.env.OPENWEATHER_API_KEY;
    if (owKey) {
        try {
            const url = `https://api.openweathermap.org/data/2.5/air_pollution?lat=${coords.lat}&lon=${coords.lon}&appid=${encodeURIComponent(owKey)}`;
            const resp = await fetchWithRetry(url, {}, 9000, 1);
            if (resp.ok) {
                const json = await resp.json();
                const item = json?.list?.[0];
                if (item?.components) {
                    const c = item.components;
                    const pm25 = Number.isFinite(c.pm2_5) ? c.pm2_5 : null;
                    const pm10 = Number.isFinite(c.pm10) ? c.pm10 : null;
                    const result = {
                        pm25,
                        pm10,
                        no2: Number.isFinite(c.no2) ? c.no2 : null,
                        so2: Number.isFinite(c.so2) ? c.so2 : null,
                        o3: Number.isFinite(c.o3) ? c.o3 : null,
                        co: Number.isFinite(c.co) ? c.co : null,
                        nh3: Number.isFinite(c.nh3) ? c.nh3 : null,
                        owScale: item.main?.aqi || null,
                        aqi: calcAqiFromPM(pm25, pm10),
                        source: "OpenWeather Air Pollution API",
                        fetchedAt: new Date().toISOString(),
                        cached: false,
                    };
                    setCache(cacheKey, result, 10 * 60 * 1000);
                    return sendJson(res, 200, result);
                }
            }
        } catch (err) {
            console.warn("[WeatherGPT API] OpenWeather AQI fallback:", err.message);
        }
    }

    // Fallback: Open-Meteo Air Quality
    try {
        const omUrl = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${coords.lat}&longitude=${coords.lon}`
            + `&hourly=pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone&forecast_days=1&timezone=auto`;
        const resp = await fetchWithRetry(omUrl, {}, 9000, 1);
        if (!resp.ok) throw new Error(`Open-Meteo AQI HTTP ${resp.status}`);
        const json = await resp.json();
        const h = json?.hourly || {};
        const times = h.time || [];
        const now = Date.now();
        let idx = 0, bestDiff = Infinity;
        times.forEach((t, i) => {
            const diff = Math.abs(new Date(t).getTime() - now);
            if (diff < bestDiff) { bestDiff = diff; idx = i; }
        });
        const pm25 = Number.isFinite(Number(h.pm2_5?.[idx])) ? Number(h.pm2_5[idx]) : null;
        const pm10 = Number.isFinite(Number(h.pm10?.[idx])) ? Number(h.pm10[idx]) : null;
        const result = {
            pm25,
            pm10,
            no2: Number.isFinite(Number(h.nitrogen_dioxide?.[idx])) ? Number(h.nitrogen_dioxide[idx]) : null,
            so2: Number.isFinite(Number(h.sulphur_dioxide?.[idx])) ? Number(h.sulphur_dioxide[idx]) : null,
            o3: Number.isFinite(Number(h.ozone?.[idx])) ? Number(h.ozone[idx]) : null,
            co: Number.isFinite(Number(h.carbon_monoxide?.[idx])) ? Number(h.carbon_monoxide[idx]) : null,
            owScale: null,
            aqi: calcAqiFromPM(pm25, pm10),
            source: "Open-Meteo Air Quality",
            fetchedAt: new Date().toISOString(),
            cached: false,
        };
        setCache(cacheKey, result, 10 * 60 * 1000);
        return sendJson(res, 200, result);
    } catch (err) {
        return sendJson(res, 502, { error: "Air quality data unavailable.", details: err.message });
    }
}

/* -------------------------------------------------------------
   4. GEMINI AI ASSISTANT HANDLER
   ------------------------------------------------------------- */
const GEMINI_MODELS = [
    "gemini-3.5-flash",
    "gemini-3.5-flash-lite",
    "gemini-3.7-flash",
    "gemini-3.8-flash",
];

function postJsonIPv4(urlStr, payload, timeoutMs = 14000) {
    return new Promise((resolve, reject) => {
        const u = new URL(urlStr);
        const body = JSON.stringify(payload);
        const req = https.request(
            {
                hostname: u.hostname,
                port: 443,
                path: u.pathname + u.search,
                method: "POST",
                family: 4,
                headers: {
                    "Content-Type": "application/json",
                    "Content-Length": Buffer.byteLength(body),
                },
            },
            (res) => {
                const chunks = [];
                res.on("data", (c) => chunks.push(c));
                res.on("end", () => {
                    const text = Buffer.concat(chunks).toString("utf8");
                    let json = {};
                    try { json = JSON.parse(text); } catch {}
                    resolve({ ok: res.statusCode >= 200 && res.statusCode < 300, status: res.statusCode, json });
                });
            }
        );
        req.setTimeout(timeoutMs, () => {
            req.destroy(new Error("Gemini request timeout"));
        });
        req.on("error", reject);
        req.write(body);
        req.end();
    });
}

async function handleAI(req, res) {
    if (req.method !== "POST") return sendJson(res, 405, { error: "Method not allowed" });
    if (!checkRateLimit(req, "ai", 30)) {
        return sendJson(res, 429, { error: "Too many AI questions. Please wait a minute." });
    }

    const geminiKey = process.env.GEMINI_API_KEY;
    if (!geminiKey) {
        return sendJson(res, 503, {
            error: "GEMINI_API_KEY is not configured on the server.",
            code: "MISSING_API_KEY",
        });
    }

    let body;
    try {
        body = await readJsonBody(req);
    } catch (err) {
        return sendJson(res, 400, { error: err.message });
    }

    const question = String(body?.question || "").trim();
    if (!question || question.length > 500) {
        return sendJson(res, 400, { error: "Question must be between 1 and 500 characters." });
    }

    const weatherContext = {
        location: body?.location || null,
        current: body?.weather?.current || null,
        openweather: body?.weather?.openweather || null,
        dailySummary: body?.weather?.daily ? {
            dates: body.weather.daily.time?.slice(0, 5),
            maxTempsC: body.weather.daily.temperature_2m_max?.slice(0, 5),
            minTempsC: body.weather.daily.temperature_2m_min?.slice(0, 5),
            rainProbMaxPct: body.weather.daily.precipitation_probability_max?.slice(0, 5),
            uvMax: body.weather.daily.uv_index_max?.slice(0, 3),
        } : null,
        nextHours: body?.weather?.hourly ? {
            time: body.weather.hourly.time?.slice(0, 12),
            tempC: body.weather.hourly.temperature_2m?.slice(0, 12),
            rainProbPct: body.weather.hourly.precipitation_probability?.slice(0, 12),
        } : null,
        aqi: body?.aqi || null,
        unitPreference: body?.unit === "F" ? "Fahrenheit" : "Celsius",
        istTime: new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }),
    };

    const systemInstruction = [
        "You are WeatherGPT AI, India's Intelligent Weather Companion.",
        "STRICT RULES:",
        "1. Answer ONLY using the real weather, forecast, location, and AQI data provided in LIVE_WEATHER_CONTEXT.",
        "2. NEVER invent temperatures, rain probabilities, AQI readings, or official IMD warnings.",
        "3. Reply in the same language as the user's question (Hindi, Hinglish, or English).",
        "4. Keep responses concise (3-5 sentences), practical, and easy to understand for Indian users (commuters, farmers, travelers, families).",
        "5. If data for a requested metric or another city isn't in LIVE_WEATHER_CONTEXT, clearly say so instead of guessing.",
        "6. Remind users to check official IMD alerts at mausam.imd.gov.in if discussing severe weather risks.",
    ].join("\n");

    const promptPayload = {
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [
            {
                role: "user",
                parts: [
                    {
                        text: `LIVE_WEATHER_CONTEXT:\n${JSON.stringify(weatherContext)}\n\nUSER_QUESTION:\n${question}`,
                    },
                ],
            },
        ],
        generationConfig: {
            temperature: 0.3,
            maxOutputTokens: 450,
        },
    };

    let lastStatus = 502;
    let lastMsg = "Gemini upstream unavailable.";

    for (const model of GEMINI_MODELS) {
        try {
            const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(geminiKey)}`;
            const resp = await postJsonIPv4(url, promptPayload, 14000);
            if (resp.ok) {
                const text = resp.json?.candidates?.[0]?.content?.parts?.map((p) => p.text).filter(Boolean).join("\n").trim();
                if (text) {
                    return sendJson(res, 200, {
                        answer: text,
                        model,
                        source: "Google Gemini AI",
                        timestamp: new Date().toISOString(),
                    });
                }
            }
            lastStatus = resp.status;
            lastMsg = resp.json?.error?.message || `Gemini HTTP ${resp.status}`;
            if (resp.status === 401 || resp.status === 403) break;
        } catch (err) {
            lastMsg = err.message;
        }
    }

    return sendJson(res, lastStatus >= 400 && lastStatus < 600 ? lastStatus : 502, {
        error: lastMsg,
        code: "GEMINI_UPSTREAM_ERROR",
    });
}

/* -------------------------------------------------------------
   5. OPENWEATHER LIVE MAP TILE PROXY (/api/weather-tile)
   ------------------------------------------------------------- */
const ALLOWED_OW_LAYERS = new Set([
    "temp_new",
    "precipitation_new",
    "wind_new",
    "clouds_new",
    "pressure_new",
]);

function getBufferIPv4(urlStr, headers = {}, timeoutMs = 8000) {
    return new Promise((resolve, reject) => {
        const u = new URL(urlStr);
        const req = https.request(
            {
                hostname: u.hostname,
                port: 443,
                path: u.pathname + u.search,
                method: "GET",
                family: 4,
                headers,
            },
            (res) => {
                const chunks = [];
                res.on("data", (c) => chunks.push(c));
                res.on("end", () => {
                    resolve({
                        ok: res.statusCode >= 200 && res.statusCode < 300,
                        status: res.statusCode,
                        contentType: res.headers["content-type"] || "image/png",
                        buffer: Buffer.concat(chunks),
                    });
                });
            }
        );
        req.setTimeout(timeoutMs, () => req.destroy(new Error("Tile request timeout")));
        req.on("error", reject);
        req.end();
    });
}

async function handleWeatherTile(req, res) {
    if (req.method !== "GET") return sendJson(res, 405, { error: "Method not allowed" });
    if (!checkRateLimit(req, "tiles", 600)) {
        return sendJson(res, 429, { error: "Tile rate limit exceeded." });
    }
    const q = getQuery(req);
    const layer = String(q.layer || "");
    const validDigits = (v) => /^\d+$/.test(String(v ?? ""));
    const z = validDigits(q.z) ? Number(q.z) : -1;
    const x = validDigits(q.x) ? Number(q.x) : -1;
    const y = validDigits(q.y) ? Number(q.y) : -1;

    if (!ALLOWED_OW_LAYERS.has(layer) || z < 0 || z > 18 || x < 0 || y < 0) {
        return sendJson(res, 400, { error: "Invalid weather tile coordinates or layer." });
    }

    const owKey = process.env.OPENWEATHER_API_KEY;
    if (!owKey) {
        return sendJson(res, 503, { error: "OPENWEATHER_API_KEY is not configured." });
    }

    try {
        const url = `https://tile.openweathermap.org/map/${layer}/${z}/${x}/${y}.png?appid=${encodeURIComponent(owKey)}`;
        const resp = await getBufferIPv4(url, {}, 9000);
        if (!resp.ok) {
            res.statusCode = resp.status;
            return res.end();
        }
        res.statusCode = 200;
        res.setHeader("Content-Type", resp.contentType);
        res.setHeader("Cache-Control", "public, max-age=600");
        res.setHeader("X-Weather-Tile-Source", "OpenWeather");
        return res.end(resp.buffer);
    } catch {
        res.statusCode = 502;
        return res.end();
    }
}

/* -------------------------------------------------------------
   6. MAPTILER BASEMAP TILE PROXY (/api/map-tile)
   ------------------------------------------------------------- */
async function handleMapTile(req, res) {
    if (req.method !== "GET") return sendJson(res, 405, { error: "Method not allowed" });
    if (!checkRateLimit(req, "maptiles", 600)) {
        return sendJson(res, 429, { error: "Tile rate limit exceeded." });
    }
    const q = getQuery(req);
    const theme = q.theme === "light" ? "light" : "dark";
    const validDigits = (v) => /^\d+$/.test(String(v ?? ""));
    const z = validDigits(q.z) ? Number(q.z) : -1;
    const x = validDigits(q.x) ? Number(q.x) : -1;
    const y = validDigits(q.y) ? Number(q.y) : -1;

    if (z < 0 || z > 19 || x < 0 || y < 0) {
        return sendJson(res, 400, { error: "Invalid map tile coordinates." });
    }

    const mtKey = process.env.MAPTILER_API_KEY;
    const style = theme === "light" ? "streets-v2" : "streets-v2-dark";
    const referer = process.env.MAPTILER_REFERER || req.headers.referer || "https://weather-gpt-web-kw7p.vercel.app/";

    if (mtKey) {
        try {
            const mtUrl = `https://api.maptiler.com/maps/${style}/256/${z}/${x}/${y}.png?key=${encodeURIComponent(mtKey)}`;
            const resp = await getBufferIPv4(mtUrl, { Referer: referer }, 7000);
            if (resp.ok) {
                res.statusCode = 200;
                res.setHeader("Content-Type", resp.contentType);
                res.setHeader("Cache-Control", "public, max-age=3600");
                res.setHeader("X-Map-Provider", "maptiler");
                return res.end(resp.buffer);
            }
        } catch {
            // Fall through to CARTO/OSM fallback
        }
    }

    // Reliable fallback if MapTiler key restricts origin or is unavailable
    const cartoStyle = theme === "light" ? "light_all" : "dark_all";
    const fallbacks = [
        { provider: "carto-fallback", url: `https://a.basemaps.cartocdn.com/${cartoStyle}/${z}/${x}/${y}.png` },
        { provider: "osm-fallback",   url: `https://tile.openstreetmap.org/${z}/${x}/${y}.png` },
    ];

    for (const fb of fallbacks) {
        try {
            const resp = await getBufferIPv4(fb.url, { "User-Agent": "WeatherGPT-India/2.0" }, 8000);
            if (resp.ok) {
                res.statusCode = 200;
                res.setHeader("Content-Type", resp.contentType);
                res.setHeader("Cache-Control", "public, max-age=3600");
                res.setHeader("X-Map-Provider", fb.provider);
                return res.end(resp.buffer);
            }
        } catch {
            // try next fallback
        }
    }

    res.statusCode = 502;
    return res.end();
}

/* -------------------------------------------------------------
   7. RAINVIEWER LIVE RADAR FRAMES (/api/radar)
   ------------------------------------------------------------- */
async function handleRadar(req, res) {
    if (req.method !== "GET") return sendJson(res, 405, { error: "Method not allowed" });
    if (!checkRateLimit(req, "radar", 120)) {
        return sendJson(res, 429, { error: "Too many radar requests." });
    }
    const cacheKey = "radar:rainviewer";
    const cached = getCache(cacheKey);
    if (cached) return sendJson(res, 200, cached.value);

    try {
        const resp = await getBufferIPv4("https://api.rainviewer.com/public/weather-maps.json", { "User-Agent": "WeatherGPT-India/2.0" }, 8000);
        if (!resp.ok) throw new Error(`RainViewer HTTP ${resp.status}`);
        const json = JSON.parse(resp.buffer.toString("utf8"));
        const host = json.host || "https://tilecache.rainviewer.com";
        const past = Array.isArray(json.radar?.past) ? json.radar.past : [];
        const nowcast = Array.isArray(json.radar?.nowcast) ? json.radar.nowcast : [];
        const frames = [...past, ...nowcast];
        const payload = {
            host,
            frames,
            generated: json.generated || Math.floor(Date.now() / 1000),
            source: "RainViewer Live Radar",
        };
        setCache(cacheKey, payload, 2 * 60 * 1000);
        return sendJson(res, 200, payload);
    } catch (err) {
        return sendJson(res, 502, { error: "Unable to load live radar frames.", details: err.message });
    }
}

module.exports = {
    handleHealth,
    handleGeocode,
    handleWeather,
    handleAQI,
    handleAI,
    handleRadar,
    handleWeatherTile,
    handleMapTile,
};
