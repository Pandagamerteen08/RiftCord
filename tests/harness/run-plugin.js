"use strict";
// Starts and stops one plugin in the fake Discord from discord-mock.js.
//
// This is the same life the real runtime gives a plugin:
//   start(ctx)  ->  let timers run  ->  cleanup()  ->  ctx.undo()
// then the same thing again, which is the on/off toggle.
//
// The run fails, with a named reason, when a plugin throws, when a patch it
// made is still in place after stop, or when a timer, listener, observer or
// style it created is still alive after stop.

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const patcher = require("../../runtime/renderer/patcher.js");
const mock = require("./discord-mock.js");

const ROOT = path.join(__dirname, "..", "..");
const PLUGINS_DIR = path.join(ROOT, "plugins");

function delay(ms) {
    return new Promise(resolve => mock.real.setTimeout(resolve, ms));
}

function firstLine(error) {
    if (!error) return "unknown";
    return String(error.stack || error).split("\n")[0];
}

async function runOnce(pluginOrFolder, options, dataDir, tag) {
    const env = mock.install({ dataDir });
    const state = {
        tag,
        logs: [],
        startError: null,
        cleanupErrors: [],
        undoErrors: [],
        callbackErrors: [],
        waitErrors: [],
        leftoverPatches: [],
        leftoverIntervals: [],
        leftoverRafs: [],
        leftoverIdles: [],
        leftoverObservers: [],
        leftoverListeners: [],
        leftoverCss: [],
        patches: 0,
        started: false,
        stopped: false,
        pluginId: null
    };

    let plugin = pluginOrFolder;
    if (typeof plugin === "string") {
        plugin = require(path.join(PLUGINS_DIR, plugin, "index.js"));
    }
    state.pluginId = plugin && plugin.name;

    const undo = [];
    const styles = new Map();

    const log = (...args) => {
        state.logs.push(args.map(value => (typeof value === "string" ? value : String(value))).join(" "));
    };

    const baseContext = {
        dataDir,
        fs,
        path,
        log,
        webpack: env.webpack,
        css(id, text) {
            styles.set(id, text);
            env.styles.set(id, text);
        },
        removeCss(id) {
            styles.delete(id);
            env.styles.delete(id);
        },
        react() {
            if (plugin && plugin.__testReact) return plugin.__testReact;
            return env.webpack.findByProps("createElement", "useState") || null;
        }
    };

    const ctx = Object.create(baseContext);
    ctx.plugin = plugin.name;
    ctx.patch = (target, key, handlers) => {
        const original = target ? target[key] : undefined;
        const unpatch = patcher.patch(target, key, handlers);
        const wrapper = target ? target[key] : undefined;
        state.patches++;
        const record = { target, key, original, wrapper };
        undo.push(() => {
            unpatch();
            if (target && target[key] === wrapper) state.leftoverPatches.push(String(key));
            void record;
        });
        return unpatch;
    };
    ctx.waitFor = (predicate, callback, waitOptions) => {
        const wrapped = value => {
            try {
                callback(value);
            } catch (error) {
                if (state.waitErrors.length < 3) state.waitErrors.push(firstLine(error));
            }
        };
        const cancel = patcher.waitFor(predicate, wrapped, waitOptions);
        undo.push(cancel);
        return cancel;
    };
    ctx.getOptions = () => {
        const entry = options && options.options;
        return entry && typeof entry === "object" ? entry : { enabled: true };
    };
    ctx.option = (key, fallback) => {
        const entry = ctx.getOptions();
        return entry[key] === undefined ? fallback : entry[key];
    };

    let cleanup = null;

    try {
        cleanup = plugin.start(ctx);
        if (cleanup && typeof cleanup.then === "function") cleanup = await cleanup;
        state.started = true;
    } catch (error) {
        state.startError = firstLine(error);
    }

    await delay(options && options.settleMs !== undefined ? options.settleMs : 30);

    if (state.started) {
        if (typeof cleanup === "function") {
            try {
                const result = cleanup();
                if (result && typeof result.then === "function") await result;
            } catch (error) {
                state.cleanupErrors.push(firstLine(error));
            }
        } else if (cleanup !== undefined && cleanup !== null) {
            // Returning a non-function value is allowed; nothing to call.
        }
        for (const run of undo.splice(0).reverse()) {
            try {
                run();
            } catch (error) {
                state.undoErrors.push(firstLine(error));
            }
        }
        state.stopped = true;
    } else {
        // The real runtime undoes what was registered before the throw.
        for (const run of undo.splice(0).reverse()) {
            try {
                run();
            } catch {
                // Ignore errors from cleaning up a failed start.
            }
        }
    }

    await delay(options && options.afterStopMs !== undefined ? options.afterStopMs : 6);

    // --- What is still alive after stop? -------------------------------------
    for (const [key] of styles) state.leftoverCss.push(String(key));
    state.leftoverIntervals = [...env.timers.intervals.values()].map(String);
    state.leftoverRafs = [...env.timers.rafs.values()].map(String);
    state.leftoverIdles = [...env.timers.idles.values()].map(String);
    state.leftoverObservers = env.observersLeft();
    state.leftoverListeners = env.listenersLeft();
    state.callbackErrors = env.callbackErrors.slice(0, 3);

    env.clearTimers();
    env.restore();

    return state;
}

