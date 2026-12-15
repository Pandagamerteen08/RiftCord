"use strict";
/*
 * RiftCord port of Vencord's DevCompanion plugin (GPL-3.0-or-later).
 *
 * A development helper. Discord's devtools extension connects to this plugin on
 * the local port 8485 and asks it questions about Discord's modules, so you can
 * find the right module without guessing.
 *
 * What changed: Vencord can also test a source patch. RiftCord never rewrites
 * Discord's source, so that request answers with a short explanation instead of
 * a false "ok". Finding modules works.
 *
 * Extra over Vencord: `port` and `reconnectMs` options, a small lookup history
 * (last 20 finds) that can be written to <dataDir>/devCompanion/finds.json with
 * `logHistory`, and `RiftCord.devCompanion.recent()`, `.stats()` and `.clear()`
 * in the console. The history is removed from memory on stop.
 *
 * Only 127.0.0.1 is used. Nothing goes to the network.
 */

const PORT = 8485;
const HISTORY_LIMIT = 20;

function parseNode(node) {
    if (!node || typeof node !== "object") throw new Error("bad node");
    if (node.type === "string") return node.value;
    if (node.type === "regex") return new RegExp(node.value.pattern, node.value.flags || "");
    if (node.type === "function") return (0, eval)(String(node.value));
    throw new Error("unknown node type " + String(node.type));
}

/** The source text of a webpack module, when Discord keeps it. */
function sourceOf(module) {
    if (!module) return "";
    if (typeof module.__src === "string") return module.__src;
    try {
        const exports = module.exports;
        if (typeof exports === "function") return String(exports);
        if (exports && typeof exports === "object") return String(exports);
    } catch {
        // Some modules throw when read.
    }
    return "";
}

function matches(findType, args, exports, module) {
    switch (findType) {
        case "":
        case "Component":
            return !!args[0](exports, module);
        case "ByProps":
            return args.length > 0 && args.every(name => exports && exports[name] !== undefined);
        case "ByCode":
        case "ComponentByCode": {
            const source = sourceOf(module);
            return source !== "" && args.every(part => source.includes(String(part)));
        }
        case "CssClasses": {
            const source = sourceOf(module);
            return source !== "" && args.every(name => source.includes(String(name)));
        }
        case "Store":
            try {
                return !!exports && typeof exports.getName === "function" && exports.getName() === args[0];
            } catch {
                return false;
            }
        default:
            return false;
    }
}

