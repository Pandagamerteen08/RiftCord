"use strict";
// Settings window logic. It talks to the main process through the small
// bridge that panel-preload.js puts on window.RiftCordPanel.

const api = window.RiftCordPanel || null;

const list = document.getElementById("plugins");
const version = document.getElementById("version");
const paths = document.getElementById("paths");
const safeMode = document.getElementById("safe-mode");

let state = null;

const CONTROL_TYPES = { switch: "checkbox", number: "number", text: "text" };

function controlValue(control, type) {
    if (type === "switch") return control.checked;
    if (type === "number") {
        const value = Number(control.value);
        return Number.isFinite(value) ? value : 0;
    }
    return control.value;
}

/** One expandable block with a control for every option of a plugin. */
function buildOptions(pluginName, defs, entry) {
    const details = document.createElement("details");
    details.className = "options";

    const summary = document.createElement("summary");
    summary.textContent = "Options (" + defs.length + ")";
    details.appendChild(summary);

    const body = document.createElement("div");
    body.className = "options-body";

    for (const def of defs) {
        const type = CONTROL_TYPES[def.type] ? def.type : "text";
        const row = document.createElement("label");
        row.className = "option-row";

        const title = document.createElement("span");
        title.className = "option-label";
        title.textContent = def.label || def.key;

        const control = document.createElement("input");
        control.type = CONTROL_TYPES[type];
        control.dataset.option = def.key;

        const current = entry && entry[def.key] !== undefined ? entry[def.key] : def.default;
        if (type === "switch") control.checked = !!current;
        else control.value = current === null || current === undefined ? "" : String(current);

        control.addEventListener("change", async () => {
            const value = controlValue(control, type);
            if (state && state.store && state.store.plugins) {
                state.store.plugins[pluginName] = state.store.plugins[pluginName] || {};
                state.store.plugins[pluginName][def.key] = value;
            }
            if (api) await api.setOption(pluginName, def.key, value);
        });

        row.append(title, control);
        body.appendChild(row);
    }

    details.appendChild(body);
    return details;
}

function render() {
    if (!state) return;

    version.textContent = "Version " + state.version + (state.safeMode ? " (safe mode)" : "");
    paths.textContent = "Data folder: " + state.dataDir;
    safeMode.classList.toggle("hidden", !state.safeMode);

    list.textContent = "";

    const getLabel = plugin => plugin.displayName || plugin.name;
    const plugins = state.plugins.slice().sort((a, b) => getLabel(a).localeCompare(getLabel(b)));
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
        name.textContent = getLabel(plugin);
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
            if (api) await api.setPlugin(plugin.name, input.checked);
            await refresh();
            input.disabled = false;
        });
        const slider = document.createElement("span");
        switchLabel.append(input, slider);

        item.append(label, switchLabel);

        const options = state.options && state.options[plugin.name];
        if (Array.isArray(options) && options.length > 0) {
            item.appendChild(buildOptions(plugin.name, options, entry));
        }

        list.appendChild(item);
    }
}

async function refresh() {
    if (!api) {
        version.textContent = "RiftCord bridge is not ready.";
        return;
    }
    try {
        state = await api.state();
        render();
    } catch (error) {
        version.textContent = "Cannot read settings: " + String(error && error.message ? error.message : error);
    }
}

window.addEventListener("error", event => {
    if (version && version.textContent === "loading") {
        version.textContent = "Panel error: " + (event.message || "unknown");
    }
});

document.getElementById("open-data").addEventListener("click", () => {
    if (api) api.openDataFolder();
});

document.getElementById("reload").addEventListener("click", () => {
    if (api) api.reloadDiscord();
});

refresh();
