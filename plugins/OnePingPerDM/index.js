"use strict";
/*
 * RiftCord port of Vencord's OnePingPerDM plugin.
 * Original: Vencord (Devs.ProffDea), GPL-3.0-or-later.
 * This file is GPL-3.0-or-later.
 *
 * Vencord rewrites Discord's notification code so the sound is dropped unless
 * the message is the oldest unread one in that DM. RiftCord leaves the code
 * alone and mutes the sound player for a short window when such a message
 * arrives. Voice and call sounds are separate players, so they stay audible.
 *
 * RiftCord extras: `windowMs` sets how long the mute lasts (2500 ms by
 * default); `resetOnAck` (on by default) lifts the mute at once when Discord
 * marks that channel read; `logSkips` (on by default) writes one log line per
 * skipped ping.
 */

const DM = 1;
const GROUP_DM = 3;
const DEFAULT_WINDOW_MS = 2500;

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
    name: "onePingPerDM",
    displayName: "OnePingPerDM",
    description: "Gives one audio ping per DM until you read the messages. Mentions can still ping.",
    authors: ["ProffDea", "RiftCord"],

    start(ctx) {
        let suppressUntil = 0;
        const muted = [];

        const channels = () => ctx.webpack.findByProps("getChannel", "getChannels") || null;
        const readState = () => ctx.webpack.findByProps("getOldestUnreadMessageId", "hasUnread") || null;
        const users = () => ctx.webpack.findByProps("getCurrentUser", "getUser") || null;

        function muteEngine(engine) {
            if (!engine || typeof engine.getOutputVolume !== "function") return;
            if (muted.some(entry => entry.engine === engine)) return;

            const original = engine.getOutputVolume;
            engine.getOutputVolume = function getOutputVolume(...args) {
                if (Date.now() < suppressUntil) return 0;
                return original.apply(this, args);
            };
            muted.push({ engine, original });
        }

        const windowMs = () => {
            const value = Number(ctx.option("windowMs", DEFAULT_WINDOW_MS));
            return Number.isFinite(value) && value >= 100 ? Math.min(value, 60_000) : DEFAULT_WINDOW_MS;
        };

        function affected(channelType) {
            const mode = String(ctx.option("channelToAffect", "both_dms"));
            if (channelType !== DM && channelType !== GROUP_DM) return false;
            if (mode === "user_dm") return channelType === DM;
            if (mode === "group_dm") return channelType === GROUP_DM;
            return true;
        }

        /** True when this message should still make a sound. */
        function shouldPing(message) {
            if (!message || !message.channel_id) return true;

            const channelStore = channels();
            const readStore = readState();
            const userStore = users();
            if (!channelStore || !readStore) return true;

            let channel = null;
            try {
                channel = channelStore.getChannel(message.channel_id);
            } catch {
                channel = null;
            }
            if (!channel || !affected(channel.type)) return true;

            if (ctx.option("allowMentions", false) && Array.isArray(message.mentions)) {
                let myId = null;
                try {
                    const me = userStore && userStore.getCurrentUser();
                    myId = me && me.id;
                } catch {
                    myId = null;
                }
                if (myId && message.mentions.some(user => user && user.id === myId)) return true;
            }

            if (ctx.option("allowEveryone", false) && message.mention_everyone) return true;

            try {
                return readStore.getOldestUnreadMessageId(message.channel_id) === message.id;
            } catch {
                return true;
            }
        }

        const stopPlayer = ctx.waitFor(
            () => findSoundPlayer(ctx),
            player => {
                try {
                    ctx.patch(player, "play", {
                        before() {
                            muteEngine(this && this.mediaEngine);
                        }
                    });
                } catch (error) {
                    ctx.log("onePingPerDM: cannot patch the sound player:", String(error));
                }
            },
            {
                interval: 500,
                onTimeout: () => ctx.log("onePingPerDM: Discord sound player not found, plugin does nothing")
            }
        );

        let unsubscribe = null;
        let unsubscribeAck = null;

        const stopDispatcher = ctx.waitFor(
            () => ctx.webpack.findByProps("dispatch", "subscribe", "register"),
            flux => {
                try {
                    unsubscribe = flux.subscribe("MESSAGE_CREATE", event => {
                        const message = event && event.message;
                        if (!message) return;
                        if (shouldPing(message)) return;

                        suppressUntil = Date.now() + windowMs();
                        if (ctx.option("logSkips", true)) {
                            ctx.log("onePingPerDM: sound skipped in channel", message.channel_id);
                        }
                    });

                    // Reading the DM lifts the mute right away, if asked for.
                    unsubscribeAck = flux.subscribe("MESSAGE_ACK", event => {
                        if (!ctx.option("resetOnAck", true)) return;
                        if (!event || !event.channelId) return;
                        suppressUntil = 0;
                    });
                } catch (error) {
                    ctx.log("onePingPerDM: cannot subscribe:", String(error));
                }
            },
            { interval: 500 }
        );

        return () => {
            stopPlayer();
            stopDispatcher();
            for (const off of [unsubscribe, unsubscribeAck]) {
                if (typeof off !== "function") continue;
                try {
                    off();
                } catch {
                    // The dispatcher may already be gone.
                }
            }
            for (const entry of muted.reverse()) {
                try {
                    entry.engine.getOutputVolume = entry.original;
                } catch (error) {
                    ctx.log("onePingPerDM: restore failed:", String(error));
                }
            }
            muted.length = 0;
            suppressUntil = 0;
        };
    }
};
