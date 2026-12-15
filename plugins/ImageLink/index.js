"use strict";
/*
 * RiftCord port of Vencord's ImageLink plugin.
 * Original: Vencord (Kyuuhachi, Sqaaakoi), GPL-3.0-or-later.
 * This file is GPL-3.0-or-later.
 *
 * Vencord stops Discord from treating "a message that is only an image link"
 * as a picture-only message, so the link text stays.
 *
 * RiftCord cannot rewrite that component. It reads the message text from
 * Discord's own message store and puts the link back under the picture when
 * Discord dropped it.
 */

const ONLY_LINK = /^\s*(<?https?:\/\/[^\s<>]+>?)\s*$/i;
const ROW = 'li[id^="chat-messages-"]';

module.exports = {
    name: "imageLink",
    displayName: "ImageLink",
    description: "Keeps the image link visible in a message that holds only that link.",
    authors: ["Kyuuhachi", "Sqaaakoi", "RiftCord"],

    start(ctx) {
        let store = null;
        const added = new Set();
        let timer = null;

        function rowIds(row) {
            const match = /^chat-messages-(\d+)-(\d+)$/.exec(row.id || "");
            return match ? { channelId: match[1], messageId: match[2], bare: match[1] } : null;
        }

        function visibleIn(row, href) {
            for (const anchor of row.querySelectorAll("a[href]")) {
                if (anchor.getAttribute("href") === href && anchor.textContent.trim()) return true;
            }
            return false;
        }

        function handleRow(row) {
            if (!store || !row || row.dataset.riftcordImageLink) return;
            const ids = rowIds(row);
            if (!ids) return;

            let message;
            try {
                message = store.getMessage(ids.channelId, ids.messageId);
            } catch {
                return;
            }
            if (!message || typeof message.content !== "string") return;

            const match = ONLY_LINK.exec(message.content);
            if (!match) return;

            const href = match[1].replace(/^<|>$/g, "");
            if (visibleIn(row, href)) return;

            // The message has a picture and no readable text: add the link.
            const content = row.querySelector('[id^="message-content-"]');
            if (!content) return;

            const line = document.createElement("div");
            line.className = "riftcord-image-link";
            const anchor = document.createElement("a");
            anchor.href = href;
            anchor.textContent = href;
            anchor.rel = "noreferrer noopener";
            anchor.target = "_blank";
            line.appendChild(anchor);
            content.appendChild(line);
            row.dataset.riftcordImageLink = "1";
            added.add(line);
        }

        function scan() {
            const chat = document.querySelector('div[class*="messagesWrapper"]') || document.body;
            if (!chat) return;
            for (const row of chat.querySelectorAll(ROW)) handleRow(row);
        }

        ctx.css(
            "imageLink",
            ".riftcord-image-link{margin-top:2px;font-size:12px;line-height:16px;word-break:break-all}"
        );

        const stop = ctx.waitFor(
            () => ctx.webpack.findByProps("getMessage", "getMessages"),
            found => {
                store = found;
                scan();
                timer = setInterval(scan, 1500);
                ctx.log("imageLink ready");
            },
            { interval: 500, timeout: 30_000 }
        );

        return () => {
            stop();
            if (timer) clearInterval(timer);
            for (const line of added) {
                try {
                    const row = line.closest(ROW);
                    line.remove();
                    if (row) delete row.dataset.riftcordImageLink;
                } catch {
                    // Already gone.
                }
            }
            added.clear();
            ctx.removeCss("imageLink");
        };
    }
};
