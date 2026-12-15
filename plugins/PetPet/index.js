"use strict";
/*
 * RiftCord plugin: PetPet
 * Port of Vencord's petpet (Vencord contributors, GPL-3.0-or-later).
 * RiftCord is GPL-3.0-or-later too, so the licence matches.
 *
 * Vencord adds a /petpet slash command, uses gifenc and downloads the hand
 * frames from VenPlugs. RiftCord has no slash command API and no bundled
 * image files yet, so this port does three things instead:
 *   1. Right-click any picture in Discord: Discord's own menu gets one extra
 *      item, "PetPet".
 *   2. It shows the animation in a small window, and can save it as a GIF.
 *   3. The motion is built from the avatar itself with Vencord's own frame
 *      maths (squash and lift). There is no drawn hand, because the frame
 *      files are not part of this repository.
 * The GIF is written by a small encoder below, with a 6x6x6 colour cube and
 * one transparent index. No dependency is needed.
 *
 * RiftCord extras (not in Vencord): `resolution` (64-256), `frames` (4-20),
 * `speedMs` (20-200) and `fileName` shape the animation and the saved GIF,
 * and the preview window has a Pause/Play button.
 */

const FRAMES = 10;
const DEFAULT_DELAY = 20; // ms, the same minimum Vencord uses
const RESOLUTION = 128;

/* --- GIF encoder ---------------------------------------------------------- */

function lzwEncode(minCodeSize, pixels) {
    const clearCode = 1 << minCodeSize;
    const endCode = clearCode + 1;
    let codeSize = minCodeSize + 1;
    let next = endCode + 1;
    let dict = new Map();
    const out = [];
    let bits = 0;
    let bitCount = 0;

    function push(code) {
        bits |= code << bitCount;
        bitCount += codeSize;
        while (bitCount >= 8) {
            out.push(bits & 0xff);
            bits >>= 8;
            bitCount -= 8;
        }
    }

    push(clearCode);
    let prefix = pixels[0];
    for (let i = 1; i < pixels.length; i++) {
        const k = pixels[i];
        const key = (prefix << 8) | k;
        const found = dict.get(key);
        if (found !== undefined) {
            prefix = found;
            continue;
        }
        push(prefix);
        if (next < 4096) {
            dict.set(key, next);
            next++;
            if (next > (1 << codeSize) - 1 && codeSize < 12) codeSize++;
        } else {
            push(clearCode);
            dict = new Map();
            next = endCode + 1;
            codeSize = minCodeSize + 1;
        }
        prefix = k;
    }
    push(prefix);
    push(endCode);
    if (bitCount > 0) out.push(bits & 0xff);
    return out;
}

function gifBytes(width, height, frames, delay) {
    const bytes = [];
    const short = value => bytes.push(value & 0xff, (value >> 8) & 0xff);

    for (const ch of "GIF89a") bytes.push(ch.charCodeAt(0));
    short(width);
    short(height);
    bytes.push(0xf7, 0x00, 0x00); // 256 colour global table

    // 6x6x6 colour cube.
    for (let r = 0; r < 6; r++) {
        for (let g = 0; g < 6; g++) {
            for (let b = 0; b < 6; b++) bytes.push(r * 51, g * 51, b * 51);
        }
    }
    while (bytes.length < 13 + 256 * 3) bytes.push(0, 0, 0);

    // Loop for ever.
    bytes.push(0x21, 0xff, 0x0b);
    for (const ch of "NETSCAPE2.0") bytes.push(ch.charCodeAt(0));
    bytes.push(0x03, 0x01, 0x00, 0x00, 0x00);

    const hundredths = Math.max(2, Math.round(delay / 10));
    for (const pixels of frames) {
        // Graphic control: dispose to background, transparent index 255.
        bytes.push(0x21, 0xf9, 0x04, 0x09);
        short(hundredths);
        bytes.push(255, 0x00);

        // Image descriptor.
        bytes.push(0x2c);
        short(0);
        short(0);
        short(width);
        short(height);
        bytes.push(0x00);

        bytes.push(8); // LZW minimum code size
        const data = lzwEncode(8, pixels);
        for (let offset = 0; offset < data.length; offset += 255) {
            const chunk = data.slice(offset, offset + 255);
            bytes.push(chunk.length);
            for (const value of chunk) bytes.push(value);
        }
        bytes.push(0x00);
    }

    bytes.push(0x3b);
    return new Uint8Array(bytes);
}

