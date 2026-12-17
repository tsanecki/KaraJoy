const config = require("./package.json").build;
module.exports = {
  ...config,
  directories: { output: "dist/appimage-release" },
  linux: {
    ...config.linux,
    target: ["AppImage"],
    artifactName: "KaraJoy-${version}-x86_64.AppImage",
  },
  extraResources: [
    { from: "dist/karajoy-update.pem", to: "karajoy-update.pem" },
  ],
  publish: require("./release-config.cjs").publish,
};