module.exports = {
    name: "devCompanion",
    displayName: "DevCompanion",
    description: "Lets the Discord devtools extension look up Discord's modules over a local port.",
    authors: ["Vendicated", "RiftCord"],

    start(ctx) {
        const notify = !!ctx.option("notifyOnAutoConnect", true);
        // New options. Both defaults match the old fixed values.
        const port = Math.max(1, Math.trunc(Number(ctx.option("port", PORT))) || PORT);
        const reconnectMs = Math.max(500, Math.trunc(Number(ctx.option("reconnectMs", 5000))) || 5000);
        const logHistory = !!ctx.option("logHistory", false);
        const historyFile = ctx.path.join(ctx.dataDir, "devCompanion", "finds.json");

        let socket = null;
        let reconnectTimer = null;
        let stopped = false;

        const history = [];
        const stats = { finds: 0, ok: 0, ambiguous: 0, none: 0, error: 0 };

        function saveHistory() {
            if (!logHistory) return;
            try {
                ctx.fs.mkdirSync(ctx.path.dirname(historyFile), { recursive: true });
                ctx.fs.writeFileSync(historyFile, JSON.stringify({ stats, history }, null, 2) + "\n");
            } catch (error) {
                ctx.log("devCompanion: cannot write history:", String(error));
            }
        }

        function record(key, outcome, detail) {
            stats.finds++;
            stats[outcome] = (stats[outcome] || 0) + 1;
            history.push({ at: new Date().toISOString(), key, outcome, detail: detail || "" });
            while (history.length > HISTORY_LIMIT) history.shift();
            saveHistory();
        }

        // Extra over Vencord: a console helper to see what was looked up.
        if (typeof window !== "undefined") {
            window.RiftCord = window.RiftCord || {};
            const api = {
                recent: () => history.slice(),
                stats: () => ({ ...stats }),
                clear: () => {
                    history.length = 0;
                    saveHistory();
                }
            };
            window.RiftCord.devCompanion = api;
        }

        function answer(found) {
            // found: { nonce, error?, listed? }
            try {
                const reply = { nonce: found.nonce, ok: !found.error };
                if (found.error) reply.error = found.error;
                socket.send(JSON.stringify(reply));
            } catch (error) {
                ctx.log("devCompanion: cannot reply:", String(error));
            }
        }

        function handleFind(data, nonce) {
            const type = String(data.type || "testFind");
            const key = type.replace("find", "").replace("Lazy", "");

            let args;
            try {
                args = (data.args || []).map(parseNode);
            } catch (error) {
                record(key, "error", "args");
                answer({ nonce, error: "Failed to parse args: " + String(error) });
                return;
            }

            if (key === "ModuleId") {
                const wanted = String(args[0]);
                const hits = Object.keys(ctx.webpack.modules()).filter(id => {
                    const module = ctx.webpack.modules()[id];
                    return sourceOf(module).includes(wanted);
                });
                if (hits.length === 0) {
                    record(key, "none");
                    answer({ nonce, error: "Failed to find: No results" });
                } else {
                    record(key, "ok", wanted);
                    answer({ nonce });
                }
                ctx.log("devCompanion: module ids", hits.length);
                return;
            }

            const modules = ctx.webpack.modules();
            const hits = new Set();
            for (const id of Object.keys(modules)) {
                const module = modules[id];
                if (!module || module.exports === undefined) continue;
                try {
                    if (matches(key, args, module.exports, module)) hits.add(module.exports);
                } catch {
                    // A module that throws is skipped, as in Vencord.
                }
            }

            if (hits.size === 0) {
                record(key, "none");
                answer({ nonce, error: "Failed to find: No results" });
            } else if (hits.size > 1) {
                record(key, "ambiguous", String(hits.size));
                answer({
                    nonce,
                    error: "Failed to find: Found more than one result! Make this filter more specific"
                });
            } else {
                record(key, "ok");
                answer({ nonce });
            }
        }

        function onMessage(event) {
            let message;
            try {
                message = JSON.parse(event.data);
            } catch (error) {
                ctx.log("devCompanion: bad JSON:", String(error));
                return;
            }

            const { nonce, type, data } = message || {};
            if (type === "testFind" || String(type).startsWith("testFind")) {
                handleFind(data || {}, nonce);
                return;
            }
            if (type === "testPatch") {
                record("Patch", "error", "not supported");
                answer({
                    nonce,
                    error: "RiftCord does not rewrite Discord's source, so a patch cannot be tested here. Use a find request instead."
                });
                return;
            }
            answer({ nonce, error: "Unknown type " + String(type) });
        }

        function connect() {
            if (stopped) return;
            try {
                socket = new WebSocket("ws://127.0.0.1:" + port);
            } catch (error) {
                ctx.log("devCompanion: cannot open the port:", String(error));
                reconnect();
                return;
            }

            socket.addEventListener("open", () => {
                ctx.log("devCompanion: connected to the devtools extension");
                if (notify) ctx.log("devCompanion: connected, port", port);
            });
            socket.addEventListener("message", onMessage);
            socket.addEventListener("close", event => {
                if (stopped) return;
                ctx.log("devCompanion: closed", event.code, event.reason || "");
                reconnect();
            });
            socket.addEventListener("error", () => {
                // The close event follows, and the reconnect happens there.
            });
        }

        function reconnect() {
            if (stopped || reconnectTimer) return;
            reconnectTimer = setTimeout(() => {
                reconnectTimer = null;
                connect();
            }, reconnectMs);
        }

        connect();

        return () => {
            stopped = true;
            if (reconnectTimer) clearTimeout(reconnectTimer);
            if (socket) {
                try {
                    socket.close(1000, "Plugin stopped");
                } catch {
                    // Already closed.
                }
                socket = null;
            }
            history.length = 0;
            if (typeof window !== "undefined" && window.RiftCord && window.RiftCord.devCompanion) {
                delete window.RiftCord.devCompanion;
            }
            ctx.log("devCompanion: stopped");
        };
    }
};
