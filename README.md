# WeatherGPT — India's Intelligent Weather Companion

> **Understand the Weather. Predict Your Day. Stay Ahead.**

WeatherGPT is an India-first weather intelligence platform combining **OpenWeather**, **Open-Meteo**, **OpenWeather Air Pollution**, **MapTiler + Leaflet interactive weather maps**, and **Google Gemini AI** — powered by a secure serverless backend proxy so no API keys are ever exposed in browser JavaScript.

🌐 **Live Site:** [weather-gpt-web-kw7p.vercel.app](https://weather-gpt-web-kw7p.vercel.app/)  
📦 **GitHub:** [github.com/Amittutorial/WeatherGPT-Web](https://github.com/Amittutorial/WeatherGPT-Web)

---

## ✨ Features

| Feature | Provider / Details |
|---|---|
| 🌡️ Live Current Weather | OpenWeather Station Data + Open-Meteo (via `/api/weather`) |
| 📅 10-Day & 24-Hour Forecasts | Open-Meteo (plus OpenWeather 5-day fallback) |
| ☁️ Dynamic Sky & Cloud Atmosphere | Live condition & cloud-cover hero sky scenes (Day/Night, Clear, Cloudy, Rain, Storm, Fog) |
| 💨 Real-Time AQI | OpenWeather Air Pollution API + Open-Meteo fallback (PM2.5, PM10, NO₂, O₃, SO₂, CO) |
| 🗺️ Interactive Radar & Weather Maps | MapTiler basemap (with CARTO/OSM fallback) + OpenWeather live weather layers (`temp_new`, `precipitation_new`, `wind_new`, `clouds_new`, `pressure_new`) |
| 🇮🇳 India National Dashboard | Live parallel weather for 12 major Indian cities |
| 🤖 AI Weather Assistant | Google Gemini (`gemini-3.8-flash` / fallback) grounded in live weather & AQI (English + Hindi) |
| 📊 Weather Decision Engine | Activity readiness scores for Travel, Exercise, Photography, Farming, Driving, Outdoor Work |
| 🌾 Farming & Profession Advisors | Crop/field guidance and 8 profession-specific advisories |
| 🔔 Smart Weather Alerts | Heatwave, cold wave, heavy rain, thunderstorm, fog, and hazardous AQI advisories |
| 🌓 Dark / Light Theme + °C / °F | High-contrast accessible themes & live unit conversion |

---

## 🚀 Quick Start (Local Development)

Requires **Node.js >= 18** (no `npm install` needed — zero external Node dependencies).

```bash
# 1. Clone the repository
git clone https://github.com/Amittutorial/WeatherGPT-Web.git
cd WeatherGPT-Web

# 2. Configure your environment variables
cp .env.example .env
# Edit .env and add your OPENWEATHER_API_KEY, GEMINI_API_KEY, and MAPTILER_API_KEY

# 3. Start the local server (serves frontend + /api/* proxy endpoints)
node server.js
```

Then open [http://localhost:3000](http://localhost:3000).

---

## 🔐 Environment Variables

Copy `.env.example` to `.env` locally (never commit `.env` to Git):

```env
OPENWEATHER_API_KEY=your_openweather_api_key
GEMINI_API_KEY=your_gemini_api_key
MAPTILER_API_KEY=your_maptiler_api_key
MAPTILER_REFERER=https://weather-gpt-web-kw7p.vercel.app/
```

### Setting Keys in Vercel (Required for Production)
In your Vercel Dashboard -> **Project Settings** -> **Environment Variables**, add:
- `OPENWEATHER_API_KEY`
- `GEMINI_API_KEY`
- `MAPTILER_API_KEY`
- `MAPTILER_REFERER` (optional — set to your deployed URL if your MapTiler key uses HTTP Referer restrictions)

> **Security Note:** All three keys are read strictly on the server inside `lib/api-handlers.js` and `api/*.js`. Zero API keys are sent to or stored in frontend JavaScript.

---

## 🔌 Backend API Endpoints

| Endpoint | Method | Purpose |
|---|---|---|
| `/api/health` | `GET` | Reports active provider configuration (booleans only, no secrets) |
| `/api/geocode?q=..` | `GET` | India-prioritized geocoding (OpenWeather Geo/ZIP, Open-Meteo, Nominatim) |
| `/api/weather?lat=..&lon=..` or `?q=..` | `GET` | Merged OpenWeather + Open-Meteo live weather & 10-day forecast (5-min cache) |
| `/api/aqi?lat=..&lon=..` | `GET` | OpenWeather Air Pollution AQI with Open-Meteo fallback (10-min cache) |
| `/api/ai` | `POST` | Grounded Google Gemini weather assistant (`{ question, weather, location, aqi, unit }`) |
| `/api/radar` | `GET` | Live global radar timestamps and tile paths via RainViewer (2-min cache) |
| `/api/weather-tile?layer=..&z=..&x=..&y=..` | `GET` | Proxies OpenWeather raster map layers (`temp_new`, `precipitation_new`, `wind_new`, `clouds_new`, `pressure_new`) |
| `/api/map-tile?theme=dark|light&z=..&x=..&y=..` | `GET` | Proxies MapTiler basemap tiles with automatic CARTO/OSM fallback |

---

## 📂 Project Structure

```text
WeatherGPT-Web/
├── api/
│   ├── ai.js            # Vercel serverless function -> Gemini AI
│   ├── aqi.js           # Vercel serverless function -> AQI
│   ├── geocode.js       # Vercel serverless function -> India-first geocoding & PINs
│   ├── health.js        # Vercel serverless function -> Health check
│   ├── map-tile.js      # Vercel serverless function -> MapTiler tile proxy
│   ├── radar.js         # Vercel serverless function -> RainViewer Live Radar
│   ├── weather-tile.js  # Vercel serverless function -> OpenWeather tile proxy
│   └── weather.js       # Vercel serverless function -> Weather & geocoding
├── lib/
│   └── api-handlers.js  # Shared validation, caching, rate limiting & provider logic
├── server.js            # Local Node HTTP server (static + /api/*)
├── index.html           # Semantic, accessible, SEO-optimized HTML
├── style.css            # Design system, dark/light themes, sky-cloud scenes
├── script.js            # Frontend controller & resilient API integration
├── package.json         # Node runtime configuration
├── vercel.json          # Security headers & cache rules
├── .env.example         # Environment variable template (no secrets)
├── .gitignore           # Excludes .env, node_modules, .vercel
├── robots.txt           # SEO robots configuration
├── sitemap.xml          # SEO sitemap
└── README.md            # Documentation
```

---

## 📜 Attribution & Disclaimers

- **Weather & Air Quality Data:** [OpenWeather](https://openweathermap.org/) & [Open-Meteo](https://open-meteo.com/) (CC BY 4.0)
- **Maps:** [MapTiler](https://www.maptiler.com/), [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, & [CARTO](https://carto.com/)
- **Official Indian Warnings:** WeatherGPT forecasts and AI insights are NOT official IMD predictions. For official warnings visit [mausam.imd.gov.in](https://mausam.imd.gov.in/) and for official CPCB AQI visit [app.cpcbccr.com](https://app.cpcbccr.com/).

---

## 👨‍💻 Creator

**Amit Verma** — Full-Stack Web Developer  
- 📧 [amitpatel42203@gmail.com](mailto:amitpatel42203@gmail.com)
- 🐱 [github.com/Amittutorial](https://github.com/Amittutorial)
- 💼 [linkedin.com/in/amit-verma-b529992ab](https://www.linkedin.com/in/amit-verma-b529992ab/)
