"use strict";
// Runs in every Discord window before the page loads.
// It loads Discord's own preload first, then the renderer bundle.

const fs = require("fs");
const path = require("path");
const { ipcRenderer } = require("electron");

const DATA = process.env.RIFTCORD_DATA;

if (process.env.DISCORD_PRELOAD) {
    try {
        require(process.env.DISCORD_PRELOAD);
    } catch (error) {
        console.error("[RiftCord] Discord preload failed:", error);
    }
}

if (!DATA) return;

function readSettings() {
    try {
        return JSON.parse(fs.readFileSync(path.join(DATA, "settings", "settings.json"), "utf8"));
    } catch {
        return { plugins: {} };
    }
}

const settingsState = readSettings();

function isEnabled(name) {
    const plugin = settingsState.plugins && settingsState.plugins[name];
    return !!(plugin && plugin.enabled);
}

const bridge = {
    version: process.env.RIFTCORD_VERSION || "0.1.0",
    dataDir: DATA,
    safeMode: !!settingsState.safeMode,
    isEnabled,
    openSettings: () => ipcRenderer.invoke("riftcord:open-settings"),
    showDataFolder: () => ipcRenderer.invoke("riftcord:open-data-folder"),
    reload: target => ipcRenderer.invoke("riftcord:reload", target),
    setEnabled: (name, enabled) => ipcRenderer.invoke("riftcord:set-plugin", name, enabled),
    setOption: (name, key, value) => ipcRenderer.invoke("riftcord:set-option", name, key, value),
    setSetting: (key, value) => ipcRenderer.invoke("riftcord:set-setting", key, value),
    panelState: () => ipcRenderer.invoke("riftcord:panel-state"),
    describePlugins: list => ipcRenderer.invoke("riftcord:describe-plugins", list),
    onSettingsChanged: callback => {
        ipcRenderer.on("riftcord:settings-changed", (event, store) => callback(store));
    },
    log: (...args) => ipcRenderer.invoke("riftcord:log", ...args)
};

window.RiftCordNative = bridge;

if (!bridge.safeMode) {
    try {
        require(path.join(DATA, "runtime", "renderer", "index.js"));
    } catch (error) {
        console.error("[RiftCord] renderer failed:", error);
        bridge.log("renderer failed:", String(error));
    }
} else {
    console.log("[RiftCord] safe mode: renderer not loaded");
}
