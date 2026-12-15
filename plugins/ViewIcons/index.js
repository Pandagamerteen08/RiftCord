"use strict";
/*
 * RiftCord port of Vencord's ViewIcons plugin. Original: Vencord,
 * GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord adds "View Avatar / Server Avatar / Icon / Banner" to Discord's
 * context menus, and makes profile avatars clickable.
 *
 * RiftCord cannot add items to Discord's menus, so it makes the picture
 * itself clickable: an avatar, a server icon or a banner opens at the size
 * the options ask for. The picture is shown in Discord's own image viewer
 * when that module is there, and in a small RiftCord overlay when it is not.
 *
 * RiftCord extras: right-click a picture to copy its original link, choose
 * the largest width the overlay may use, hide the hint, close only with a
 * dark-area click or Escape, and call `RiftCord.viewIcons.open(url)` from
 * the console.
 */

const SKIP = [
    '[class*="emoji"]',
    '[class*="sticker"]',
    '[class*="reaction"]',
    '[class*="gift"]'
];

module.exports = {
    name: "viewIcons",
    displayName: "ViewIcons",
    description: "Click an avatar, server icon or banner to open the big copy at the size you pick.",
    authors: ["Vendicated and Vencord contributors", "RiftCord"],

    start(ctx) {
        const format = String(ctx.option("format", "webp"));
        const size = String(ctx.option("imgSize", "1024"));
        const rightClickCopiesLink = !!ctx.option("rightClickCopiesLink", true);
        const showHint = !!ctx.option("showHint", true);
        const closeOnBackdrop = !!ctx.option("closeOnBackdrop", true);
        const maxWidthPct = clamp(Number(ctx.option("maxWidthPct", 86)), 30, 100);

        let overlay = null;
        let imageModal = null;

        function clamp(value, min, max) {
            if (!Number.isFinite(value)) return min;
            return Math.min(max, Math.max(min, value));
        }

        /** Scale the CDN link up, and swap the file type when the image is still. */
        function bigLink(src) {
            let url;
            try {
                url = new URL(src, window.location.href);
            } catch {
                return src;
            }
            const animated = url.searchParams.get("animated") === "true";
            url.searchParams.set("size", size);
            if (!animated) {
                url.pathname = url.pathname.replace(/\.(png|jpe?g|webp)$/i, "." + format);
            }
            return url.toString();
        }

        function closeOverlay() {
            if (!overlay) return;
            overlay.remove();
            overlay = null;
        }

        function showOverlay(src) {
            closeOverlay();
            overlay = document.createElement("div");
            overlay.className = "riftcord-viewicons-backdrop";

            const picture = document.createElement("img");
            picture.className = "riftcord-viewicons-picture";
            picture.src = src;
            picture.alt = "Large picture";
            picture.addEventListener("click", event => event.stopPropagation());

            overlay.append(picture);
            if (showHint) {
                const hint = document.createElement("div");
                hint.className = "riftcord-viewicons-hint";
                hint.textContent = size + " px. Click the dark area or press Escape to close.";
                overlay.append(hint);
            }
            overlay.addEventListener("click", event => {
                if (closeOnBackdrop || event.target === overlay) closeOverlay();
            });
            document.body.appendChild(overlay);
        }

        function open(src, width) {
            const url = bigLink(src);
            // Discord's own viewer, when this build has it. Same call Vencord makes.
            if (!imageModal) {
                imageModal =
                    ctx.webpack.findByProps("openImageModal") ||
                    ctx.webpack.findByProps("openMediaModal") ||
                    null;
            }
            if (imageModal && typeof imageModal.openImageModal === "function") {
                try {
                    imageModal.openImageModal({ url, original: url, width: width || 512, height: 512 });
                    return;
                } catch (error) {
                    ctx.log("viewIcons: Discord viewer refused, using the overlay:", String(error));
                }
            }
            showOverlay(url);
        }

        /** The biggest picture behind the element the user clicked. */
        function sourceOf(target) {
            const img = target.closest("img");
            if (img && img.src) return img.src;

            const styled = target.closest('[style*="background-image"]');
            if (!styled) return null;
            const match = /url\(["']?(.+?)["']?\)/.exec(styled.style.backgroundImage || "");
            return match ? match[1] : null;
        }

        function isPicture(target) {
            if (!target || typeof target.closest !== "function") return false;
            for (const skip of SKIP) {
                if (target.closest(skip)) return false;
            }
            // Avatars, server icons and banners all carry the word in a class.
            return !!target.closest('[class*="avatar"], [class*="Avatar"], [class*="banner"], [class*="icon"]');
        }

        const onClick = event => {
            if (event.button !== 0) return;
            const target = event.target;
            if (!isPicture(target)) return;

            const src = sourceOf(target);
            if (!src) return;

            event.preventDefault();
            event.stopPropagation();
            open(src);
        };

        const onContextMenu = event => {
            if (!rightClickCopiesLink) return;
            const target = event.target;
            if (!isPicture(target)) return;
            const src = sourceOf(target);
            if (!src) return;
            event.preventDefault();
            event.stopPropagation();
            try {
                if (navigator.clipboard) navigator.clipboard.writeText(src);
                ctx.log("viewIcons: copied link", src);
            } catch (error) {
                ctx.log("viewIcons: copy failed:", String(error));
            }
        };

        const onKey = event => {
            if (event.key === "Escape") closeOverlay();
        };

        const nativeRoot = window.RiftCord || (window.RiftCord = {});
        nativeRoot.viewIcons = { open: src => open(src), close: closeOverlay };

        ctx.css(
            "viewIcons",
            [
                ".riftcord-viewicons-backdrop{position:fixed;inset:0;z-index:2147483100;",
                "background:rgba(0,0,0,.8);display:flex;flex-direction:column;align-items:center;",
                "justify-content:center;gap:10px;cursor:zoom-out}",
                ".riftcord-viewicons-picture{max-width:" + maxWidthPct + "vw;max-height:80vh;border-radius:8px;",
                "box-shadow:0 8px 40px rgba(0,0,0,.6);cursor:default}",
                ".riftcord-viewicons-hint{font:12px/1.4 system-ui,sans-serif;color:#dbdee1}"
            ].join("")
        );

        document.addEventListener("click", onClick, true);
        document.addEventListener("contextmenu", onContextMenu, true);
        document.addEventListener("keydown", onKey);

        ctx.log("viewIcons ready: click a picture, size " + size + " px, format " + format);

        return () => {
            document.removeEventListener("click", onClick, true);
            document.removeEventListener("contextmenu", onContextMenu, true);
            document.removeEventListener("keydown", onKey);
            if (nativeRoot.viewIcons) delete nativeRoot.viewIcons;
            closeOverlay();
            ctx.removeCss("viewIcons");
        };
    }
};
