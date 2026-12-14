"use strict";
// Renderer bundle. Loaded from the preload script, so it runs in the page
// with Node access and can also touch the DOM.

(function () {
    const native = window.RiftCordNative;
    if (!native || !native.dataDir) return;
    if (window.__riftcordLoaded) return;
    window.__riftcordLoaded = true;

    const DATA = native.dataDir;
    const webpack = require("./webpack.js");

    const active = new Map();
    const styles = new Map();

    function log(...args) {
        console.log("[RiftCord]", ...args);
    }

    const context = {
        dataDir: DATA,
        fs: require("fs"),
        log,
        path: require("path"),
        webpack,
        css(id, text) {
            let style = styles.get(id);
            if (!style) {
                style = document.createElement("style");
                style.dataset.riftcord = id;
                document.head.appendChild(style);
                styles.set(id, style);
            }
            style.textContent = text;
        },
        removeCss(id) {
            const style = styles.get(id);
            if (style) {
                style.remove();
                styles.delete(id);
            }
        }
    };

    function waitForBody(callback) {
        if (document.body) {
            callback();
            return;
        }
        const timer = setInterval(() => {
            if (document.body) {
                clearInterval(timer);
                callback();
            }
        }, 50);
    }

    function startPlugin(plugin) {
        if (active.has(plugin.name)) return;
        try {
            const cleanup = plugin.start(context);
            active.set(plugin.name, typeof cleanup === "function" ? cleanup : () => {});
            log("started", plugin.name);
        } catch (error) {
            log("plugin failed:", plugin.name, String(error));
        }
    }

    function stopPlugin(name) {
        const cleanup = active.get(name);
        if (!cleanup) return;
        try {
            cleanup();
        } catch (error) {
            log("cleanup failed:", name, String(error));
        }
        active.delete(name);
        log("stopped", name);
    }

    function applySettings(store) {
        for (const plugin of plugins) {
            const entry = (store && store.plugins && store.plugins[plugin.name]) || null;
            const enabled = !!(entry && entry.enabled);
            if (enabled) startPlugin(plugin);
            else stopPlugin(plugin.name);
        }
    }

    const plugins = require("./plugins/index.js");

    // Tell the settings window what exists.
    native.describePlugins(
        plugins.map(plugin => ({
            name: plugin.name,
            description: plugin.description || "",
            authors: plugin.authors || []
        }))
    );

    native.onSettingsChanged(store => {
        applySettings(store);
        native.describePlugins(
            plugins.map(plugin => ({
                name: plugin.name,
                description: plugin.description || "",
                authors: plugin.authors || []
            }))
        );
    });

    function addButton() {
        if (document.getElementById("riftcord-button")) return;

        const button = document.createElement("div");
        button.id = "riftcord-button";
        button.textContent = "R";
        button.title = "RiftCord settings";
        button.setAttribute("role", "button");
        button.addEventListener("click", () => native.openSettings());
        document.body.appendChild(button);

        context.css(
            "riftcord-ui",
            [
                "#riftcord-button{position:fixed;left:6px;bottom:6px;z-index:2147483000;",
                "width:26px;height:26px;border-radius:50%;display:flex;align-items:center;",
                "justify-content:center;font:600 13px/1 system-ui,sans-serif;color:#fff;",
                "background:#5865f2;opacity:.35;cursor:pointer;user-select:none;",
                "transition:opacity .15s ease}",
                "#riftcord-button:hover{opacity:1}"
            ].join("")
        );
    }

    waitForBody(() => {
        addButton();
        const state = { plugins: {} };
        for (const plugin of plugins) {
            state.plugins[plugin.name] = { enabled: native.isEnabled(plugin.name) };
        }
        applySettings(state);
    });
})();
