"use strict";
// Settings window logic. Runs with Node access, so it talks to the main
// process directly.

const { ipcRenderer } = require("electron");

const list = document.getElementById("plugins");
const version = document.getElementById("version");
const paths = document.getElementById("paths");
const safeMode = document.getElementById("safe-mode");

let state = null;

function render() {
    if (!state) return;

    version.textContent = "Version " + state.version + (state.safeMode ? " (safe mode)" : "");
    paths.textContent = "Data folder: " + state.dataDir;
    safeMode.classList.toggle("hidden", !state.safeMode);

    list.textContent = "";

    const label = plugin => plugin.displayName || plugin.name;
    const plugins = state.plugins.slice().sort((a, b) => label(a).localeCompare(label(b)));
    if (plugins.length === 0) {
        const item = document.createElement("li");
        item.textContent = "No plugins reported. Start Discord once.";
        list.appendChild(item);
        return;
    }

    for (const plugin of plugins) {
        const entry = (state.store.plugins && state.store.plugins[plugin.name]) || {};
        const enabled = !!entry.enabled;

        const item = document.createElement("li");

        const label = document.createElement("div");
        const name = document.createElement("div");
        name.className = "name";
        name.textContent = label(plugin);
        const description = document.createElement("div");
        description.className = "description";
        description.textContent = plugin.description || "";
        label.append(name, description);

        const switchLabel = document.createElement("label");
        switchLabel.className = "switch";
        const input = document.createElement("input");
        input.type = "checkbox";
        input.checked = enabled;
        input.addEventListener("change", async () => {
            input.disabled = true;
            await ipcRenderer.invoke("riftcord:set-plugin", plugin.name, input.checked);
            await refresh();
            input.disabled = false;
        });
        const slider = document.createElement("span");
        switchLabel.append(input, slider);

        item.append(label, switchLabel);
        list.appendChild(item);
    }
}

async function refresh() {
    state = await ipcRenderer.invoke("riftcord:panel-state");
    render();
}

document.getElementById("open-data").addEventListener("click", () => {
    ipcRenderer.invoke("riftcord:open-data-folder");
});

document.getElementById("reload").addEventListener("click", () => {
    ipcRenderer.invoke("riftcord:reload", "discord");
});

refresh();
