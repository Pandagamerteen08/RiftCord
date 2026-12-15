"use strict";
// The settings window runs with context isolation on: this small bridge is
// the only door to the main process. It needs nothing but Electron's own
// ipcRenderer, so it works even when the window is sandboxed.

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("RiftCordPanel", {
    state: () => ipcRenderer.invoke("riftcord:panel-state"),
    setPlugin: (name, enabled) => ipcRenderer.invoke("riftcord:set-plugin", name, enabled),
    setOption: (name, key, value) => ipcRenderer.invoke("riftcord:set-option", name, key, value),
    openDataFolder: () => ipcRenderer.invoke("riftcord:open-data-folder"),
    reloadDiscord: () => ipcRenderer.invoke("riftcord:reload", "discord")
});
