"use strict";
/*
 * RiftCord port of Vencord's NoDevtoolsWarning plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord replaces the `if` around Discord's setDevtoolsCallbacks body with
 * `if (false)`. That hides the "HOLD UP" console banner and, as a side effect,
 * stops Discord from hiding the token when devtools opens, which is what keeps
 * a user from being logged out at random.
 *
 * RiftCord cannot rewrite source, so it does the two closest safe things:
 *   1. it drops the banner line from the console, always;
 *   2. if Discord exports setDevtoolsCallbacks, that becomes a quiet function,
 *      which also covers the token case.
 *
 * Part 2 only works when the function is reachable on a module. Discord may
 * keep it private, and then only the banner goes away.
 *
 * RiftCord extras: `levels` picks which console levels are filtered (default
 * "log,info,warn"), and `showStatusHelper` adds
 * `RiftCord.noDevtoolsWarning.status()` with the active levels, the number of
 * banner lines dropped and whether the callback patch landed.
 */

const BANNER = /hold\s*up/i;

// Discord prints the banner with console.log. The other two are there because
// a build may change the level; the text test keeps them safe.
const LEVELS = ["log", "info", "warn"];

/**
 * Find setDevtoolsCallbacks on a module, or on one object inside a module.
 * Discord sometimes exports a namespace object that holds it.
 */
function locate(ctx) {
    const modules = ctx.webpack.findAll(exports => exports && typeof exports === "object");

    for (const exports of modules) {
        if (typeof exports.setDevtoolsCallbacks === "function") {
            return { owner: exports, key: "setDevtoolsCallbacks" };
        }
        for (const key of Object.keys(exports)) {
            const value = exports[key];
            if (value && typeof value === "object" && typeof value.setDevtoolsCallbacks === "function") {
                return { owner: value, key: "setDevtoolsCallbacks" };
            }
        }
    }
    return null;
}

module.exports = {
    name: "noDevtoolsWarning",
    displayName: "NoDevtoolsWarning",
    description: "Removes Discord's 'HOLD UP' console banner when devtools opens.",
    authors: ["Vendicated", "RiftCord"],

    start(ctx) {
        const asked = String(ctx.option("levels", "log,info,warn") || "")
            .split(",")
            .map(level => level.trim().toLowerCase())
            .filter(level => LEVELS.includes(level));
        const active = asked.length > 0 ? asked : LEVELS.slice();

        let suppressed = 0;
        let callbackPatched = false;

        // 1. The banner itself.
        for (const level of active) {
            try {
                ctx.patch(console, level, {
                    before(args) {
                        if (typeof args[0] === "string" && BANNER.test(args[0])) {
                            suppressed++;
                            return true;
                        }
                        return undefined;
                    }
                });
            } catch {
                // A console method may not be writable in some builds.
            }
        }

        // 2. The function, when Discord lets a mod reach it. The scan is
        // bounded: eight tries, then it gives up and says so.
        ctx.waitFor(
            () => locate(ctx),
            target => {
                try {
                    ctx.patch(target.owner, target.key, { instead: () => {} });
                    callbackPatched = true;
                    ctx.log("noDevtoolsWarning: setDevtoolsCallbacks disabled");
                } catch (error) {
                    ctx.log("noDevtoolsWarning: cannot disable setDevtoolsCallbacks:", String(error));
                }
            },
            {
                interval: 1000,
                timeout: 8000,
                onTimeout: () =>
                    ctx.log(
                        "noDevtoolsWarning: Discord keeps setDevtoolsCallbacks private; the banner is hidden, the token stays hidden by Discord"
                    )
            }
        );

        const bridge = (window.RiftCord = window.RiftCord || {});
        if (ctx.option("showStatusHelper", true)) {
            bridge.noDevtoolsWarning = {
                status: () => ({ levels: active.slice(), suppressed, callbackPatched })
            };
        }

        ctx.log("noDevtoolsWarning ready");

        return () => {
            if (bridge.noDevtoolsWarning) delete bridge.noDevtoolsWarning;
        };
    }
};
