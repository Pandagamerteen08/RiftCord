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
 * Only 127.0.0.1 is used. Nothing goes to the network.
 */

const PORT = 8485;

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
    authors: ["Vendicated"],

    start(ctx) {
        const notify = !!ctx.option("notifyOnAutoConnect", true);
        let socket = null;
        let reconnectTimer = null;
        let stopped = false;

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
                answer({ nonce, error: "Failed to parse args: " + String(error) });
                return;
            }

            if (key === "ModuleId") {
                const wanted = String(args[0]);
                const hits = Object.keys(ctx.webpack.modules()).filter(id => {
                    const module = ctx.webpack.modules()[id];
                    return sourceOf(module).includes(wanted);
                });
                if (hits.length === 0) answer({ nonce, error: "Failed to find: No results" });
                else answer({ nonce });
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
                answer({ nonce, error: "Failed to find: No results" });
            } else if (hits.size > 1) {
                answer({
                    nonce,
                    error: "Failed to find: Found more than one result! Make this filter more specific"
                });
            } else {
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
                socket = new WebSocket("ws://127.0.0.1:" + PORT);
            } catch (error) {
                ctx.log("devCompanion: cannot open the port:", String(error));
                reconnect();
                return;
            }

            socket.addEventListener("open", () => {
                ctx.log("devCompanion: connected to the devtools extension");
                if (notify) ctx.log("devCompanion: connected, port", PORT);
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
            }, 5_000);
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
            ctx.log("devCompanion: stopped");
        };
    }
};
