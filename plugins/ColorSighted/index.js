"use strict";
/*
 * Port of Vencord's ColorSighted plugin (GPL-3.0-or-later).
 * This file is GPL-3.0-or-later too.
 *
 * Vencord rewrites Discord's status mask references in the source. RiftCord
 * cannot rewrite source, so it changes the mask table itself: every status
 * points at the plain online shape, which is what Discord used before 2017.
 * The original values are put back when the plugin stops.
 *
 * Extra, not in Vencord: options keepStreaming and showTrueStatus. With
 * showTrueStatus on, a status icon gets a title that names its real status.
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
        const tagged = new Set();

        const keepStreaming = () => !!ctx.option("keepStreaming", false);
        const showTrueStatus = () => !!ctx.option("showTrueStatus", false);
        const STATUS_LABELS = ["online", "idle", "do not disturb", "dnd", "streaming", "offline"];

        function apply(table) {
            if (!table || saved) return;
            const online = table.STATUS_ONLINE;
            if (online === undefined) return;

            saved = {};
            try {
                for (const key of KEYS) {
                    if (key === "STATUS_STREAMING" && keepStreaming()) continue;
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

        /** Add a tooltip with the real status, because every shape looks the same. */
        function tagStatusLabels() {
            if (!showTrueStatus()) return;
            let nodes = [];
            try {
                nodes = document.querySelectorAll("[aria-label]");
            } catch {
                return;
            }
            for (const node of nodes) {
                const label = String(node.getAttribute("aria-label") || "").trim().toLowerCase();
                if (!STATUS_LABELS.includes(label)) continue;
                if (node.dataset && node.dataset.riftcordTrueStatus === "1") continue;
                try {
                    if (!node.getAttribute("title")) {
                        node.setAttribute("title", "Real status: " + label + " (shown as Online)");
                    }
                    if (node.dataset) node.dataset.riftcordTrueStatus = "1";
                    tagged.add(node);
                } catch {
                    // A frozen node is fine, skip it.
                }
            }
        }

        const labelTimer = setInterval(tagStatusLabels, 1500);
        tagStatusLabels();

        return () => {
            stopWaiting();
            clearInterval(labelTimer);
            for (const node of tagged) {
                try {
                    if (node.dataset && node.dataset.riftcordTrueStatus === "1") {
                        node.removeAttribute("title");
                        delete node.dataset.riftcordTrueStatus;
                    }
                } catch {
                    // The node is gone. Nothing to clean.
                }
            }
            tagged.clear();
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
