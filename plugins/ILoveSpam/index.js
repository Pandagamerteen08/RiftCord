"use strict";
/*
 * RiftCord port of Vencord's iLoveSpam plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord rewrites Discord's message component so a message that is marked
 * "likely spam" is drawn like any other message.
 *
 * RiftCord cannot rewrite that component. It removes the mark instead: the
 * message store hands out messages with the hidden bit cleared, so the same
 * component finds nothing to hide.
 */

// Discord's client-side "do not show this" bit for messages from likely
// spammers. Vencord compares against 1 << 30 as well.
const HIDDEN_BIT = 1 << 30;

module.exports = {
    name: "iLoveSpam",
    displayName: "ILoveSpam",
    description: "Shows messages that Discord marks as likely spam, instead of hiding them.",
    authors: ["botato", "Nyako", "RiftCord"],

    start(ctx) {
        // Messages whose bit was already cleared, so a second pass is cheap.
        const cleared = new WeakSet();
        let store = null;
        let warned = false;

        function clear(message) {
            if (!message || typeof message !== "object") return message;
            if (typeof message.flags !== "number") return message;
            if ((message.flags & HIDDEN_BIT) === 0) return message;
            if (cleared.has(message)) return message;

            try {
                message.flags = message.flags & ~HIDDEN_BIT;
                cleared.add(message);
            } catch {
                // A frozen message is fine to skip.
            }
            return message;
        }

        function clearAll(collection) {
            if (!collection) return collection;
            try {
                if (Array.isArray(collection._array)) {
                    for (const message of collection._array) clear(message);
                } else if (typeof collection.toArray === "function") {
                    for (const message of collection.toArray()) clear(message);
                } else if (Array.isArray(collection)) {
                    for (const message of collection) clear(message);
                }
            } catch {
                // Skip a collection that throws while read.
            }
            return collection;
        }

        const stop = ctx.waitFor(
            () => ctx.webpack.findByProps("getMessage", "getMessages"),
            found => {
                store = found;

                try {
                    ctx.patch(store, "getMessage", {
                        after(args, result) {
                            return clear(result);
                        }
                    });
                } catch (error) {
                    ctx.log("iLoveSpam: cannot patch getMessage:", String(error));
                }

                try {
                    ctx.patch(store, "getMessages", {
                        after(args, result) {
                            return clearAll(result);
                        }
                    });
                } catch (error) {
                    ctx.log("iLoveSpam: cannot patch getMessages:", String(error));
                }

                // Messages already in the store when the plugin starts.
                try {
                    for (const channelId of Object.keys(store.getAllChannelIds?.() || {})) {
                        clearAll(store.getMessages(channelId));
                    }
                } catch {
                    // Older builds have no getAllChannelIds. Nothing to do.
                }

                if (!warned) {
                    warned = true;
                    ctx.log("iLoveSpam ready: hidden spam messages are shown again");
                }
            },
            { interval: 500, timeout: 30_000 }
        );

        return () => stop();
    }
};