/** RGBA pixels to palette indices (transparent = 255). */
function toPaletteIndex(data) {
    const out = new Uint8Array(data.length / 4);
    for (let i = 0; i < out.length; i++) {
        const a = data[i * 4 + 3];
        if (a < 128) {
            out[i] = 255;
            continue;
        }
        const r = Math.round(data[i * 4] / 51);
        const g = Math.round(data[i * 4 + 1] / 51);
        const b = Math.round(data[i * 4 + 2] / 51);
        out[i] = (r * 6 + g) * 6 + b;
    }
    return out;
}

/* --- Frames --------------------------------------------------------------- */

function loadImage(ctx, source) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error("cannot load " + source));
        img.src = source;
    });
}

function buildFrames(image, resolution, frameCount) {
    const canvas = document.createElement("canvas");
    canvas.width = resolution;
    canvas.height = resolution;
    const surface = canvas.getContext("2d", { willReadFrequently: true });
    surface.imageSmoothingQuality = "high";

    const frames = [];
    for (let i = 0; i < frameCount; i++) {
        surface.clearRect(0, 0, resolution, resolution);

        // Vencord's motion: the picture lifts and squashes, then goes back.
        const step = i < frameCount / 2 ? i : frameCount - i;
        const width = 0.8 + step * 0.02;
        const height = 0.8 - step * 0.05;
        const offsetX = (1 - width) * 0.5 + 0.1;
        const offsetY = 1 - height - 0.08;

        surface.drawImage(
            image,
            offsetX * resolution,
            offsetY * resolution,
            width * resolution,
            height * resolution
        );

        const { data } = surface.getImageData(0, 0, resolution, resolution);
        frames.push(toPaletteIndex(data));
    }
    return frames;
}

/* --- Plugin --------------------------------------------------------------- */

