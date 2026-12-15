"use strict";
/*
 * RiftCord port of Vencord's MutedServersActivityBadge (GPL-3.0-or-later).
 *
 * Vencord rewrites the looked-up line in Discord's GuildMediaStateStore so the
 * store always answers "not muted". RiftCord cannot rewrite source, so it finds
 * the same store and makes its mute queries answer false for as long as the
 * plugin is on, then puts the original functions back.
 */

const STORE_NAME = "GuildMediaState";

function findStore(ctx) {
    return ctx.webpack.find(
        exports =>
            exports &&
            typeof exports.getName === "function" &&
            String(exports.getName()).includes(STORE_NAME)
    );
}

module.exports = {
    name: "mutedServersActivityBadge",
    displayName: "MutedServersActivityBadge",
    description: "Keeps the activity badge on a server icon even when the server is muted.",
    authors: ["NiNoX", "RiftCord"],

    start(ctx) {
        ctx.waitFor(
            () => findStore(ctx),
            store => {
                const names = new Set();
                let target = store;
                // The query may sit on the store or on its prototype.
                while (target && target !== Object.prototype) {
                    for (const key of Object.getOwnPropertyNames(target)) {
                        if (typeof store[key] === "function") names.add(key);
                    }
                    target = Object.getPrototypeOf(target);
                }

                const muted = [...names].filter(
                    key => /muted/i.test(key) && key !== "isMutedElsewhere"
                );

                if (muted.length === 0) {
                    ctx.log(
                        "mutedServersActivityBadge: the store has no mute function in this build, plugin does nothing"
                    );
                    return;
                }

                const patched = [];
                for (const key of muted) {
                    try {
                        patched.push(key);
                        ctx.patch(store, key, { instead: () => false });
                    } catch (error) {
                        ctx.log("mutedServersActivityBadge: cannot patch", key, String(error));
                    }
                }

                ctx.log("mutedServersActivityBadge ready, muted queries forced off:", patched.join(", "));
            },
            {
                interval: 500,
                timeout: 30_000,
                onTimeout: () =>
                    ctx.log("mutedServersActivityBadge: GuildMediaStateStore not found, plugin stays off")
            }
        );
    }
};
