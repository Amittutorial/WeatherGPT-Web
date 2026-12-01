const { handleAQI } = require("../lib/api-handlers");
module.exports = (req, res) => handleAQI(req, res);
