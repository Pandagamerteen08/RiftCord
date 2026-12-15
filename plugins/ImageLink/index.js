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
 *
 * RiftCord extras: `linkLabel` picks what the link text shows, `openInNewTab`
 * picks the tab, and a small Copy button next to the link copies the URL.
 */

const ONLY_LINK = /^\s*(<?https?:\/\/[^\s<>]+>?)\s*$/i;
const ROW = 'li[id^="chat-messages-"]';

module.exports = {
    name: "imageLink",
    displayName: "ImageLink",
    description: "Keeps the image link visible in a message that holds only that link.",
    authors: ["Kyuuhachi", "Sqaaakoi", "RiftCord"],

    start(ctx) {
        const linkLabel = String(ctx.option("linkLabel", "url") || "url");
        const openInNewTab = !!ctx.option("openInNewTab", true);
        const copyButton = !!ctx.option("copyButton", true);

        let store = null;
        const added = new Set();
        const timers = new Set();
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

        function labelFor(href) {
            if (linkLabel === "host") {
                try {
                    return new URL(href).host;
                } catch {
                    return href;
                }
            }
            return href;
        }

        function copyButtonFor(href) {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "riftcord-image-link-copy";
            button.textContent = "Copy";
            button.title = "Copy this link";
            button.addEventListener("click", event => {
                event.preventDefault();
                event.stopPropagation();
                const done = ok => {
                    button.textContent = ok ? "Copied" : "Copy failed";
                    const reset = setTimeout(() => {
                        timers.delete(reset);
                        button.textContent = "Copy";
                    }, 1200);
                    timers.add(reset);
                };
                try {
                    if (navigator.clipboard && navigator.clipboard.writeText) {
                        Promise.resolve(navigator.clipboard.writeText(href)).then(
                            () => done(true),
                            () => done(false)
                        );
                    } else {
                        done(false);
                    }
                } catch {
                    done(false);
                }
            });
            return button;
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
            anchor.textContent = labelFor(href);
            anchor.rel = "noreferrer noopener";
            anchor.target = openInNewTab ? "_blank" : "_self";
            line.appendChild(anchor);

            if (copyButton) line.appendChild(copyButtonFor(href));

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
            [
                ".riftcord-image-link{margin-top:2px;font-size:12px;line-height:16px;word-break:break-all}",
                ".riftcord-image-link-copy{margin-left:6px;font-size:11px;padding:0 5px;border-radius:3px;",
                "border:1px solid var(--background-modifier-accent);background:transparent;",
                "color:var(--text-muted);cursor:pointer}"
            ].join("")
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
            for (const reset of timers) clearTimeout(reset);
            timers.clear();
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
