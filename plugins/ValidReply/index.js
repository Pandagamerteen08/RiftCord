"use strict";
/*
 * RiftCord port of Vencord's ValidReply plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord patches the reply quote component so a hover fetches the replied
 * message and puts it into Discord's ReferencedMessageStore.
 *
 * RiftCord cannot rewrite that component. Instead it listens for the hover on
 * the reply block, reads the ids from the reply link, fetches the same message
 * with Discord's own REST module, and fills the reply store. A message that is
 * really gone is marked as deleted, so Discord stops asking for it.
 */

const LOADED = 0;
const DELETED = 2;
const CACHE_LIMIT = 500;
const REPLY_BLOCK = '[class*="repliedMessage"]';

module.exports = {
    name: "validReply",
    displayName: "ValidReply",
    description: "Fetches a replied message when you hover the reply, so it stops saying it could not be loaded.",
    authors: ["newwares", "RiftCord"],

    start(ctx) {
        // message id -> true. One request per reply, ever.
        const asked = new Set();
        // message id -> true while a request is in flight.
        const fetching = new Set();

        let rest = null;
        let dispatcher = null;
        let replyStore = null;

        const stopWait = ctx.waitFor(
            () => ctx.webpack.findByProps("get", "post", "put"),
            module => {
                rest = module;
                resolveStores();
            },
            { interval: 500 }
        );

        function resolveStores() {
            if (!dispatcher) {
                dispatcher = ctx.webpack.findByProps("dispatch", "subscribe", "register") || null;
            }
            if (!replyStore) {
                replyStore = findReplyStore();
            }
        }

        /** Vencord reaches this store by name; here it is found by its map. */
        function findReplyStore() {
            return (
                ctx.webpack.find(
                    module =>
                        module &&
                        typeof module.get === "function" &&
                        typeof module.set === "function" &&
                        module._channelCaches instanceof Map
                ) || null
            );
        }

        /** Read channel and message id from a reply link. */
        function replyIds(block) {
            const links = block.querySelectorAll('a[href*="/channels/"]');
            for (const link of links) {
                const href = link.getAttribute("href") || "";
                const parts = href.split("?")[0].split("/").filter(Boolean);
                if (parts.length < 3) continue;
                const messageId = parts[parts.length - 1];
                const channelId = parts[parts.length - 2];
                if (!/^\d{5,}$/.test(messageId) || !/^\d{5,}$/.test(channelId)) continue;
                return { channelId, messageId };
            }
            return null;
        }

        function mark(channelId, messageId, state, message) {
            const store = replyStore || findReplyStore();
            if (store) {
                replyStore = store;
                try {
                    store.set(channelId, messageId, message ? { state, message } : { state });
                    return;
                } catch (error) {
                    ctx.log("validReply: store write failed:", String(error));
                }
            }
            // No store: at least tell Discord the message changed.
            if (dispatcher) {
                try {
                    if (message) {
                        dispatcher.dispatch({ type: "MESSAGE_UPDATE", message });
                    } else {
                        dispatcher.dispatch({ type: "MESSAGE_DELETE", channelId, message: messageId });
                    }
                } catch (error) {
                    ctx.log("validReply: dispatch failed:", String(error));
                }
            }
        }

        async function fetchReply(channelId, messageId) {
            if (!rest) rest = ctx.webpack.findByProps("get", "post", "put");
            if (!rest || fetching.has(messageId) || asked.has(messageId)) return;

            fetching.add(messageId);
            try {
                const response = await rest.get({
                    url: "/channels/" + channelId + "/messages",
                    query: { limit: 1, around: messageId },
                    retries: 2
                });
                const body = (response && (response.body || response)) || [];
                const message = Array.isArray(body) ? body[0] : null;

                if (message && message.id === messageId) {
                    mark(message.channel_id || channelId, messageId, LOADED, message);
                    ctx.log("validReply: loaded reply", messageId);
                } else {
                    mark(channelId, messageId, DELETED, null);
                    ctx.log("validReply: reply is gone", messageId);
                }

                asked.add(messageId);
                if (asked.size > CACHE_LIMIT) asked.delete(asked.values().next().value);
            } catch (error) {
                ctx.log("validReply: fetch failed:", String(error));
            } finally {
                fetching.delete(messageId);
            }
        }

        const onOver = event => {
            const target = event.target;
            if (!target || typeof target.closest !== "function") return;

            const block = target.closest(REPLY_BLOCK);
            if (!block) return;

            const ids = replyIds(block);
            if (!ids) return;
            if (asked.has(ids.messageId) || fetching.has(ids.messageId)) return;

            fetchReply(ids.channelId, ids.messageId);
        };

        document.addEventListener("mouseover", onOver, true);
        if (!rest) {
            ctx.log("validReply: waiting for Discord's REST module");
        }

        return () => {
            stopWait();
            document.removeEventListener("mouseover", onOver, true);
        };
    }
};
