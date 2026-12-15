"use strict";
/*
 * RiftCord port of Vencord's ImageFilename plugin.
 * Original: Vencord (Ven), GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord adds a title to Discord's image component. RiftCord adds the same
 * title to the image element it finds in the chat, so a hover shows the file
 * name. Nothing is uploaded and nothing leaves the client.
 *
 * RiftCord extras (not in Vencord):
 *   options: `minWidth` (the smallest picture that gets a title), `prefix`
 *            (words put before every title) and `copyOnCtrlClick` (Ctrl or
 *            Cmd click on a titled picture copies its file name).
 *   behaviour: Ctrl+click (Cmd on macOS) on a titled image copies the name, or
 *            the URL for a GIF, to the clipboard.
 */

const IMAGE_EXT = /\.(png|jpg|jpeg|gif|webp|avif)$/i;
const GIF_HOST = /^(.+?\.)?(tenor|giphy|imgur)\.com$/i;
const CHAT = 'div[class*="messagesWrapper"], main';

module.exports = {
    name: "imageFilename",
    displayName: "ImageFilename",
    description: "Shows the file name of an image or GIF when you hover over it.",
    authors: ["Ven", "RiftCord"],

    start(ctx) {
        const touched = new Set();
        const titles = new WeakMap();

        function minWidth() {
            const raw = Number(ctx.option("minWidth", 64));
            if (!Number.isFinite(raw)) return 64;
            return Math.max(16, Math.min(512, Math.floor(raw)));
        }

        function titleFor(src) {
            if (!src || src.startsWith("data:")) return null;
            let url;
            try {
                url = new URL(src);
            } catch {
                return null;
            }

            const isGif = GIF_HOST.test(url.hostname);
            const showFullUrl = !!ctx.option("showFullUrl", false);
            const prefix = String(ctx.option("prefix", "") || "");

            // A GIF link has no useful file name, so the whole URL is used.
            if (isGif || showFullUrl) {
                if (isGif || IMAGE_EXT.test(url.pathname)) return prefix + src;
                return null;
            }

            if (!IMAGE_EXT.test(url.pathname)) return null;
            return prefix + decodeURIComponent(url.pathname.split("/").pop() || "");
        }

        function decorate(image) {
            if (!image || image.dataset.riftcordFilename) return;

            // Avatars, emoji and icons are small; message pictures are not.
            if (image.closest('[class*="avatar"], [class*="emoji"], [class*="reaction"]')) return;
            if (image.width && image.width < minWidth()) return;

            const src = image.getAttribute("data-safe-src") || image.currentSrc || image.src;
            const title = titleFor(src);
            if (!title) return;

            image.title = title;
            image.dataset.riftcordFilename = "1";
            titles.set(image, title);
            touched.add(image);
        }

        function scan(root) {
            if (!root || typeof root.querySelectorAll !== "function") return;
            for (const image of root.querySelectorAll("img")) decorate(image);
        }

        function scanAll() {
            scan(document.body || document.documentElement);
        }

        // Extra: copy the file name with Ctrl+click (Cmd+click on macOS).
        function copyText(text) {
            try {
                if (typeof navigator !== "undefined" && navigator.clipboard && navigator.clipboard.writeText) {
                    const result = navigator.clipboard.writeText(text);
                    if (result && typeof result.catch === "function") {
                        result.catch(error => ctx.log("imageFilename: clipboard refused:", String(error)));
                    }
                    return true;
                }
            } catch (error) {
                ctx.log("imageFilename: clipboard failed:", String(error));
            }
            return false;
        }

        function onClick(event) {
            if (!(event.ctrlKey || event.metaKey)) return;
            if (ctx.option("copyOnCtrlClick", true) === false) return;
            const target = event.target;
            if (!target || typeof target.closest !== "function") return;
            const image = target.closest("img");
            if (!image || !touched.has(image)) return;
            const title = titles.get(image);
            if (!title) return;
            event.preventDefault();
            event.stopPropagation();
            if (copyText(title)) ctx.log("imageFilename: copied", title);
        }

        const observer = new MutationObserver(records => {
            for (const record of records) {
                for (const node of record.addedNodes) {
                    if (node.nodeType !== 1) continue;
                    if (node.tagName === "IMG") decorate(node);
                    else scan(node);
                }
            }
        });

        scanAll();
        observer.observe(document.body || document.documentElement, {
            childList: true,
            subtree: true
        });
        document.addEventListener("click", onClick, true);

        // Images that finish loading after the first pass.
        const timer = setInterval(() => {
            const chat = document.querySelector(CHAT);
            if (chat) scan(chat);
        }, 2000);

        return () => {
            observer.disconnect();
            clearInterval(timer);
            document.removeEventListener("click", onClick, true);
            for (const image of touched) {
                try {
                    image.removeAttribute("title");
                    delete image.dataset.riftcordFilename;
                    titles.delete(image);
                } catch {
                    // The element may be gone already.
                }
            }
            touched.clear();
        };
    }
};
