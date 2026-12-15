"use strict";
/*
 * Port of Vencord's imageZoom (GPL-3.0-or-later).
 *
 * Vencord patches Discord's image component and renders a React magnifier.
 * RiftCord has no component patch API, so this port puts one lens element on
 * the page and follows the pointer itself.
 *
 * Hold the left mouse button on a picture: the lens shows a magnified view.
 * Scroll changes the zoom. Shift + scroll changes the lens size.
 *
 * RiftCord extras: `maxZoom` caps the zoom, `minImageSize` skips small
 * pictures, `showZoomLabel` draws the zoom level, and while the lens is up
 * Esc closes it and + / - / 0 change or reset the zoom.
 */

const LENS_ID = "riftcord-imgzoom-lens";
const LABEL_ID = "riftcord-imgzoom-label";

module.exports = {
    name: "imageZoom",
    displayName: "ImageZoom",
    description:
        "Hold the left mouse button on a picture to magnify it. Scroll zooms, Shift+scroll changes the lens size.",
    authors: ["Aria", "RiftCord"],

    start(ctx) {
        const invertScroll = !!ctx.option("invertScroll", true);
        const nearestNeighbour = !!ctx.option("nearestNeighbour", false);
        const square = !!ctx.option("square", false);
        const saveValues = !!ctx.option("saveZoomValues", true);
        const zoomSpeed = Number(ctx.option("zoomSpeed", 0.5)) || 0.5;
        const maxZoom = Math.max(1.5, Number(ctx.option("maxZoom", 8)) || 8);
        const minImageSize = Math.max(8, Number(ctx.option("minImageSize", 32)) || 32);
        const showZoomLabel = !!ctx.option("showZoomLabel", false);

        const defaultZoom = Math.max(1, Number(ctx.option("zoom", 2)) || 2);
        const defaultSize = Math.max(50, Number(ctx.option("size", 100)) || 100);

        // Values live for this session only; writing them back needs the option
        // API that RiftCord does not have yet.
        let zoom = Math.min(maxZoom, defaultZoom);
        let size = defaultSize;

        ctx.css(
            "imageZoom",
            [
                "#" + LENS_ID + "{position:fixed;pointer-events:none;z-index:2147483001;overflow:hidden;",
                "border:2px solid #808080;border-radius:50%;box-shadow:inset 0 0 10px 2px #808080,0 0 3px #000}",
                "#" + LENS_ID + ".riftcord-imgzoom-square{border-radius:0}",
                "#" + LENS_ID + " img{position:absolute;max-width:none;max-height:none;user-select:none}",
                "#" + LABEL_ID + "{position:fixed;z-index:2147483002;pointer-events:none;",
                "font:600 11px/1 system-ui,sans-serif;padding:3px 5px;border-radius:4px;",
                "background:rgba(0,0,0,.8);color:#fff;display:none}"
            ].join("")
        );

        let lens = null;
        let inner = null;
        let label = null;
        let image = null;
        let active = false;
        let lastEvent = null;

        function showLens() {
            if (!lens) {
                lens = document.createElement("div");
                lens.id = LENS_ID;
                document.body.appendChild(lens);
            }
            lens.classList.toggle("riftcord-imgzoom-square", square);
            lens.style.display = "block";

            if (showZoomLabel && !label) {
                label = document.createElement("div");
                label.id = LABEL_ID;
                document.body.appendChild(label);
            }
            if (label) label.style.display = "block";
        }

        function hideLens() {
            active = false;
            image = null;
            if (lens) lens.style.display = "none";
            if (label) label.style.display = "none";
            if (inner) inner.remove();
            inner = null;
        }

        function draw(event) {
            if (!active || !image || !lens || !event) return;
            const rect = image.getBoundingClientRect();
            if (rect.width < 2 || rect.height < 2) return;
            lastEvent = event;

            lens.style.width = size + "px";
            lens.style.height = size + "px";
            lens.style.left = event.clientX - size / 2 + "px";
            lens.style.top = event.clientY - size / 2 + "px";
            lens.style.imageRendering = nearestNeighbour ? "pixelated" : "auto";

            if (label) {
                label.style.left = event.clientX - size / 2 + "px";
                label.style.top = Math.max(4, event.clientY - size / 2 - 20) + "px";
                label.textContent = zoom.toFixed(1) + "\u00d7";
            }

            if (!inner) {
                inner = image.cloneNode(false);
                inner.removeAttribute("id");
                inner.draggable = false;
                lens.appendChild(inner);
            }

            inner.style.width = rect.width * zoom + "px";
            inner.style.height = rect.height * zoom + "px";
            inner.style.left = -(event.clientX - rect.left) * zoom + size / 2 + "px";
            inner.style.top = -(event.clientY - rect.top) * zoom + size / 2 + "px";
        }

        const onMouseDown = event => {
            if (event.button !== 0) return;
            const target = event.target;
            if (!target || target.tagName !== "IMG") return;
            if (target.closest("#" + LENS_ID)) return;
            const rect = target.getBoundingClientRect();
            if (rect.width < minImageSize || rect.height < minImageSize) return;

            image = target;
            active = true;
            showLens();
            draw(event);
            event.preventDefault();
        };

        const onMouseMove = event => {
            if (!active) return;
            if (!event.buttons) {
                hideLens();
                return;
            }
            draw(event);
        };

        const onMouseUp = () => {
            if (!active) return;
            if (!saveValues) {
                zoom = Math.min(maxZoom, defaultZoom);
                size = defaultSize;
            }
            hideLens();
        };

        const onWheel = event => {
            if (!active) return;
            const direction = invertScroll ? -1 : 1;
            if (event.shiftKey) {
                size = Math.max(50, size + event.deltaY * direction * zoomSpeed);
            } else {
                zoom = Math.min(maxZoom, Math.max(1, zoom + (event.deltaY / 100) * direction * zoomSpeed));
            }
            draw(event);
            event.preventDefault();
            event.stopPropagation();
        };

        const onKeyDown = event => {
            if (!active) return;
            if (event.key === "Escape") {
                hideLens();
                return;
            }
            if (event.key === "+" || event.key === "=") {
                zoom = Math.min(maxZoom, zoom + zoomSpeed);
            } else if (event.key === "-" || event.key === "_") {
                zoom = Math.max(1, zoom - zoomSpeed);
            } else if (event.key === "0") {
                zoom = Math.min(maxZoom, defaultZoom);
                size = defaultSize;
            } else {
                return;
            }
            if (lastEvent) draw(lastEvent);
            event.preventDefault();
        };

        const onScroll = () => {
            if (active) hideLens();
        };

        document.addEventListener("mousedown", onMouseDown, true);
        document.addEventListener("mousemove", onMouseMove, true);
        document.addEventListener("mouseup", onMouseUp, true);
        document.addEventListener("wheel", onWheel, { capture: true, passive: false });
        document.addEventListener("keydown", onKeyDown, true);
        window.addEventListener("scroll", onScroll, true);

        return () => {
            document.removeEventListener("mousedown", onMouseDown, true);
            document.removeEventListener("mousemove", onMouseMove, true);
            document.removeEventListener("mouseup", onMouseUp, true);
            document.removeEventListener("wheel", onWheel, true);
            document.removeEventListener("keydown", onKeyDown, true);
            window.removeEventListener("scroll", onScroll, true);
            hideLens();
            if (lens) lens.remove();
            lens = null;
            if (label) label.remove();
            label = null;
            lastEvent = null;
            ctx.removeCss("imageZoom");
        };
    }
};
