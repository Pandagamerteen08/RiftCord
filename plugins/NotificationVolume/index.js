"use strict";
/*
 * RiftCord port of Vencord's NotificationVolume plugin.
 * Original: Vencord (Devs.philipbry), GPL-3.0-or-later.
 * This file is GPL-3.0-or-later.
 *
 * Vencord rewrites Discord's audio code with a regular expression so the
 * notification volume multiplies the output volume. RiftCord cannot rewrite
 * source, so it does the same thing one level down: the sound player's own
 * volume getter gets the multiplier, and voice is a different player, so voice
 * volume is untouched.
 *
 * RiftCord extras: `quietStart` and `quietEnd` ("HH:MM", empty = off) mute
 * notifications inside that time window, even across midnight; `logVolume`
 * writes one log line when a player is scaled. All three default to off.
 */

/** Find Discord's sound player: a class or object with play() and ensureAudio(). */
function findSoundPlayer(ctx) {
    const modules = ctx.webpack.modules();
    for (const id of Object.keys(modules)) {
        const exports = modules[id] && modules[id].exports;
        if (!exports) continue;

        for (const candidate of [exports, exports.default]) {
            if (candidate === null || candidate === undefined) continue;

            if (
                typeof candidate === "function" &&
                candidate.prototype &&
                typeof candidate.prototype.play === "function" &&
                typeof candidate.prototype.ensureAudio === "function"
            ) {
                return candidate.prototype;
            }

            if (
                typeof candidate === "object" &&
                typeof candidate.play === "function" &&
                typeof candidate.ensureAudio === "function"
            ) {
                return candidate;
            }
        }
    }
    return null;
}

module.exports = {
    name: "notificationVolume",
    displayName: "NotificationVolume",
    description: "Sets a separate volume for notifications and in-app sounds.",
    authors: ["philipbry", "RiftCord"],

    start(ctx) {
        const scaled = [];
        let player = null;

        const toMinutes = text => {
            const match = /^(\d{1,2}):(\d{2})$/.exec(String(text || "").trim());
            if (!match) return null;
            const hours = Number(match[1]);
            const minutes = Number(match[2]);
            if (hours > 23 || minutes > 59) return null;
            return hours * 60 + minutes;
        };

        /** True inside the quiet window. An empty or bad time means off. */
        const inQuietHours = () => {
            const start = toMinutes(ctx.option("quietStart", ""));
            const end = toMinutes(ctx.option("quietEnd", ""));
            if (start === null || end === null || start === end) return false;
            const now = new Date();
            const mins = now.getHours() * 60 + now.getMinutes();
            return start < end ? mins >= start && mins < end : mins >= start || mins < end;
        };

        const volume = () => {
            if (inQuietHours()) return 0;
            const value = Number(ctx.option("notificationVolume", 100));
            if (!Number.isFinite(value)) return 1;
            return Math.min(Math.max(value, 0), 100) / 100;
        };

        // Wrap the sound player's volume getter once per engine instance.
        function scaleEngine(engine) {
            if (!engine || typeof engine.getOutputVolume !== "function") return;
            if (scaled.some(entry => entry.engine === engine)) return;

            const original = engine.getOutputVolume;
            engine.getOutputVolume = function getOutputVolume(...args) {
                const base = original.apply(this, args);
                return base * volume();
            };
            scaled.push({ engine, original });
            if (ctx.option("logVolume", false)) {
                ctx.log("notificationVolume: player scaled to", Math.round(volume() * 100) + "%");
            }
        }

        const stop = ctx.waitFor(
            () => findSoundPlayer(ctx),
            found => {
                player = found;
                try {
                    ctx.patch(player, "play", {
                        before() {
                            // "this" is the player instance that is about to play.
                            scaleEngine(this.mediaEngine);
                        }
                    });
                } catch (error) {
                    ctx.log("notificationVolume: cannot patch the sound player:", String(error));
                    player = null;
                    return;
                }
                ctx.log("notificationVolume ready, notifications at " + Math.round(volume() * 100) + "%");
            },
            {
                interval: 500,
                onTimeout: () => ctx.log("notificationVolume: Discord sound player not found, volume not changed")
            }
        );

        return () => {
            stop();
            for (const entry of scaled.reverse()) {
                try {
                    entry.engine.getOutputVolume = entry.original;
                } catch (error) {
                    ctx.log("notificationVolume: restore failed:", String(error));
                }
            }
            scaled.length = 0;
        };
    }
};
