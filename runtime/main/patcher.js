"use strict";
// RiftCord entry point in Electron's main process.
//
// Discord starts resources/app/index.js, which is this file. It hooks the
// window options, swaps the preload script, then starts the real Discord
// code from _app.asar as if nothing had happened.

const path = require("path");
const fs = require("fs");

const DATA = process.env.RIFTCORD_DATA || process.env.APPDATA && path.join(process.env.APPDATA, "RiftCord");

function bail(message) {
    console.error("[RiftCord]", message);
    console.error("[RiftCord] Starting Discord without RiftCord.");
}

if (!DATA) {
    bail("RIFTCORD_DATA is not set. Reinstall with `RiftCordInstaller install`.");
    return;
}

const settings = require(path.join(DATA, "runtime", "main", "settings.js"));
const electron = require("electron");
const { app, BrowserWindow, ipcMain, shell } = electron;

settings.log("start", "electron", process.versions.electron, "version", process.env.RIFTCORD_VERSION || "unknown");

/** Find Discord's real archive and its entry file. */
function locateDiscord() {
    const injector = require.main && require.main.filename;
    if (!injector) return null;
    const resources = path.dirname(path.dirname(injector));
    for (const name of ["_app.asar", "app.asar"]) {
        const asar = path.join(resources, name);
        if (!fs.existsSync(asar)) continue;
        try {
            const pkg = require(path.join(asar, "package.json"));
            if (pkg && typeof pkg.main === "string") {
                return { asar, entry: path.join(asar, pkg.main) };
            }
        } catch (error) {
            settings.log("cannot read", asar, String(error));
        }
    }
    return null;
}

// --- Safe mode -------------------------------------------------------------
// safeMode loads Discord unchanged. It is the escape hatch when an update or
// a plugin breaks the app.

const safeMode = settings.store.safeMode;

// --- Plugins for the main process -----------------------------------------

const features = require(path.join(DATA, "runtime", "main", "features.js"));
const ctx = {
    app,
    dataDir: DATA,
    fs,
    log: settings.log,
    path,
    settings
};

function applyMainFeatures() {
    if (safeMode) return;
    for (const [name, apply] of Object.entries(features)) {
        if (name === "windowOptions") continue;
        if (!settings.isEnabled(name)) continue;
        try {
            apply(ctx);
            settings.log("feature on:", name);
        } catch (error) {
            settings.log("feature failed:", name, String(error));
        }
    }
}

// --- Window hook -----------------------------------------------------------

const preloadPath = path.join(DATA, "runtime", "preload", "preload.js");

const RiftBrowserWindow = class RiftBrowserWindow extends electron.BrowserWindow {
    constructor(options = {}) {
        const webPreferences = options.webPreferences || {};
        if (!safeMode && webPreferences.preload) {
            const original = webPreferences.preload;
            process.env.DISCORD_PRELOAD = original;
            webPreferences.preload = preloadPath;
            webPreferences.sandbox = false;
            try {
                features.windowOptions(ctx, options);
            } catch (error) {
                settings.log("window options failed:", String(error));
            }
        }
        super(options);
    }
};

// esbuild and Electron look windows up by class name.
Object.defineProperty(RiftBrowserWindow, "name", { value: "BrowserWindow", configurable: true });
Object.assign(RiftBrowserWindow, electron.BrowserWindow);

// --- Settings window -------------------------------------------------------

let panelWindow = null;

function openSettingsWindow() {
    if (panelWindow && !panelWindow.isDestroyed()) {
        panelWindow.show();
        panelWindow.focus();
        return;
    }
    panelWindow = new BrowserWindow({
        width: 760,
        height: 680,
        minWidth: 520,
        minHeight: 420,
        title: "RiftCord",
        backgroundColor: "#1b1c20",
        autoHideMenuBar: true,
        webPreferences: {
            preload: path.join(DATA, "runtime", "ui", "panel-preload.js"),
            contextIsolation: true,
            sandbox: false,
            nodeIntegration: false
        }
    });
    panelWindow.setMenuBarVisibility(false);
    panelWindow.loadFile(path.join(DATA, "runtime", "ui", "panel.html"));
    panelWindow.on("closed", () => {
        panelWindow = null;
    });
}

let pluginIndex = [];

/** The option catalogue the settings window draws controls from. */
function readOptions() {
    try {
        const text = fs.readFileSync(path.join(DATA, "runtime", "options.json"), "utf8");
        const parsed = JSON.parse(text);
        return (parsed && parsed.plugins) || {};
    } catch {
        return {};
    }
}

ipcMain.handle("riftcord:panel-state", () => ({
    dataDir: DATA,
    version: process.env.RIFTCORD_VERSION || "0.1.0",
    safeMode,
    plugins: pluginIndex,
    options: readOptions(),
    store: settings.store
}));

ipcMain.handle("riftcord:describe-plugins", (event, list) => {
    pluginIndex = Array.isArray(list) ? list : [];
    return true;
});

ipcMain.handle("riftcord:set-plugin", (event, name, enabled) => {
    const ok = settings.setEnabled(name, enabled);
    for (const win of BrowserWindow.getAllWindows()) {
        if (win.isDestroyed() || win === panelWindow) continue;
        win.webContents.send("riftcord:settings-changed", settings.store);
    }
    return ok;
});

ipcMain.handle("riftcord:set-option", (event, name, key, value) => {
    const ok = settings.setOption(name, key, value);
    for (const win of BrowserWindow.getAllWindows()) {
        if (win.isDestroyed() || win === panelWindow) continue;
        win.webContents.send("riftcord:settings-changed", settings.store);
    }
    return ok;
});

ipcMain.handle("riftcord:set-setting", (event, key, value) => {
    const ok = settings.setSetting(key, value);
    for (const win of BrowserWindow.getAllWindows()) {
        if (win.isDestroyed() || win === panelWindow) continue;
        win.webContents.send("riftcord:settings-changed", settings.store);
    }
    return ok;
});

ipcMain.handle("riftcord:open-data-folder", () => shell.openPath(DATA));
ipcMain.handle("riftcord:reload", (event, target) => {
    if (target === "discord") {
        for (const win of BrowserWindow.getAllWindows()) {
            if (win !== panelWindow && !win.isDestroyed()) win.webContents.reload();
        }
    } else {
        if (panelWindow && !panelWindow.isDestroyed()) panelWindow.reload();
    }
});

ipcMain.handle("riftcord:open-settings", () => {
    openSettingsWindow();
    return true;
});

ipcMain.handle("riftcord:log", (event, ...args) => {
    settings.log(...args);
    return true;
});

// --- Start Discord ---------------------------------------------------------

const discord = locateDiscord();
if (!discord) {
    bail("Could not find Discord's app.asar. Repair Discord, then run `RiftCordInstaller install`.");
    return;
}

require.main.filename = discord.entry;
app.setAppPath(discord.asar);

if (safeMode) {
    settings.log("safe mode: Discord starts without plugins");
} else {
    applyMainFeatures();

    const electronPath = require.resolve("electron");
    delete require.cache[electronPath].exports;
    require.cache[electronPath].exports = {
        ...electron,
        BrowserWindow: RiftBrowserWindow
    };

    process.env.DATA_DIR = DATA;
}

settings.log("loading Discord");
require(discord.entry);
