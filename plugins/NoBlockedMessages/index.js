"use strict";
/*
 * RiftCord port of Vencord's NoBlockedMessages (GPL-3.0-or-later).
 *
 * Two halves, as in Vencord:
 *   1. The "N blocked messages" row is hidden.
 *   2. With ignoreMessages on, a message from a blocked (or ignored) user is
 *      dropped before Discord's stores see it, so it never reaches the chat.
 *
 * Vencord patches the store source. RiftCord filters on the Flux dispatcher,
 * one step earlier, and hides the collapsed row with CSS.
 *
 * RiftCord extras: `hideCountRow` (off leaves the "N blocked messages" row
 * alone), `logDropped` names each dropped author in the log, and
 * `RiftCord.noBlockedMessages.stats()` reports dropped and hidden rows.
 */

const HIDE_CLASS = "riftcord-nbm-hide";

module.exports = {
    name: "noBlockedMessages",
    displayName: "NoBlockedMessages",
    description: "Hides every message from a blocked user, and the collapsed count row too.",
    authors: ["rushii", "Samu", "jamesbt365", "RiftCord"],

    start(ctx) {
        const ignoreMessages = () => !!ctx.option("ignoreMessages", false);
        const applyToIgnored = () => !!ctx.option("applyToIgnoredUsers", true);
        const hideCountRow = () => !!ctx.option("hideCountRow", true);
        const logDropped = () => !!ctx.option("logDropped", false);
        let dropped = 0;
        let hiddenRows = 0;

        const relationships = () =>
            ctx.webpack.findByProps("isBlocked", "isIgnored") ||
            ctx.webpack.findByProps("isBlocked", "getRelationships");

        const isHiddenUser = userId => {
            if (!userId) return false;
            try {
                const store = relationships();
                if (!store) return false;
                if (store.isBlocked(userId)) return true;
                return applyToIgnored() && typeof store.isIgnored === "function" && store.isIgnored(userId);
            } catch (error) {
                ctx.log("noBlockedMessages: relation check failed:", String(error));
                return false;
            }
        };

        ctx.css(
            "noBlockedMessages",
            [
                `.${HIDE_CLASS}{display:none!important}`,
                ".riftcord-nbm-row{margin:2px 0;font-size:11px;color:#949ba4}",
                ".riftcord-nbm-row b{color:#dbdee1;font-weight:600}"
            ].join("")
        );

        // --- 1. Drop incoming messages before the stores read them -----------
        const stopDispatcher = ctx.waitFor(
            () => ctx.webpack.findByProps("dispatch", "subscribe", "register"),
            dispatcher => {
                try {
                    ctx.patch(dispatcher, "dispatch", {
                        before(args) {
                            const event = args[0];
                            if (!event || event.type !== "MESSAGE_CREATE") return;
                            if (!ignoreMessages()) return;
                            const message = event.message;
                            if (!message || !message.author) return;
                            if (!isHiddenUser(message.author.id)) return;
                            dropped++;
                            if (logDropped()) {
                                ctx.log(
                                    "noBlockedMessages: dropped a message from",
                                    message.author.id,
                                    "in",
                                    message.channel_id || "?"
                                );
                            }
                            // A defined return value stops the original call.
                            return true;
                        }
                    });
                    ctx.log("noBlockedMessages: message filter on");
                } catch (error) {
                    ctx.log("noBlockedMessages: cannot patch the dispatcher:", String(error));
                }
            },
            { interval: 250, timeout: 60_000 }
        );

        // --- 2. Hide the "N blocked messages" collapsed row ------------------
        const isCountRow = row => {
            if (!hideCountRow()) return false;
            const text = (row.textContent || "").toLowerCase();
            if (text.length > 200) return false;
            if (text.includes("blocked message")) return true;
            return applyToIgnored() && text.includes("ignored message");
        };

        const scan = root => {
            if (!root || !root.querySelectorAll) return;
            const rows = [];
            if (root.matches && root.matches('li[id^="chat-messages-"]')) rows.push(root);
            for (const row of root.querySelectorAll('li[id^="chat-messages-"]')) rows.push(row);

            for (const row of rows) {
                if (row.classList.contains(HIDE_CLASS)) continue;
                if (isCountRow(row)) {
                    row.classList.add(HIDE_CLASS);
                    hiddenRows++;
                }
            }
        };

        const observer = new MutationObserver(records => {
            for (const record of records) {
                for (const node of record.addedNodes) {
                    if (node.nodeType === 1) scan(node);
                }
            }
        });

        ctx.waitFor(
            () => document.body,
            body => {
                observer.observe(body, { childList: true, subtree: true });
                scan(body);
            },
            { interval: 200, timeout: 30_000 }
        );

        const bridge = (window.RiftCord = window.RiftCord || {});
        if (ctx.option("statsHelper", true)) {
            bridge.noBlockedMessages = {
                stats: () => ({ dropped, hiddenRows }),
                reset: () => {
                    dropped = 0;
                    hiddenRows = 0;
                }
            };
        }

        return () => {
            stopDispatcher();
            observer.disconnect();
            for (const row of document.querySelectorAll("." + HIDE_CLASS)) {
                row.classList.remove(HIDE_CLASS);
            }
            ctx.removeCss("noBlockedMessages");
            if (bridge.noBlockedMessages) delete bridge.noBlockedMessages;
        };
    }
};
