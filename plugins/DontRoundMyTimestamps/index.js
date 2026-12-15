"use strict";
/*
 * RiftCord port of Vencord's DontRoundMyTimestamps.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Discord shows relative times with the moment library. Vencord sets its
 * rounding to floor; RiftCord calls the same moment function on Discord's own
 * module and puts plain rounding back when the plugin stops.
 *
 * Extra over Vencord: `rounding` chooses floor (default), ceil or trunc;
 * `keepApplied` watches for Discord replacing the moment module and applies the
 * setting again; `logChange` writes one line each time it is applied. New
 * behaviour: `RiftCord.dontRoundMyTimestamps.current()` names the rounding in
 * use. Every default keeps the old behaviour.
 */

const ROUNDING = {
    floor: Math.floor,
    ceil: Math.ceil,
    trunc: Math.trunc
};

module.exports = {
    name: "dontRoundMyTimestamps",
    displayName: "DontRoundMyTimestamps",
    description: "Always rounds relative times down, so 7.6y shows as 7y and not 8y.",
    authors: ["Lexi", "RiftCord"],

    start(ctx) {
        const chosenName = String(ctx.option("rounding", "floor")).toLowerCase();
        const chosen = ROUNDING[chosenName] || Math.floor;
        const keepApplied = !!ctx.option("keepApplied", true);
        const logChange = !!ctx.option("logChange", false);

        let applied = false;
        let lastModule = null;
        let watchTimer = null;
        const steps = [];

        function apply(moment) {
            try {
                moment.relativeTimeRounding(chosen);
                applied = true;
                lastModule = moment;
                if (logChange) ctx.log("dontRoundMyTimestamps: rounding set to", chosenName, "step", steps.length + 1);
                return true;
            } catch (error) {
                ctx.log("dontRoundMyTimestamps failed:", String(error));
                return false;
            }
        }

        // New behaviour: a console helper that says what is in use.
        if (typeof window !== "undefined") {
            window.RiftCord = window.RiftCord || {};
            window.RiftCord.dontRoundMyTimestamps = {
                current: () => (applied ? chosenName : "discord default"),
                applied: () => steps.length
            };
        }

        const stopWait = ctx.waitFor(
            () => ctx.webpack.findByProps("relativeTimeRounding"),
            moment => {
                if (typeof moment.relativeTimeRounding !== "function") {
                    ctx.log("dontRoundMyTimestamps: no rounding function, plugin off");
                    return;
                }
                if (apply(moment)) steps.push(chosenName);
                ctx.log("dontRoundMyTimestamps: rounding", chosenName);

                // Discord can hand out a new moment module after a reload. Look
                // once in a while and set the rounding again if it was lost.
                if (keepApplied && !watchTimer) {
                    watchTimer = setInterval(() => {
                        const now = ctx.webpack.findByProps("relativeTimeRounding");
                        if (!now || typeof now.relativeTimeRounding !== "function") return;
                        if (now === lastModule && applied) return;
                        if (apply(now)) steps.push(chosenName);
                    }, 5000);
                }
            },
            {
                interval: 500,
                onTimeout: () => ctx.log("dontRoundMyTimestamps: moment not found, plugin stays off")
            }
        );

        return () => {
            stopWait();
            if (watchTimer) {
                clearInterval(watchTimer);
                watchTimer = null;
            }
            if (applied) {
                const moment = ctx.webpack.findByProps("relativeTimeRounding");
                try {
                    if (moment) moment.relativeTimeRounding(Math.round);
                } catch {
                    // Discord is closing. The default returns on the next start.
                }
            }
            if (typeof window !== "undefined" && window.RiftCord) {
                delete window.RiftCord.dontRoundMyTimestamps;
            }
            ctx.log("dontRoundMyTimestamps: rounding back to nearest");
        };
    }
};
