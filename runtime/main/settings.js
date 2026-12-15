"use strict";
// RiftCord settings, stored next to the runtime files.

const fs = require("fs");
const path = require("path");

const DATA = process.env.RIFTCORD_DATA || path.join(__dirname, "..", "..");
const FILE = path.join(DATA, "settings", "settings.json");
const LOG_FILE = path.join(DATA, "logs", "riftcord.log");

const DEFAULTS = {
    version: 1,
    safeMode: false,
    plugins: {
        quickCss: { enabled: true },
        themes: { enabled: true },
        enableDevtools: { enabled: false },
        disableBackgroundOptimization: { enabled: true },
        winCtrlQ: { enabled: true }
    }
};

function log(...args) {
    const line = `[${new Date().toISOString()}] ${args
        .map(value => (typeof value === "string" ? value : safeStringify(value)))
        .join(" ")}\n`;
    try {
        fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true });
        fs.appendFileSync(LOG_FILE, line);
    } catch {
        // Logging must never take Discord down.
    }
}

function safeStringify(value) {
    try {
        return JSON.stringify(value);
    } catch {
        return String(value);
    }
}

function normalize(raw) {
    const plugins = { ...DEFAULTS.plugins };
    if (raw && typeof raw.plugins === "object" && raw.plugins !== null) {
        for (const [name, value] of Object.entries(raw.plugins)) {
            plugins[name] = { ...(plugins[name] || {}), ...(value || {}) };
        }
    }
    return {
        version: 1,
        safeMode: !!(raw && raw.safeMode),
        importedFrom: raw && typeof raw.importedFrom === "string" ? raw.importedFrom : undefined,
        settingsPosition: raw && raw.settingsPosition === "bottom" ? "bottom" : "top",
        plugins
    };
}

function load() {
    try {
        return normalize(JSON.parse(fs.readFileSync(FILE, "utf8")));
    } catch (error) {
        if (error && error.code !== "ENOENT") log("settings read failed:", String(error));
        return normalize(null);
    }
}

const store = load();

function save() {
    try {
        fs.mkdirSync(path.dirname(FILE), { recursive: true });
        fs.writeFileSync(FILE, JSON.stringify(store, null, 2) + "\n");
        return true;
    } catch (error) {
        log("settings write failed:", String(error));
        return false;
    }
}

function isEnabled(name) {
    const plugin = store.plugins[name];
    return !!(plugin && plugin.enabled);
}

function setEnabled(name, enabled) {
    store.plugins[name] = { ...(store.plugins[name] || {}), enabled: !!enabled };
    return save();
}

/** Set a RiftCord setting, such as where the settings entry sits. */
function setSetting(key, value) {
    if (key === "settingsPosition") {
        store.settingsPosition = value === "bottom" ? "bottom" : "top";
        return save();
    }
    return false;
}

/** Set one plugin option, such as deleteStyle or ignoreUsers. */
function setOption(name, key, value) {
    if (typeof key !== "string" || !key || key === "enabled") return false;
    store.plugins[name] = { ...(store.plugins[name] || {}), [key]: value };
    return save();
}

function pluginSettings(name) {
    const plugin = store.plugins[name];
    if (!plugin) return {};
    const { enabled, ...rest } = plugin;
    return rest;
}

module.exports = {
    DATA,
    DEFAULTS,
    FILE,
    LOG_FILE,
    isEnabled,
    log,
    pluginSettings,
    save,
    setEnabled,
    setOption,
    setSetting,
    store
};
