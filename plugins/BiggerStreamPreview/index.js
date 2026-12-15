"use strict";
/*
 * RiftCord port of Vencord's BiggerStreamPreview plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord adds a "View Stream Preview" item to the user and stream menus, then
 * asks ApplicationStreamPreviewStore for a 1280x720 copy of the preview.
 * RiftCord cannot add menu items, so this port opens a large copy when you
 * click a stream preview picture. It asks the same store for the big picture
 * when it can find the stream for that user, and otherwise shows the picture
 * you can already see at a larger size.
 *
 * RiftCord extras (not in Vencord):
 *   - wheelZoom: while the preview is open, the mouse wheel scales it from 1x
 *     to 4x, and a click on the dark edge closes it again.
 *   - showImageSize: a small line shows the real pixel size of the picture.
 */

const PREVIEW_IMAGE = 'img[class*="streamPreview"], [class*="streamPreview"] img';

const CSS = [
    "#riftcord-stream-preview{position:fixed;inset:0;z-index:2147483000;",
    "background:rgba(0,0,0,.85);display:flex;align-items:center;justify-content:center;",
    "cursor:zoom-out;overflow:hidden}",
    "#riftcord-stream-preview img{max-width:92vw;max-height:92vh;border-radius:8px;",
    "box-shadow:0 12px 48px rgba(0,0,0,.6);transition:transform .08s linear}",
    "#riftcord-stream-preview .note{position:absolute;bottom:12px;left:0;right:0;",
    "text-align:center;font:13px/1.4 system-ui,sans-serif;color:#b5bac1}"
].join("");

module.exports = {
    name: "biggerStreamPreview",
    displayName: "BiggerStreamPreview",
    description: "Click a stream preview to see it large.",
    authors: ["phil", "RiftCord"],

    start(ctx) {
        ctx.css("biggerStreamPreview", CSS);

        const wheelZoom = ctx.option("wheelZoom", true) !== false;
        const showImageSize = ctx.option("showImageSize", true) !== false;

        let overlay = null;
        let scale = 1;

        function close() {
            if (overlay) {
                overlay.remove();
                overlay = null;
            }
            scale = 1;
            document.removeEventListener("keydown", onKey);
        }

        function onKey(event) {
            if (event.key === "Escape") close();
            if (!overlay || !wheelZoom) return;
            if (event.key === "+" || event.key === "=") setScale(scale + 0.25);
            if (event.key === "-") setScale(scale - 0.25);
            if (event.key === "0") setScale(1);
        }

        function setScale(next) {
            if (!overlay) return;
            scale = Math.min(4, Math.max(1, next));
            const picture = overlay.querySelector("img");
            if (picture) picture.style.transform = "scale(" + scale + ")";
        }

        function onWheel(event) {
            if (!wheelZoom || !overlay) return;
            event.preventDefault();
            setScale(scale + (event.deltaY < 0 ? 0.25 : -0.25));
        }

        /** Ask Discord for the 1280 wide preview of a stream, if we can. */
        async function bigUrl(stream, fallback) {
            try {
                const store = ctx.webpack.findByProps("getPreviewURL");
                if (!store || !stream) return fallback;
                const url = await store.getPreviewURL(stream.guildId, stream.channelId, stream.ownerId);
                return url || fallback;
            } catch {
                return fallback;
            }
        }

        /** The stream that belongs to the user whose preview this is. */
        function streamFor(element) {
            try {
                const streaming = ctx.webpack.findByProps("getAnyStreamForUser");
                const scope = element.closest("[data-list-item-id]");
                const match = scope && /(\d{15,})/.exec(scope.getAttribute("data-list-item-id") || "");
                if (!streaming || !match) return null;
                return streaming.getAnyStreamForUser(match[1]) || null;
            } catch {
                return null;
            }
        }

        async function show(image) {
            const stream = streamFor(image);
            const url = await bigUrl(stream, image.src);

            close();
            overlay = document.createElement("div");
            overlay.id = "riftcord-stream-preview";

            const big = document.createElement("img");
            big.src = url;
            big.alt = "Stream preview";

            if (showImageSize) {
                big.addEventListener("load", () => {
                    if (!overlay || !big.naturalWidth) return;
                    let size = overlay.querySelector(".size");
                    if (!size) {
                        size = document.createElement("div");
                        size.className = "note size";
                        size.style.bottom = "36px";
                        overlay.appendChild(size);
                    }
                    size.textContent = big.naturalWidth + " x " + big.naturalHeight + " px" +
                        (scale > 1 ? " (" + Math.round(scale * 100) + "%)" : "");
                });
            }

            if (url === image.src) {
                const note = document.createElement("div");
                note.className = "note";
                note.textContent = "This is the preview Discord gave this window.";
                overlay.appendChild(note);
            }

            overlay.appendChild(big);
            overlay.addEventListener("click", close);
            if (wheelZoom) overlay.addEventListener("wheel", onWheel, { passive: false });
            document.body.appendChild(overlay);
            document.addEventListener("keydown", onKey);
        }

        const onClick = event => {
            const target = event.target;
            if (!target || typeof target.closest !== "function") return;
            if (overlay && overlay.contains(target)) return;

            const image = target.closest(PREVIEW_IMAGE);
            if (!image) return;

            // Only a picture, and only one Discord actually drew.
            const picture = image.tagName === "IMG" ? image : image.querySelector("img");
            if (!picture || !picture.src) return;

            event.preventDefault();
            event.stopPropagation();
            show(picture);
        };

        document.addEventListener("click", onClick, true);

        return () => {
            document.removeEventListener("click", onClick, true);
            close();
            ctx.removeCss("biggerStreamPreview");
        };
    }
};
