/* =============================================================
   WEATHERGPT — LOCAL PRODUCTION-STYLE NODE SERVER
   Serves static files AND secure /api/* proxy endpoints
   Run: node server.js (or npm start)
   ============================================================= */

"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");
const {
    handleHealth,
    handleGeocode,
    handleWeather,
    handleAQI,
    handleAI,
    handleRadar,
    handleWeatherTile,
    handleMapTile,
} = require("./lib/api-handlers");

const ROOT_DIR = __dirname;
const PORT = Number(process.env.PORT) || 3000;

const MIME_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".xml": "application/xml; charset=utf-8",
    ".txt": "text/plain; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon",
};

const API_ROUTES = {
    "/api/health": handleHealth,
    "/api/geocode": handleGeocode,
    "/api/weather": handleWeather,
    "/api/aqi": handleAQI,
    "/api/ai": handleAI,
    "/api/radar": handleRadar,
    "/api/weather-tile": handleWeatherTile,
    "/api/map-tile": handleMapTile,
};

function serveStatic(req, res, pathname) {
    const safePath = pathname === "/" ? "/index.html" : pathname;
    const normalized = path.normalize(safePath).replace(/^(\.\.[/\\])+/, "");
    const fullPath = path.join(ROOT_DIR, normalized);

    // Block dotfiles (.env, .git, etc.) and backend files (server.js, lib/, api/)
    const rel = path.relative(ROOT_DIR, fullPath);
    if (
        !fullPath.startsWith(ROOT_DIR) ||
        rel.startsWith(".") ||
        rel.startsWith("lib") ||
        rel.startsWith("api") ||
        rel === "server.js" ||
        rel === "package.json" ||
        rel === "vercel.json"
    ) {
        res.statusCode = 403;
        return res.end("Forbidden");
    }

    fs.stat(fullPath, (err, stats) => {
        if (err || !stats.isFile()) {
            res.statusCode = 404;
            return res.end("Not Found");
        }
        const ext = path.extname(fullPath).toLowerCase();
        res.statusCode = 200;
        res.setHeader("Content-Type", MIME_TYPES[ext] || "application/octet-stream");
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("X-Frame-Options", "SAMEORIGIN");
        fs.createReadStream(fullPath).pipe(res);
    });
}

const server = http.createServer(async (req, res) => {
    try {
        const urlObj = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
        const pathname = urlObj.pathname;

        const apiHandler = API_ROUTES[pathname];
        if (apiHandler) {
            return await apiHandler(req, res);
        }
        return serveStatic(req, res, pathname);
    } catch (err) {
        console.error("[WeatherGPT Server Error]", err);
        res.statusCode = 500;
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ error: "Internal server error" }));
    }
});

server.listen(PORT, () => {
    console.log(`[WeatherGPT] Server running at http://localhost:${PORT}`);
    console.log(
        `[WeatherGPT] Keys loaded -> OpenWeather:${Boolean(process.env.OPENWEATHER_API_KEY)} | Gemini:${Boolean(process.env.GEMINI_API_KEY)} | MapTiler:${Boolean(process.env.MAPTILER_API_KEY)}`
    );
});
