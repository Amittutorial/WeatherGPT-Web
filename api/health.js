const { handleHealth } = require("../lib/api-handlers");
module.exports = (req, res) => handleHealth(req, res);
