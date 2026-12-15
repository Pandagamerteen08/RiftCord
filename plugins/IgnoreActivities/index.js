"use strict";
/*
 * RiftCord port of Vencord's IgnoreActivities plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord filters activities inside Discord's local activity store, so they
 * never reach your status.
 *
 * RiftCord filters one step later, on the way out: every gateway presence
 * update is checked, and ignored activities are removed before it is sent.
 * Your status is the only thing that changes; the game itself is untouched.
 */

// Activity types as Discord numbers them.
const PLAYING = 0;
const STREAMING = 1;
const LISTENING = 2;
const WATCHING = 3;
const COMPETING = 5;

const MODE_WHITELIST = 0;
const MODE_BLACKLIST = 1;

module.exports = {
    name: "ignoreActivities",
    displayName: "IgnoreActivities",
    description: "Keeps chosen activities, or whole activity types, off your status only.",
    authors: ["Nuckyz", "Kylie", "RiftCord"],

    start(ctx) {
        const idList = () =>
            String(ctx.option("idsList", "") || "")
                .split(",")
                .map(id => id.trim())
                .filter(Boolean);

        const ignoredList = () => {
            const value = ctx.option("ignoredActivities", []);
            return Array.isArray(value) ? value : [];
        };

        const typeIgnored = type => {
            switch (type) {
                case PLAYING:
                    return !!ctx.option("ignorePlaying", false);
                case STREAMING:
                    return !!ctx.option("ignoreStreaming", false);
                case LISTENING:
                    return !!ctx.option("ignoreListening", false);
                case WATCHING:
                    return !!ctx.option("ignoreWatching", false);
                case COMPETING:
                    return !!ctx.option("ignoreCompeting", false);
                default:
                    // Custom status (4) and anything new stays visible.
                    return false;
            }
        };

        /** Same decision Vencord makes in isActivityNotIgnored. */
        function isIgnored(activity) {
            if (!activity || typeof activity !== "object") return false;

            const ids = idList();
            const listMode = Number(ctx.option("listMode", MODE_WHITELIST));
            const id = activity.application_id || activity.id;

            // A listed id wins over the type switches.
            if (id && ids.includes(String(id))) {
                return listMode === MODE_BLACKLIST;
            }

            if (typeIgnored(activity.type)) return true;

            const ignored = ignoredList();
            const matchesIgnored = ignored.some(entry => {
                if (!entry) return false;
                const entryId = String(entry.id || "");
                return (
                    (id && entryId === String(id)) ||
                    (entry.name && activity.name && entry.name === activity.name)
                );
            });

            if (matchesIgnored) {
                // In whitelist mode an explicitly listed id stays visible.
                if (listMode === MODE_WHITELIST && id && ids.includes(String(id))) return false;
                return true;
            }

            return false;
        }

        const filterPayload = data => {
            if (typeof data !== "string" || data.indexOf("activities") === -1) return data;

            let payload;
            try {
                payload = JSON.parse(data);
            } catch {
                return data;
            }

            // Op 3 is a presence update: this is the status Discord sends.
            if (!payload || payload.op !== 3 || !payload.d) return data;
            if (!Array.isArray(payload.d.activities)) return data;

            const all = payload.d.activities;
            const kept = all.filter(activity => !isIgnored(activity));
            if (kept.length === all.length) return data;

            payload.d.activities = kept;
            ctx.log("ignoreActivities: kept", kept.length, "of", all.length, "status activities");
            return JSON.stringify(payload);
        };

        if (typeof window === "undefined" || !window.WebSocket) {
            ctx.log("ignoreActivities: no WebSocket in this window, plugin off");
            return;
        }

        const socketProto = window.WebSocket.prototype;
        ctx.patch(socketProto, "send", {
            instead(args, original) {
                const [data, ...rest] = args;
                try {
                    return original(filterPayload(data), ...rest);
                } catch (error) {
                    ctx.log("ignoreActivities: send failed:", String(error));
                    return original(data, ...rest);
                }
            }
        });

        ctx.log("ignoreActivities ready: status updates are filtered");

        return () => {
            // ctx.patch restores WebSocket.prototype.send on stop.
        };
    }
};
