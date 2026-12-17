const config = require("./package.json").build;
module.exports = {
  ...config,
  directories: { output: "dist/windows-release" },
  win: {
    ...config.win,
    target: ["nsis"],
    extraResources: [
      ...config.win.extraResources,
      { from: "dist/karajoy-update.pem", to: "karajoy-update.pem" },
    ],
  },
  nsis: { ...config.nsis, differentialPackage: "store-asar" },
  publish: {
    provider: "generic",
    url: require("./release-settings.cjs")().baseUrl + "/",
    useMultipleRangeRequest: false,
  },
};
