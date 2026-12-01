const { handleWeather } = require("../lib/api-handlers");
module.exports = (req, res) => handleWeather(req, res);
