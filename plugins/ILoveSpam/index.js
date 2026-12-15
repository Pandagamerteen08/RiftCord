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
 *
 * RiftCord extras (not in Vencord):
 *   options: `showTag` (a small tag under a message that was un-hidden),
 *            `tagText` (the words in that tag) and `logEvery` (write a log
 *            line every N un-hidden messages; 0 = never).
 *   behaviour: `RiftCord.iLoveSpam.stats()` in the console tells how many
 *            messages were un-hidden since the plugin started.
 */

// Discord's client-side "do not show this" bit for messages from likely
// spammers. Vencord compares against 1 << 30 as well.
const HIDDEN_BIT = 1 << 30;
const ROW = 'li[id^="chat-messages-"]';

module.exports = {
    name: "iLoveSpam",
    displayName: "ILoveSpam",
    description: "Shows messages that Discord marks as likely spam, instead of hiding them.",
    authors: ["botato", "Nyako", "RiftCord"],

    start(ctx) {
        // Messages whose bit was already cleared, so a second pass is cheap.
        const cleared = new WeakSet();
        // Ids of the messages this run un-hid, used by the tag and the stats.
        const clearedIds = new Set();
        const pending = new Set();
        let store = null;
        let warned = false;
        let count = 0;
        let flushTimer = null;

        ctx.css(
            "iLoveSpam",
            [
                ".riftcord-spam-tag{display:inline-block;margin-left:6px;padding:0 5px;",
                "font-size:10px;line-height:15px;border-radius:4px;vertical-align:middle;",
                "color:#b5bac1;border:1px solid rgba(181,186,193,.35);",
                "text-transform:none;letter-spacing:.02em;user-select:none}"
            ].join("")
        );

        function clear(message) {
            if (!message || typeof message !== "object") return message;
            if (typeof message.flags !== "number") return message;
            if ((message.flags & HIDDEN_BIT) === 0) return message;
            if (cleared.has(message)) return message;

            try {
                message.flags = message.flags & ~HIDDEN_BIT;
                cleared.add(message);
                count++;
                if (message.id) {
                    clearedIds.add(String(message.id));
                    scheduleTags();
                }
                const every = Number(ctx.option("logEvery", 0));
                if (Number.isFinite(every) && every > 0 && count % every === 0) {
                    ctx.log("iLoveSpam: un-hidden", count, "messages so far");
                }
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

        // --- Extra: tag the messages this run un-hid -----------------------

        function rowMessageId(row) {
            const match = /^chat-messages-(\d+)-(\d+)$/.exec(row.id || "");
            return match ? match[2] : null;
        }

        function tagRow(row) {
            const id = rowMessageId(row);
            if (!id) return;
            const isCleared = clearedIds.has(id);
            if (!isCleared) return;

            row.classList.add("riftcord-spam-cleared");
            if (ctx.option("showTag", true) === false) return;
            if (row.querySelector(".riftcord-spam-tag")) return;

            const tag = document.createElement("span");
            tag.className = "riftcord-spam-tag";
            tag.textContent = String(ctx.option("tagText", "spam filter off") || "spam filter off");
            tag.title = "RiftCord showed this message; Discord marked it as likely spam";
            row.appendChild(tag);
        }

        function scheduleTags() {
            if (flushTimer) return;
            flushTimer = setTimeout(() => {
                flushTimer = null;
                const rows = pending;
                pending.clear();
                for (const row of rows) {
                    try {
                        tagRow(row);
                    } catch (error) {
                        ctx.log("iLoveSpam: tag failed:", String(error));
                    }
                }
            }, 200);
        }

        const observer = new MutationObserver(records => {
            for (const record of records) {
                for (const node of record.addedNodes) {
                    if (node.nodeType !== 1) continue;
                    if (node.matches && node.matches(ROW)) pending.add(node);
                    if (node.querySelectorAll) {
                        for (const row of node.querySelectorAll(ROW)) pending.add(row);
                    }
                }
            }
            if (pending.size) scheduleTags();
        });

        observer.observe(document.body || document.documentElement, { childList: true, subtree: true });
        for (const row of document.querySelectorAll(ROW)) pending.add(row);
        scheduleTags();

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

        // Extra: a console helper with the numbers.
        const root = typeof window === "object" ? window : null;
        if (root) {
            if (!root.RiftCord) root.RiftCord = {};
            root.RiftCord.iLoveSpam = {
                stats: () => ({ cleared: clearedIds.size, checks: count })
            };
        }

        return () => {
            stop();
            observer.disconnect();
            if (flushTimer) clearTimeout(flushTimer);
            pending.clear();
            for (const row of document.querySelectorAll(ROW)) {
                row.classList.remove("riftcord-spam-cleared");
                for (const tag of row.querySelectorAll(".riftcord-spam-tag")) tag.remove();
            }
            ctx.removeCss("iLoveSpam");
            if (root && root.RiftCord) delete root.RiftCord.iLoveSpam;
        };
    }
};
