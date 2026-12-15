"use strict";
// Renderer bundle. Loaded from the preload script, so it runs in the page
// with Node access and can also touch the DOM.
//
// Jobs:
//   * find every plugin and tell the settings window what exists
//   * start and stop plugins when a switch changes
//   * give a plugin a small, safe set of tools (ctx)
//   * keep the RiftCord button in the corner

(function () {
    const native = window.RiftCordNative;
    if (!native || !native.dataDir) return;
    if (window.__riftcordLoaded) return;
    window.__riftcordLoaded = true;

    const DATA = native.dataDir;
    const webpack = require("./webpack.js");
    const patcher = require("./patcher.js");
    const loadPlugins = require("./plugins/index.js");
    const settingsUi = require("./settings-ui.js");

    const active = new Map();
    const styles = new Map();
    let store = { plugins: {} };
    let reactModule = null;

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
                (document.head || document.documentElement).appendChild(style);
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
        },
        /** Discord's React module, or null while the app is still starting. */
        react() {
            if (reactModule) return reactModule;
            reactModule =
                webpack.findByProps("createElement", "useState") ||
                webpack.findByProps("createElement", "Component") ||
                null;
            return reactModule;
        }
    };

    /** One context per plugin, so a stop can undo everything it did. */
    function makeContext(name) {
        const undoS = [];
        const pluginCtx = Object.create(context);

        pluginCtx.plugin = name;
        pluginCtx.patch = (target, key, handlers) => {
            const unpatch = patcher.patch(target, key, handlers);
            undoS.push(unpatch);
            return unpatch;
        };
        pluginCtx.waitFor = (predicate, callback, options) => {
            const cancel = patcher.waitFor(predicate, callback, options);
            undoS.push(cancel);
            return cancel;
        };
        pluginCtx.getOptions = () => {
            const entry = store && store.plugins && store.plugins[name];
            return entry && typeof entry === "object" ? entry : {};
        };
        pluginCtx.option = (key, fallback) => {
            const entry = pluginCtx.getOptions();
            return entry[key] === undefined ? fallback : entry[key];
        };
        pluginCtx.undo = () => {
            for (const undo of undoS.reverse()) {
                try {
                    undo();
                } catch (error) {
                    log("undo failed:", name, String(error));
                }
            }
        };
        return pluginCtx;
    }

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

    const plugins = loadPlugins(DATA);

    function describe() {
        native.describePlugins(
            plugins.map(plugin => ({
                name: plugin.name,
                displayName: plugin.displayName || plugin.name,
                description: plugin.description || "",
                authors: plugin.authors || []
            }))
        );
    }

    function startPlugin(plugin) {
        if (active.has(plugin.name)) return;
        const pluginCtx = makeContext(plugin.name);
        let cleanup = null;
        try {
            cleanup = plugin.start(pluginCtx);
        } catch (error) {
            log("plugin failed:", plugin.name, String(error));
            pluginCtx.undo();
            return;
        }
        active.set(plugin.name, () => {
            if (typeof cleanup === "function") {
                try {
                    cleanup();
                } catch (error) {
                    log("cleanup failed:", plugin.name, String(error));
                }
            }
            pluginCtx.undo();
        });
        log("started", plugin.name);
    }

    function stopPlugin(name) {
        const undo = active.get(name);
        if (!undo) return;
        undo();
        active.delete(name);
        log("stopped", name);
    }

    /**
     * The settings entry for a plugin. Vencord renamed a few plugins, so an
     * imported file can hold the old id; `aliases` covers that.
     */
    function settingsEntry(plugin) {
        const pluginsById = (store && store.plugins) || {};
        if (pluginsById[plugin.name]) return pluginsById[plugin.name];
        for (const alias of plugin.aliases || []) {
            if (pluginsById[alias]) return pluginsById[alias];
        }
        return null;
    }

    function isOn(plugin) {
        if (native.isEnabled(plugin.name)) return true;
        for (const alias of plugin.aliases || []) {
            if (native.isEnabled(alias)) return true;
        }
        return false;
    }

    // --- Start queue --------------------------------------------------------
    // Starting every enabled plugin on one frame makes a spike in memory and
    // in CPU before Discord has drawn its first screen. Plugins now start one
    // idle slot at a time: Discord draws first, the plugins fill in behind it.

    const pending = new Map();
    let pumping = false;

    function pumpQueue() {
        if (pumping || pending.size === 0) return;
        pumping = true;

        const step = deadline => {
            while (pending.size > 0) {
                const left = deadline && typeof deadline.timeRemaining === "function"
                    ? deadline.timeRemaining()
                    : 16;
                if (left < 2) break;
                const next = pending.entries().next().value;
                pending.delete(next[0]);
                if (!active.has(next[0])) startPlugin(next[1]);
            }
            if (pending.size > 0) schedule();
            else pumping = false;
        };

        const schedule = () => {
            if (typeof requestIdleCallback === "function") {
                requestIdleCallback(step, { timeout: 500 });
            } else {
                setTimeout(() => step(null), 16);
            }
        };

        schedule();
    }

    function applySettings(next) {
        store = next && typeof next === "object" ? next : { plugins: {} };
        for (const plugin of plugins) {
            const entry = settingsEntry(plugin);
            const enabled = !!(entry && entry.enabled);
            if (enabled) {
                if (!active.has(plugin.name)) pending.set(plugin.name, plugin);
            } else {
                pending.delete(plugin.name);
                stopPlugin(plugin.name);
            }
        }
        pumpQueue();
    }

    // Tell the settings window what exists, and keep it in step.
    describe();
    native.onSettingsChanged(next => {
        applySettings(next);
        describe();
    });

    // RiftCord lives in Discord's own settings now: no button in a corner.
    const settingsPage = settingsUi.create({ native, log });
    window.__riftcordOpenSettings = () => settingsPage.open();

    waitForBody(() => {
        const state = { plugins: {} };
        for (const plugin of plugins) {
            state.plugins[plugin.name] = { enabled: isOn(plugin) };
        }
        applySettings(state);
    });
})();