function failuresOf(state) {
    const out = [];
    const tag = state.tag;

    if (state.startError) out.push(tag + ": start() threw - " + state.startError);
    for (const error of state.cleanupErrors) out.push(tag + ": cleanup() threw - " + error);
    for (const error of state.undoErrors) out.push(tag + ": undo threw - " + error);
    for (const key of state.leftoverPatches) out.push(tag + ": patch still on '" + key + "' after stop");
    if (state.leftoverIntervals.length > 0) out.push(tag + ": setInterval still running after stop (" + state.leftoverIntervals.length + ")");
    if (state.leftoverRafs.length > 0) out.push(tag + ": animation frame loop still running after stop");
    if (state.leftoverIdles.length > 0) out.push(tag + ": idle callback still waiting after stop");
    for (const observer of state.leftoverObservers) out.push(tag + ": MutationObserver left connected after stop");
    if (state.leftoverListeners.length > 0) out.push(tag + ": listener left after stop (" + state.leftoverListeners.join(", ") + ")");
    for (const id of state.leftoverCss) out.push(tag + ": CSS '" + id + "' left in the page after stop");
    for (const error of state.callbackErrors) out.push(tag + ": timer callback threw - " + error);
    for (const error of state.waitErrors) out.push(tag + ": waitFor callback threw - " + error);
    return out;
}

/**
 * Start and stop a plugin twice in a fresh fake Discord each time.
 * @param {string|object} plugin folder name, or a plugin module already loaded
 * @param {{options?: object, settleMs?: number, afterStopMs?: number}} [options]
 */
async function startStop(plugin, options = {}) {
    const folder = typeof plugin === "string" ? plugin : (plugin && plugin.displayName) || "plugin";
    const safe = String(folder).replace(/[^A-Za-z0-9_.-]/g, "_");
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "riftcord-plugin-" + safe + "-"));

    const failures = [];
    const runs = [];

    try {
        const first = await runOnce(plugin, options, dataDir, "start");
        runs.push(first);
        failures.push(...failuresOf(first));

        const second = await runOnce(plugin, options, dataDir, "toggle");
        runs.push(second);
        failures.push(...failuresOf(second));
    } finally {
        try {
            fs.rmSync(dataDir, { recursive: true, force: true });
        } catch {
            // The temp folder is fine to leave if Windows holds a file.
        }
    }

    const ids = runs.map(run => run.pluginId).filter(Boolean);
    return {
        ok: failures.length === 0,
        folder,
        id: ids[0] || null,
        failures,
        runs,
        logs: runs[0] ? runs[0].logs : []
    };
}

module.exports = { startStop, delay };
