"use strict";
/*
 * RiftCord port of Vencord's ConsoleJanitor plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord deletes known noisy console lines from Discord's code with regular
 * expressions. RiftCord cannot rewrite that code, so it wraps Discord's console
 * methods at the source instead and drops the same known lines. The option keys
 * and their defaults are Vencord's, so an imported settings file still applies.
 */

// The lines Vencord removes, by the text it looks for. Keep this list in step
// with Vencord's patches.
const NOISE = [
    'The "interpolate" function is deprecated in v10',
    "Window state not initialized",
    "is not a valid locale.",
    "AppCrashedFatalReport: getLastCrash not supported.",
    "Tried getting Dispatch instance before instantiated",
    "Unable to determine render window for element",
    "[analytics] failed to send analytics events query:",
    "Slow dispatch on"
];

const LEVELS = ["error", "warn", "trace", "log", "info", "debug"];

module.exports = {
    name: "consoleJanitor",
    displayName: "ConsoleJanitor",
    description: "Drops Discord's known noisy console lines, and can silence its loggers.",
    authors: ["Nuckyz", "sadan", "RiftCord"],

    start(ctx) {
        const whitelist = () =>
            String(ctx.option("whitelistedLoggers", "GatewaySocket; Routing/Utils"))
                .split(";")
                .map(name => name.trim())
                .filter(Boolean);

        function textOf(args) {
            const parts = [];
            for (const value of args) {
                if (typeof value === "string") {
                    parts.push(value);
                } else if (value instanceof Error) {
                    parts.push(value.message || String(value));
                } else {
                    try {
                        parts.push(typeof value === "object" && value !== null ? JSON.stringify(value) : String(value));
                    } catch {
                        parts.push(String(value));
                    }
                }
            }
            return parts.join(" ");
        }

        /** Same idea as Vencord's shouldLog, plus its noise list. */
        function shouldDrop(level, text) {
            if (whitelist().some(name => text.includes(name))) return false;

            if (NOISE.some(fragment => text.includes(fragment))) return true;

            // Vencord keeps the port-in-use line and removes every other RPC error.
            if (text.includes("RPCServer:WSS") && !text.includes("EADDRINUSE")) return true;

            const allow = ctx.option("allowLevel", {}) || {};
            if (allow[level] === true) return false;

            if (!!ctx.option("disableLoggers", false)) return true;

            // Vencord swaps the Spotify logger out, because it prints the access
            // token. A text match is the closest safe equivalent.
            if (!!ctx.option("disableSpotifyLogger", true) && /spotify/i.test(text) && /token|access/i.test(text)) {
                return true;
            }

            return false;
        }

        for (const level of LEVELS) {
            ctx.patch(console, level, {
                before(args) {
                    try {
                        if (shouldDrop(level, textOf(args))) return null;
                    } catch {
                        // A filter must never break a log call.
                    }
                    return undefined;
                }
            });
        }

        ctx.log("consoleJanitor: filtering Discord's console");
        return () => ctx.log("consoleJanitor: console restored");
    }
};
