"use strict";
/*
 * Port of Vencord's ColorSighted plugin (GPL-3.0-or-later).
 * This file is GPL-3.0-or-later too.
 *
 * Vencord rewrites Discord's status mask references in the source. RiftCord
 * cannot rewrite source, so it changes the mask table itself: every status
 * points at the plain online shape, which is what Discord used before 2017.
 * The original values are put back when the plugin stops.
 */

const KEYS = ["STATUS_IDLE", "STATUS_DND", "STATUS_STREAMING", "STATUS_OFFLINE"];

module.exports = {
    name: "colorSighted",
    displayName: "ColorSighted",
    description: "Draws every status with the plain online shape, like Discord did before 2017.",
    authors: ["lewisakura", "Vencord contributors", "RiftCord"],

    start(ctx) {
        let masks = null;
        let saved = null;

        function apply(table) {
            if (!table || saved) return;
            const online = table.STATUS_ONLINE;
            if (online === undefined) return;

            saved = {};
            try {
                for (const key of KEYS) {
                    saved[key] = table[key];
                    table[key] = online;
                }
                ctx.log("colorSighted: status masks now use the online shape");
            } catch (error) {
                // A frozen table cannot be changed. Put back what moved.
                ctx.log("colorSighted: cannot change the status table:", String(error));
                for (const [key, value] of Object.entries(saved)) {
                    try {
                        table[key] = value;
                    } catch {
                        // Nothing more to do.
                    }
                }
                saved = null;
            }
        }

        const stopWaiting = ctx.waitFor(
            () =>
                ctx.webpack.find(
                    exports =>
                        exports &&
                        exports.STATUS_ONLINE !== undefined &&
                        exports.STATUS_IDLE !== undefined &&
                        exports.STATUS_DND !== undefined &&
                        exports.STATUS_OFFLINE !== undefined
                ),
            table => {
                masks = table;
                apply(table);
            },
            {
                interval: 250,
                onTimeout: () => ctx.log("colorSighted: status masks not found, plugin stays off")
            }
        );

        return () => {
            stopWaiting();
            if (masks && saved) {
                for (const [key, value] of Object.entries(saved)) {
                    try {
                        masks[key] = value;
                    } catch {
                        // The table may be frozen now. Nothing more to do.
                    }
                }
            }
            masks = null;
            saved = null;
        };
    }
};