module.exports = {
    name: "petpet",
    displayName: "PetPet",
    description: "Right-click a picture to make a headpet animation, and save it as a GIF.",
    authors: ["Vendicated", "u32"],

    start(ctx) {
        let pending = null;
        let overlay = null;
        let animation = null;
        let contextHandler = null;
        let clickHandler = null;

        const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
        const resolutionOf = () =>
            clamp(Math.round(Number(ctx.option("resolution", RESOLUTION)) || RESOLUTION), 64, 256);
        const framesOf = () => clamp(Math.round(Number(ctx.option("frames", FRAMES)) || FRAMES), 4, 20);
        const speedOf = () => clamp(Math.round(Number(ctx.option("speedMs", 50)) || 50), 20, 200);
        const fileNameOf = () => {
            const raw = String(ctx.option("fileName", "petpet.gif") || "petpet.gif").replace(/[^\w.-]+/g, "_");
            return /\.gif$/i.test(raw) ? raw : raw + ".gif";
        };

        ctx.css(
            "petpet",
            [
                ".rc-pp-item{display:flex;align-items:center;gap:8px;padding:6px 8px;margin:1px 0;",
                "border-radius:3px;font:14px/18px var(--font-primary,system-ui,sans-serif);",
                "color:var(--interactive-normal,#b5bac1);cursor:pointer}",
                ".rc-pp-item:hover{background:var(--brand-experiment,#5865f2);color:#fff}",
                "#riftcord-petpet-overlay{position:fixed;inset:0;z-index:2147483002;display:flex;",
                "align-items:center;justify-content:center;background:rgba(0,0,0,.55)}",
                ".rc-pp-card{padding:16px;border-radius:10px;background:var(--background-secondary,#2b2d31);",
                "color:var(--text-normal,#dbdee1);text-align:center;",
                "font:14px/18px var(--font-primary,system-ui,sans-serif)}",
                ".rc-pp-card canvas{width:160px;height:160px;image-rendering:auto;margin-bottom:8px}",
                ".rc-pp-card button{margin:0 4px;padding:6px 10px;border:0;border-radius:4px;",
                "background:var(--brand-experiment,#5865f2);color:#fff;cursor:pointer}",
                ".rc-pp-card .rc-pp-plain{background:var(--background-modifier-accent,#4f545c)}"
            ].join("")
        );

        function hideMenu() {
            document.querySelectorAll("[data-riftcord-petpet]").forEach(item => item.remove());
        }

        function closeMenu() {
            const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true });
            (document.activeElement || document.body).dispatchEvent(event);
        }

        /** Add our item to the menu Discord has just opened. */
        function addMenuItem() {
            if (!pending) return;
            const menu = document.querySelector('[role="menu"]');
            if (!menu || menu.querySelector("[data-riftcord-petpet]")) return;

            const item = document.createElement("div");
            item.className = "rc-pp-item";
            item.dataset.riftcordPetpet = "1";
            item.setAttribute("role", "menuitem");
            item.textContent = "PetPet";

            item.addEventListener("click", event => {
                event.preventDefault();
                event.stopPropagation();
                const image = pending;
                pending = null;
                closeMenu();
                if (image) run(image);
            });

            menu.appendChild(item);
        }

        function hideOverlay() {
            if (animation) cancelAnimationFrame(animation);
            animation = null;
            if (overlay) overlay.remove();
            overlay = null;
        }

        function showMenuCandidate(image) {
            pending = image;
            // Discord builds the menu after the event, so wait one turn.
            setTimeout(() => {
                addMenuItem();
                setTimeout(addMenuItem, 60);
            }, 20);
        }

        async function run(imageElement) {
            const source = imageElement.currentSrc || imageElement.src;
            if (!source) return;

            const resolution = resolutionOf();
            const count = framesOf();

            let image;
            try {
                image = await loadImage(ctx, source);
            } catch (error) {
                ctx.log("petpet: cannot load picture:", String(error));
                return;
            }

            let frames;
            try {
                frames = buildFrames(image, resolution, count);
            } catch (error) {
                // A picture from another site can block canvas reads.
                ctx.log("petpet: this picture cannot be read by the canvas:", String(error));
                return;
            }

            showOverlay(frames, resolution);
        }

        function showOverlay(frames, resolution) {
            hideOverlay();

            overlay = document.createElement("div");
            overlay.id = "riftcord-petpet-overlay";

            const card = document.createElement("div");
            card.className = "rc-pp-card";

            const canvas = document.createElement("canvas");
            canvas.width = resolution;
            canvas.height = resolution;
            const surface = canvas.getContext("2d");

            const paint = index => {
                const pixels = frames[index];
                const imageData = surface.createImageData(resolution, resolution);
                for (let i = 0; i < pixels.length; i++) {
                    const value = pixels[i];
                    if (value === 255) continue; // transparent
                    const r = Math.floor(value / 36);
                    const g = Math.floor((value % 36) / 6);
                    const b = value % 6;
                    imageData.data[i * 4] = r * 51;
                    imageData.data[i * 4 + 1] = g * 51;
                    imageData.data[i * 4 + 2] = b * 51;
                    imageData.data[i * 4 + 3] = 255;
                }
                surface.putImageData(imageData, 0, 0);
            };

            let frame = 0;
            let last = 0;
            let paused = false;
            const loop = time => {
                if (!overlay) return;
                if (!paused && time - last > speedOf()) {
                    paint(frame);
                    frame = (frame + 1) % frames.length;
                    last = time;
                }
                animation = requestAnimationFrame(loop);
            };

            const pause = document.createElement("button");
            pause.className = "rc-pp-plain";
            pause.textContent = "Pause";
            pause.addEventListener("click", () => {
                paused = !paused;
                pause.textContent = paused ? "Play" : "Pause";
            });

            const save = document.createElement("button");
            save.textContent = "Save GIF";
            save.addEventListener("click", () => {
                const bytes = gifBytes(resolution, resolution, frames, Math.max(DEFAULT_DELAY, speedOf()));
                const url = URL.createObjectURL(new Blob([bytes], { type: "image/gif" }));
                const link = document.createElement("a");
                link.href = url;
                link.download = fileNameOf();
                document.body.appendChild(link);
                link.click();
                link.remove();
                setTimeout(() => URL.revokeObjectURL(url), 10_000);
                ctx.log("petpet: GIF saved");
            });

            const close = document.createElement("button");
            close.className = "rc-pp-plain";
            close.textContent = "Close";
            close.addEventListener("click", hideOverlay);

            card.append(canvas, save, pause, close);
            overlay.appendChild(card);
            overlay.addEventListener("click", event => {
                if (event.target === overlay) hideOverlay();
            });
            document.body.appendChild(overlay);

            paint(0);
            animation = requestAnimationFrame(loop);
        }

        contextHandler = event => {
            const target = event.target;
            if (!target || target.tagName !== "IMG") return;
            if (target.closest("#riftcord-petpet-overlay")) return;
            if (!target.src || target.naturalWidth < 16) return;
            // Do not block Discord's own menu: we add one item to it.
            showMenuCandidate(target);
        };

        clickHandler = event => {
            if (overlay && event.key === "Escape") hideOverlay();
        };

        document.addEventListener("contextmenu", contextHandler, true);
        document.addEventListener("keydown", clickHandler, true);

        return () => {
            document.removeEventListener("contextmenu", contextHandler, true);
            document.removeEventListener("keydown", clickHandler, true);
            hideMenu();
            pending = null;
            hideOverlay();
            ctx.removeCss("petpet");
        };
    }
};
