"use strict";
/*
 * RiftCord port of Vencord's CopyEmojiMarkdown plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord adds "Copy Emoji Markdown" to the emoji picker's right-click menu. A
 * menu item needs Discord's menu module, so RiftCord listens for the right-click
 * itself: inside the emoji picker a right-click copies at once, and on an emoji
 * anywhere else Alt+right-click copies. The markdown is built the same way.
 */

const CDN = /\/emojis\/(\d+)\.(gif|webp|png|avif)/i;
const PICKER = '[class*="emojiPicker"], [class*="expressionPicker"], [class*="EmojiPicker"]';

module.exports = {
    name: "copyEmojiMarkdown",
    displayName: "CopyEmojiMarkdown",
    description: "Copies an emoji as markdown, such as <:cat:123>. Right-click in the picker, or Alt+right-click.",
    authors: ["HappyEnderman", "Vishnya", "RiftCord"],

    start(ctx) {
        function copy(text) {
            try {
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
                } else {
                    fallbackCopy(text);
                }
                ctx.log("copyEmojiMarkdown: copied", text);
            } catch (error) {
                ctx.log("copyEmojiMarkdown: copy failed:", String(error));
            }
        }

        function fallbackCopy(text) {
            const area = document.createElement("textarea");
            area.value = text;
            area.style.position = "fixed";
            area.style.opacity = "0";
            document.body.appendChild(area);
            area.select();
            try {
                document.execCommand("copy");
            } catch {
                ctx.log("copyEmojiMarkdown: the clipboard is not available");
            }
            area.remove();
        }

        /**
         * Build the markdown. Discord's emoji image carries the id in the URL and
         * the name in the alt, which is the same data Vencord reads from the
         * picker element.
         */
        function markdownFor(image) {
            const src = image.currentSrc || image.src || "";
            const animated = /\.gif($|\?)/i.test(src) || /[?&]animated=true/i.test(src);
            const name =
                (image.alt || image.getAttribute("aria-label") || "").replace(/^:|:$/g, "").trim() || "emoji";

            const fromUrl = CDN.exec(src);
            if (fromUrl) {
                const prefix = animated ? "a" : "";
                return `<${prefix}:${name.replace(/~\d+$/, "")}:${fromUrl[1]}>`;
            }

            // A unicode emoji: an image with no id, or a text character.
            const unicode = image.textContent ? image.textContent.trim() : "";
            if (unicode) return unicode;
            return null;
        }

        function onContextMenu(event) {
            const target = event.target;
            if (!target || typeof target.closest !== "function") return;

            const image = target.closest("img");
            if (!image) return;

            const inPicker = !!target.closest(PICKER);
            const emojiLike = !!image.closest('[class*="emoji"], [class*="emojiButton"], [class*="expression"]');
            if (!inPicker && !emojiLike && !event.altKey) return;
            if (!inPicker && !event.altKey) return;

            const copyUnicode = !!ctx.option("copyUnicode", true);
            let text = markdownFor(image);

            // For a default emoji, Vencord copies the raw character.
            if (text && !/^<a?:/.test(text) && !copyUnicode) {
                const name = (image.alt || "").replace(/^:|:$/g, "");
                if (name) text = ":" + name + ":";
            }

            if (!text) return;

            event.preventDefault();
            event.stopPropagation();
            copy(text);
        }

        // Capture phase, so the copy wins before Discord opens its own menu.
        document.addEventListener("contextmenu", onContextMenu, true);
        return () => document.removeEventListener("contextmenu", onContextMenu, true);
    }
};
