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
 *
 * Extra, not in Vencord:
 *   maxMegapixels  the size cap for a picture in chat, in megapixels
 *                  (2.4 is Vencord's number: 2000 x 1200)
 *   retryOnError   if the sharp copy fails to load, fall back to Discord's
 *                  own picture once instead of showing a broken image
 */

module.exports = {
    name: "fixImagesQuality",
    displayName: "FixImagesQuality",
    description: "Loads images at their original quality. Extra: size cap and broken-image fallback.",
    authors: ["Nuckyz", "Vendicated", "RiftCord"],

    start(ctx) {
        const originalImagesInChat = () => !!ctx.option("originalImagesInChat", false);
        const maxMegapixels = Math.max(0.25, Math.min(64, Number(ctx.option("maxMegapixels", 2.4)) || 2.4));
        const retryOnError = ctx.option("retryOnError", true) !== false;
        const pixelLimit = maxMegapixels * 1_000_000;

        // img -> the src Discord gave it
        const previous = new Map();
        // img -> true once the sharp copy failed and fell back
        const failed = new WeakSet();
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
            if (!pixels || pixels <= pixelLimit) return url.toString();

            const scale = Math.sqrt(pixels / pixelLimit);
            url.searchParams.set("width", String(Math.round(width / scale)));
            url.searchParams.set("height", String(Math.round(height / scale)));
            return url.toString();
        }

        function fixOne(img) {
            if (!img || img.dataset.riftcordSharp === "1" || failed.has(img)) return;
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

        // Extra: a sharp copy that will not load goes back to Discord's picture.
        function onImageError(event) {
            if (!retryOnError) return;
            const img = event.target;
            if (!img || img.tagName !== "IMG" || img.dataset.riftcordSharp !== "1") return;
            const original = previous.get(img);
            if (!original) return;

            failed.add(img);
            delete img.dataset.riftcordSharp;
            img.src = original;
            ctx.log("fixImagesQuality: sharp copy failed, kept Discord's picture");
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

        if (retryOnError) document.addEventListener("error", onImageError, true);

        pass();
        observer.observe(document.documentElement, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ["src"]
        });

        return () => {
            observer.disconnect();
            document.removeEventListener("error", onImageError, true);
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
