"use strict";
// Finds every plugin and returns the list.
//
// Three places are searched, in this order:
//   1. this folder             built-in features (quickCss, themes)
//   2. <data>/runtime/plugins  plugins shipped with this RiftCord build
//   3. <data>/plugins          plugins the user adds by hand
//
// A plugin is an object:
//   name         settings id, matches settings.json       e.g. "messageLogger"
//   displayName  folder style name, shown in the window    e.g. "MessageLogger"
//   description  one line for the settings window
//   authors      list of names
//   start(ctx)   turn on; return a cleanup function (optional)
//
// ctx gives a plugin: dataDir, fs, path, webpack, log, css(id, text),
// removeCss(id), getOptions(), patch(), waitFor(), react().

const fs = require("fs");
const path = require("path");

const BUILTIN = ["./quickCss.js", "./themes.js"];

function folders(root) {
    const out = [];
    let entries;
    try {
        entries = fs.readdirSync(root, { withFileTypes: true });
    } catch {
        return out;
    }

    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const file = path.join(root, entry.name, "index.js");
        if (!fs.existsSync(file)) continue;
        out.push(file);
    }
    return out;
}

/** Read an optional plugin.json next to index.js. A third-party plugin can
 *  keep its name, version and author there instead of in the code. */
function readManifest(folder) {
    const file = path.join(folder, "plugin.json");
    if (!fs.existsSync(file)) return null;
    try {
        const manifest = JSON.parse(fs.readFileSync(file, "utf8"));
        return manifest && typeof manifest === "object" ? manifest : null;
    } catch (error) {
        console.error("[RiftCord] bad plugin.json in", folder, String(error));
        return null;
    }
}

function loadOne(file) {
    const folder = path.dirname(file);
    try {
        const plugin = require(file);
        if (!plugin || typeof plugin !== "object") {
            console.error("[RiftCord] plugin exports nothing:", file);
            return null;
        }

        // A manifest fills in what the module leaves empty.
        const manifest = readManifest(folder);
        if (manifest) {
            if (!plugin.name && typeof manifest.id === "string") plugin.name = manifest.id;
            if (!plugin.displayName && typeof manifest.displayName === "string") {
                plugin.displayName = manifest.displayName;
            }
            if (!plugin.description && typeof manifest.description === "string") {
                plugin.description = manifest.description;
            }
            if (!plugin.authors && Array.isArray(manifest.authors)) plugin.authors = manifest.authors;
            if (manifest.version) plugin.version = manifest.version;
        }

        if (typeof plugin.name !== "string" || !plugin.name) {
            console.error("[RiftCord] plugin has no name:", file);
            return null;
        }
        // The settings key is the id. The folder name is the display name.
        if (!plugin.displayName) {
            plugin.displayName = path.basename(folder);
        }
        return plugin;
    } catch (error) {
        console.error("[RiftCord] cannot load plugin", file, String(error));
        return null;
    }
}

/**
 * @param {string} dataDir RiftCord data folder
 * @returns {Array<object>} plugins, one per name
 */
module.exports = function loadPlugins(dataDir) {
    const files = [];
    for (const name of BUILTIN) files.push(require.resolve(name));
    files.push(...folders(path.join(dataDir, "runtime", "plugins")));
    files.push(...folders(path.join(dataDir, "plugins")));

    const seen = new Set();
    const plugins = [];
    for (const file of files) {
        const plugin = loadOne(file);
        if (!plugin) continue;
        if (seen.has(plugin.name)) {
            console.error("[RiftCord] duplicate plugin id, keeping the first:", plugin.name, file);
            continue;
        }
        seen.add(plugin.name);
        plugin.__file = file;
        plugins.push(plugin);
    }
    return plugins;
};
