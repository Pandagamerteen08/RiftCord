"use strict";
// Port of Vencord's NoUnblockToJump (GPL-3.0-or-later). RiftCord is under the
// same licence.
//
// Vencord makes Discord's jump handler answer "allowed" before it asks the
// block check. RiftCord cannot rewrite that code, so this port makes the block
// check itself answer no: jumping to a blocked or ignored user's message then
// works without unblocking anyone.
//
// RiftCord extra: `markBlockedMessages` (off by default) adds a small tag with
// the text from `tagText` next to messages from blocked users, so a jump is
// easy to spot. The tag, the observer and its style are removed on stop.
//
// This changes only what this client shows. Nothing is sent to Discord, and the
// block itself is never removed.

module.exports = {
    name: "noUnblockToJump",
    displayName: "NoUnblockToJump",
    description: "Jumps to messages from blocked or ignored users without unblocking them.",
    authors: ["Rini", "RiftCord"],

    start(ctx) {
        const patched = [];
        let observer = null;

        const markBlocked = () => !!ctx.option("markBlockedMessages", false);
        const tagText = () =>
            String(ctx.option("tagText", "blocked - jump allowed") || "blocked - jump allowed");

        const relationships = () => ctx.webpack.findByProps("isBlocked", "getRelationship") || null;
        const messageStore = () => ctx.webpack.findByProps("getMessage", "getMessages") || null;

        function rowIds(row) {
            const match = /^chat-messages-(\d+)-(\d+)$/.exec(row.id || "");
            return match ? { channelId: match[1], messageId: match[2] } : null;
        }

        function decorate(row) {
            try {
                if (!markBlocked()) return;
                const ids = rowIds(row);
                if (!ids) return;
                const store = messageStore();
                const rel = relationships();
                if (!store || !rel) return;

                let message = null;
                try {
                    message = store.getMessage(ids.channelId, ids.messageId);
                } catch {
                    message = null;
                }
                if (!message || !message.author) return;

                let blocked = false;
                try {
                    blocked = !!rel.isBlocked(message.author.id);
                } catch {
                    blocked = false;
                }
                if (!blocked) return;
                if (row.querySelector(".riftcord-nuj-tag")) return;

                const tag = document.createElement("span");
                tag.className = "riftcord-nuj-tag";
                tag.textContent = tagText();
                row.appendChild(tag);
            } catch (error) {
                ctx.log("noUnblockToJump: mark failed:", String(error));
            }
        }

        function scan() {
            if (!markBlocked()) return;
            for (const row of document.querySelectorAll('li[id^="chat-messages-"]')) decorate(row);
        }

        ctx.css(
            "noUnblockToJump",
            [
                ".riftcord-nuj-tag{margin-left:6px;font-size:10px;font-weight:700;letter-spacing:.3px;",
                "text-transform:uppercase;color:#f0b232;border:1px solid rgba(240,178,50,.45);",
                "border-radius:4px;padding:0 4px;vertical-align:middle}"
            ].join("")
        );

        const stop = ctx.waitFor(
            () => {
                const byProps = ctx.webpack.findByProps("isBlockedForMessage");
                if (byProps) return byProps;
                // Some builds keep the check on a store that is found by name.
                return ctx.webpack.find(
                    exports =>
                        exports &&
                        (typeof exports === "object" || typeof exports === "function") &&
                        typeof exports.isBlockedForMessage === "function" &&
                        typeof exports.isBlockedOrIgnoredForMessage === "function"
                );
            },
            target => {
                const names = ["isBlockedForMessage"];
                if (typeof target.isBlockedOrIgnoredForMessage === "function") {
                    names.push("isBlockedOrIgnoredForMessage");
                }

                for (const name of names) {
                    try {
                        ctx.patch(target, name, { instead: () => false });
                        patched.push(name);
                    } catch (error) {
                        ctx.log("noUnblockToJump: cannot patch", name + ":", String(error));
                    }
                }

                if (typeof MutationObserver === "function") {
                    observer = new MutationObserver(records => {
                        for (const record of records) {
                            for (const node of record.addedNodes) {
                                if (!node || node.nodeType !== 1) continue;
                                if (node.matches && node.matches('li[id^="chat-messages-"]')) {
                                    decorate(node);
                                } else if (node.querySelectorAll) {
                                    for (const row of node.querySelectorAll('li[id^="chat-messages-"]')) {
                                        decorate(row);
                                    }
                                }
                            }
                        }
                    });
                    observer.observe(document.body || document.documentElement, {
                        childList: true,
                        subtree: true
                    });
                    scan();
                }

                ctx.log("noUnblockToJump ready:", names.join(", "));
            },
            {
                interval: 500,
                onTimeout: () =>
                    ctx.log(
                        "noUnblockToJump: the block check was not found, so the jump still asks you to unblock"
                    )
            }
        );

        return () => {
            stop();
            if (observer) observer.disconnect();
            observer = null;
            patched.length = 0;
            ctx.removeCss("noUnblockToJump");
        };
    }
};
