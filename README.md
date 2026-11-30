# WeatherGPT — India's Intelligent Weather Companion

> **Understand the Weather. Predict Your Day. Stay Ahead.**

WeatherGPT is a production-ready, India-first weather intelligence platform that combines **real-time weather data**, **10-day forecasts**, **live air quality**, **interactive maps**, and an **AI-powered weather assistant** — all in a premium responsive interface.

🌐 **Live Site:** [weather-gpt-web-kw7p.vercel.app](https://weather-gpt-web-kw7p.vercel.app/)  
📦 **GitHub:** [github.com/Amittutorial/WeatherGPT-Web](https://github.com/Amittutorial/WeatherGPT-Web)

---

## ✨ Features

| Feature | Status |
|---|---|
| 🌡️ Live Current Weather | ✅ Open-Meteo (free, no key) |
| 📅 10-Day Forecast | ✅ Open-Meteo |
| ⏱️ 24-Hour Hourly Forecast | ✅ Open-Meteo |
| 💨 Real-Time AQI (PM2.5, PM10, NO₂, O₃, SO₂, CO) | ✅ Open-Meteo Air Quality API |
| 🗺️ Interactive Weather Maps (Leaflet) | ✅ OpenStreetMap tiles |
| 🇮🇳 India National Dashboard (12 major cities) | ✅ Parallel live data |
| 🤖 AI Weather Assistant (Hindi + English) | ✅ Local intelligence on live data |
| 📊 Weather Decision Engine (6 activity scores) | ✅ |
| 🌾 Farming Intelligence | ✅ |
| 💼 Profession-Based Advisor (8 professions) | ✅ |
| 🔔 Smart Weather Alerts (heatwave, rain, AQI, fog) | ✅ |
| 🌓 Dark / Light Theme | ✅ |
| °C / °F Unit Toggle | ✅ |
| 📍 Current Location (Geolocation API) | ✅ |
| 🕐 IST Live Clock | ✅ |
| 📱 Mobile-First Responsive Design | ✅ |
| ♿ Accessible (ARIA, keyboard nav) | ✅ |
| 🔍 SEO Optimized | ✅ |

---

## 🚀 Quick Start

This is a **pure static frontend** — no server required for basic use.

```bash
# Clone the repository
git clone https://github.com/Amittutorial/WeatherGPT-Web.git
cd WeatherGPT-Web

# Open directly in browser
open index.html
# OR serve with any static server:
npx serve .
# OR
python -m http.server 3000
```

Then visit `http://localhost:3000`

---

## 🌐 Free APIs Used (No Key Required)

| API | Purpose | Docs |
|---|---|---|
| **Open-Meteo Weather** | Current weather, hourly & 10-day forecast | [open-meteo.com](https://open-meteo.com/) |
| **Open-Meteo Geocoding** | City/location search | [open-meteo.com/en/docs/geocoding-api](https://open-meteo.com/en/docs/geocoding-api) |
| **Open-Meteo Air Quality** | PM2.5, PM10, NO₂, SO₂, O₃, CO | [open-meteo.com/en/docs/air-quality-api](https://open-meteo.com/en/docs/air-quality-api) |
| **Nominatim (OSM)** | Geocoding fallback + reverse geocoding | [nominatim.openstreetmap.org](https://nominatim.openstreetmap.org/) |
| **Leaflet + OpenStreetMap** | Interactive weather map | [leafletjs.com](https://leafletjs.com/) |

> ✅ **No API key needed.** All APIs are free and open.  
> ⚠️ See rate limits below before heavy usage.

---

## 📋 API Rate Limits

| API | Free Limit | Commercial |
|---|---|---|
| Open-Meteo Weather | 10,000 requests/day | Free for non-commercial |
| Open-Meteo Air Quality | 10,000 requests/day | Free for non-commercial |
| Nominatim | 1 request/second | Must attribute OSM |
| OpenStreetMap Tiles | Fair use | Must attribute |

**Attribution required by all providers.** Attribution links are included in the footer and map.

---

## 🔮 Optional: AI Backend (Gemini API)

The current AI assistant uses **local intelligence** based on live weather data — no external LLM API key is needed. If you want to upgrade to full Gemini LLM responses:

1. Create a backend proxy (Node.js/Python/Vercel serverless)
2. Add `GEMINI_API_KEY` as an environment variable
3. Never expose the key in frontend JS

```bash
# .env.example (for backend proxy only)
GEMINI_API_KEY=your_gemini_key_here
```

Get a Gemini API key: [aistudio.google.com](https://aistudio.google.com/)

---

## 🚢 Deploy to Vercel

```bash
# Install Vercel CLI
npm i -g vercel

# Deploy
vercel --prod
```

Or connect your GitHub repository to [vercel.com](https://vercel.com) and it deploys automatically.

The project is **100% static** — no build step needed. Just deploy the three files.

---

## 📂 Project Structure

```
WeatherGPT-Web/
├── index.html      # Complete HTML — semantic, accessible, SEO-optimized
├── style.css       # Premium design system — dark/light themes, responsive
├── script.js       # Full application logic — APIs, UI, AI assistant
├── sitemap.xml     # SEO sitemap
├── robots.txt      # SEO robots configuration
├── .gitignore      # Git ignore rules
└── README.md       # This file
```

---

## 🎨 Design System

```css
--accent:    #39D5FF   /* Electric Cyan */
--accent-2:  #3B82F6   /* Sky Blue */
--bg:        #07111F   /* Deep Navy */
--success:   #42d99b   /* Green */
--warning:   #ffc857   /* Amber */
--danger:    #ff6b7a   /* Red */
```

Fonts: **Space Grotesk** (headings) · **Inter** (body)

---

## 🇮🇳 India-First Features

- Defaults to **Lucknow** on first load
- **12 major Indian cities** in the India Dashboard
- **IST clock** (Asia/Kolkata)
- **Indian AQI categories** (Good → Severe)
- **Monsoon, heatwave, cold wave, fog, thunderstorm** alert logic
- Hindi keyword support in AI assistant
- IMD attribution and links for official warnings
- Support for all Indian states, districts, and villages via Nominatim + Open-Meteo

---

## 🧪 Testing Checklist

- [x] Location search (Indian cities, villages, PIN codes)
- [x] Current location detection (Geolocation API)
- [x] Current weather loads from Open-Meteo
- [x] Hourly forecast (24 hours)
- [x] 10-day forecast
- [x] AQI from Open-Meteo Air Quality API
- [x] Weather map initializes with Leaflet
- [x] AI chatbot responds to weather questions
- [x] Theme toggle (dark/light)
- [x] °C / °F unit conversion
- [x] Mobile responsiveness (320px–1440px)
- [x] API failure error handling
- [x] Invalid location error handling
- [x] IST live clock
- [x] India Dashboard loads 12 cities

---

## 🔐 Security Notes

- **No API keys in frontend** — all APIs used are public and keyless
- If adding Gemini/OpenWeather keys in future, **always use a backend proxy**
- Input is sanitized via `escapeHTML()` before DOM insertion
- No `eval()`, no `innerHTML` with unsanitized user input (all user strings are escaped)
- CSP headers recommended for production deployment

---

## 📜 Licenses & Attribution

- **Weather data:** Open-Meteo ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/))
- **Map tiles:** OpenStreetMap ([ODbL](https://opendatacommons.org/licenses/odbl/))
- **Icons:** Font Awesome Free ([CC BY 4.0](https://fontawesome.com/license/free))
- **Fonts:** Google Fonts (SIL Open Font License)

---

## 👨‍💻 Creator

**Amit Verma** — Full-Stack Web Developer

- 📧 [amitpatel42203@gmail.com](mailto:amitpatel42203@gmail.com)
- 🐱 [github.com/Amittutorial](https://github.com/Amittutorial)
- 💼 [linkedin.com/in/amit-verma-b529992ab](https://www.linkedin.com/in/amit-verma-b529992ab/)

---

*WeatherGPT — Not just weather. Weather Intelligence.*
