"use strict";
// Built-in renderer plugins. The settings window lists these, and each one can
// be switched off without a restart of Discord.
//
// A plugin is an object:
//   name        unique id, matches settings.json
//   description one line for the settings window
//   start(ctx)  turn on, return a cleanup function
//   ctx         dataDir, fs, path, webpack, css(id, text), removeCss(id), log

module.exports = [require("./quickCss.js"), require("./themes.js")];
