"use strict";
/*
 * RiftCord port of Vencord's MutedServersActivityBadge (GPL-3.0-or-later).
 *
 * Vencord rewrites the looked-up line in Discord's GuildMediaStateStore so the
 * store always answers "not muted". RiftCord cannot rewrite source, so it finds
 * the same store and makes its mute queries answer false for as long as the
 * plugin is on, then puts the original functions back.
 *
 * RiftCord extras: options guildList, listMode and logPatched, so the badge can
 * be kept on only some servers, and a console helper
 * RiftCord.mutedServersActivityBadge.status().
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
        let cancelWaiting = null;
        const patched = [];

        /** Which servers get the forced "not muted" answer. */
        function allowed(guildId) {
            const list = String(ctx.option("guildList", "") || "")
                .split(/[\s,]+/)
                .filter(Boolean);
            const mode = String(ctx.option("listMode", "all"));
            if (list.length === 0 || mode === "all") return true;
            const id = guildId && typeof guildId === "object" ? guildId.id : guildId;
            const listed = id != null && list.includes(String(id));
            return mode === "except" ? !listed : listed;
        }

        const helper = {
            status: () => ({
                patched: patched.slice(),
                guildList: String(ctx.option("guildList", "") || "")
                    .split(/[\s,]+/)
                    .filter(Boolean),
                listMode: String(ctx.option("listMode", "all")),
                logPatched: !!ctx.option("logPatched", false)
            })
        };
        try {
            if (typeof window !== "undefined") {
                window.RiftCord = window.RiftCord || {};
                window.RiftCord.mutedServersActivityBadge = helper;
            }
        } catch {
            // The console helper is optional.
        }

        cancelWaiting = ctx.waitFor(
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

                for (const key of muted) {
                    try {
                        ctx.patch(store, key, {
                            instead: (args, original) =>
                                allowed(args[0]) ? false : original(...args)
                        });
                        patched.push(key);
                        if (ctx.option("logPatched", false)) {
                            ctx.log("mutedServersActivityBadge patched:", key);
                        }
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

        return () => {
            if (cancelWaiting) cancelWaiting();
            try {
                if (
                    typeof window !== "undefined" &&
                    window.RiftCord &&
                    window.RiftCord.mutedServersActivityBadge === helper
                ) {
                    delete window.RiftCord.mutedServersActivityBadge;
                }
            } catch {
                // Nothing to clean.
            }
        };
    }
};
