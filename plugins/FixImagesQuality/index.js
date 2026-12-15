"use strict";
/*
 * RiftCord port of Vencord's FixImagesQuality plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord patches Discord's image component getSrc(). RiftCord lets Discord
 * build the picture, then swaps the address for the sharp one: the original
 * attachment on cdn.discordapp.com, with a size cap in chat so a huge picture
 * cannot hang the window. The original address is kept, so a stop puts the
 * picture back exactly as Discord drew it.
 */

// Above this many pixels the chat copy is scaled down. Same number as Vencord.
const PIXEL_LIMIT = 2000 * 1200;

module.exports = {
    name: "fixImagesQuality",
    displayName: "FixImagesQuality",
    description: "Loads images at their original quality. In the image viewer the full picture is used.",
    authors: ["Nuckyz", "Vendicated", "RiftCord"],

    start(ctx) {
        const originalImagesInChat = () => !!ctx.option("originalImagesInChat", false);
        // img -> the src Discord gave it
        const previous = new Map();
        let timer = null;

        function sharpSrc(src, isModal, width, height) {
            if (!src || src.startsWith("data:")) return null;
            let url;
            try {
                url = new URL(src);
            } catch {
                return null;
            }
            if (!url.pathname.startsWith("/attachments/")) return null;

            // A GIF in the viewer is frozen, so it needs the webp copy.
            url.searchParams.set("animated", String(!isModal));
            if (isModal && url.pathname.toLowerCase().endsWith(".gif")) {
                url.searchParams.set("format", "webp");
            }

            url.hostname = "cdn.discordapp.com";

            if (isModal || originalImagesInChat()) return url.toString();

            const pixels = width * height;
            if (!pixels || pixels <= PIXEL_LIMIT) return url.toString();

            const scale = Math.sqrt(pixels / PIXEL_LIMIT);
            url.searchParams.set("width", String(Math.round(width / scale)));
            url.searchParams.set("height", String(Math.round(height / scale)));
            return url.toString();
        }

        function fixOne(img) {
            if (!img || img.dataset.riftcordSharp === "1") return;
            if (!img.src || !img.src.includes("/attachments/")) return;

            const isModal = !!img.closest('[class*="modal"],[role="dialog"],[aria-modal="true"]');
            const width = img.naturalWidth || Number(img.getAttribute("width")) || 0;
            const height = img.naturalHeight || Number(img.getAttribute("height")) || 0;

            const next = sharpSrc(img.src, isModal, width, height);
            if (!next || next === img.src) return;

            if (!previous.has(img)) previous.set(img, img.src);
            img.dataset.riftcordSharp = "1";
            img.src = next;
        }

        function pass() {
            for (const img of document.querySelectorAll('img[src*="/attachments/"]')) fixOne(img);
        }

        function schedule() {
            if (timer) return;
            timer = setTimeout(() => {
                timer = null;
                pass();
            }, 300);
        }

        const observer = new MutationObserver(records => {
            for (const record of records) {
                if (record.type === "attributes") {
                    const img = record.target;
                    if (img.dataset && img.dataset.riftcordSharp === "1") {
                        // A new src means Discord reused the element.
                        img.dataset.riftcordSharp = "0";
                    }
                }
            }
            schedule();
        });

        pass();
        observer.observe(document.documentElement, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ["src"]
        });

        return () => {
            observer.disconnect();
            if (timer) clearTimeout(timer);
            for (const [img, src] of previous) {
                try {
                    delete img.dataset.riftcordSharp;
                    img.src = src;
                } catch {
                    // The element is gone; nothing to put back.
                }
            }
            previous.clear();
            ctx.log("fixImagesQuality off");
        };
    }
};
