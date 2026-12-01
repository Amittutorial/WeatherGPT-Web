const { handleGeocode } = require("../lib/api-handlers");
module.exports = (req, res) => handleGeocode(req, res);
