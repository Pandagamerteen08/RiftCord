"use strict";
/*
 * RiftCord port of Vencord's DontRoundMyTimestamps.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Discord shows relative times with the moment library. Vencord sets its
 * rounding to floor; RiftCord calls the same moment function on Discord's own
 * module and puts plain rounding back when the plugin stops.
 */

module.exports = {
    name: "dontRoundMyTimestamps",
    displayName: "DontRoundMyTimestamps",
    description: "Always rounds relative times down, so 7.6y shows as 7y and not 8y.",
    authors: ["Lexi", "RiftCord"],

    start(ctx) {
        let applied = false;

        const stopWait = ctx.waitFor(
            () => ctx.webpack.findByProps("relativeTimeRounding"),
            moment => {
                if (typeof moment.relativeTimeRounding !== "function") {
                    ctx.log("dontRoundMyTimestamps: no rounding function, plugin off");
                    return;
                }
                try {
                    moment.relativeTimeRounding(Math.floor);
                    applied = true;
                    ctx.log("dontRoundMyTimestamps: rounding down");
                } catch (error) {
                    ctx.log("dontRoundMyTimestamps failed:", String(error));
                }
            },
            {
                interval: 500,
                onTimeout: () => ctx.log("dontRoundMyTimestamps: moment not found, plugin stays off")
            }
        );

        return () => {
            stopWait();
            if (!applied) return;
            const moment = ctx.webpack.findByProps("relativeTimeRounding");
            try {
                if (moment) moment.relativeTimeRounding(Math.round);
            } catch {
                // Discord is closing. The default returns on the next start.
            }
            ctx.log("dontRoundMyTimestamps: rounding back to nearest");
        };
    }
};
