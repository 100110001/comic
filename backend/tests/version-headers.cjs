const { version, minimumSupportedVersion } = require("../package.json");

module.exports = {
  "X-Comic-Version": version,
  "X-Comic-Minimum-Version": minimumSupportedVersion,
};
