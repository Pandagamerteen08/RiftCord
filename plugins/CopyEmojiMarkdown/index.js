"use strict";
/*
 * RiftCord port of Vencord's CopyEmojiMarkdown plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord adds "Copy Emoji Markdown" to the emoji picker's right-click menu. A
 * menu item needs Discord's menu module, so RiftCord listens for the right-click
 * itself: inside the emoji picker a right-click copies at once, and on an emoji
 * anywhere else Alt+right-click copies. The markdown is built the same way.
 *
 * RiftCord additions on top of Vencord:
 *   - `copyFormat`: what lands in the clipboard is markdown (default), the raw
 *     CDN URL, or `:name:`
 *   - `pickerRightClick`: turn the plain right-click in the picker off if you
 *     would rather keep Discord's own menu there (Alt+right-click still works)
 *   - `showToast`: a small "Copied" hint near the pointer for a moment
 */

const CDN = /\/emojis\/(\d+)\.(gif|webp|png|avif)/i;
const PICKER = '[class*="emojiPicker"], [class*="expressionPicker"], [class*="EmojiPicker"]';
const TOAST_ID = "riftcord-cem-toast";

module.exports = {
    name: "copyEmojiMarkdown",
    displayName: "CopyEmojiMarkdown",
    description: "Copies an emoji as markdown, such as <:cat:123>. Right-click in the picker, or Alt+right-click.",
    authors: ["HappyEnderman", "Vishnya", "RiftCord"],

    start(ctx) {
        const copyUnicode = !!ctx.option("copyUnicode", true);
        const copyFormat = String(ctx.option("copyFormat", "markdown") || "markdown").toLowerCase();
        const pickerRightClick = ctx.option("pickerRightClick", true) !== false;
        const showToast = ctx.option("showToast", true) !== false;

        let toast = null;
        let toastTimer = null;

        ctx.css(
            "copyEmojiMarkdown",
            [
                "##" + TOAST_ID + "{position:fixed;z-index:2147483000;pointer-events:none;",
                "background:#111214;border:1px solid #2b2d31;border-radius:5px;padding:4px 8px;",
                "font:600 12px/16px system-ui,sans-serif;color:#2dc770;",
                "box-shadow:0 4px 12px rgba(0,0,0,.4)}"
            ].join("")
        );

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

        function sayCopied(text, x, y) {
            if (!showToast) return;
            try {
                if (!toast) {
                    toast = document.createElement("div");
                    toast.id = TOAST_ID;
                    document.body.appendChild(toast);
                }
                toast.textContent = "Copied " + (text.length > 24 ? text.slice(0, 24) + "…" : text);
                toast.style.left = Math.min(x + 12, (window.innerWidth || 1280) - 180) + "px";
                toast.style.top = Math.min(y + 12, (window.innerHeight || 720) - 32) + "px";
                if (toastTimer) clearTimeout(toastTimer);
                toastTimer = setTimeout(() => {
                    toastTimer = null;
                    if (toast) {
                        toast.remove();
                        toast = null;
                    }
                }, 1400);
            } catch {
                // A missing toast never blocks the copy.
            }
        }

        /**
         * The data for one emoji, from the image Discord draws: the id sits in
         * the URL and the name in the alt text.
         */
        function dataFor(image) {
            const src = image.currentSrc || image.src || "";
            const animated = /\.gif($|\?)/i.test(src) || /[?&]animated=true/i.test(src);
            const name =
                (image.alt || image.getAttribute("aria-label") || "").replace(/^:|:$/g, "").trim() || "emoji";
            const fromUrl = CDN.exec(src);
            if (fromUrl) {
                return { id: fromUrl[1], animated, name: name.replace(/~\d+$/, ""), src };
            }
            const unicode = image.textContent ? image.textContent.trim() : "";
            return { id: null, animated: false, name, src, unicode };
        }

        /** Markdown for a custom emoji, in the chosen format. */
        function markdownFor(image) {
            const data = dataFor(image);

            if (!data.id) {
                // A unicode emoji: an image with no id, or a text character.
                return data.unicode || null;
            }

            const prefix = data.animated ? "a" : "";
            const markdown = `<${prefix}:${data.name}:${data.id}>`;

            if (copyFormat === "url") return data.src;
            if (copyFormat === "name" || copyFormat === "code") return `:${data.name}:`;
            return markdown;
        }

        function onContextMenu(event) {
            const target = event.target;
            if (!target || typeof target.closest !== "function") return;

            const image = target.closest("img");
            if (!image) return;

            const inPicker = !!target.closest(PICKER);
            const emojiLike = !!image.closest('[class*="emoji"], [class*="emojiButton"], [class*="expression"]');
            if (inPicker && !pickerRightClick && !event.altKey) return;
            if (!inPicker && !emojiLike && !event.altKey) return;
            if (!inPicker && !event.altKey) return;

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
            sayCopied(text, event.clientX, event.clientY);
        }

        // Capture phase, so the copy wins before Discord opens its own menu.
        document.addEventListener("contextmenu", onContextMenu, true);
        return () => {
            document.removeEventListener("contextmenu", onContextMenu, true);
            if (toastTimer) clearTimeout(toastTimer);
            if (toast) toast.remove();
            toast = null;
            ctx.removeCss("copyEmojiMarkdown");
        };
    }
};
