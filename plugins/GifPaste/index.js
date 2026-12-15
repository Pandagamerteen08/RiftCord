"use strict";
/*
 * RiftCord port of Vencord's GifPaste plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord rewrites Discord's shift-key test in the GIF picker, so a clicked
 * GIF is inserted into the chat box instead of sent at once. RiftCord cannot
 * rewrite Discord's code, so it repeats the click with Shift held down.
 * Discord's own "insert" path then runs, and no module has to be found.
 */

// A GIF tile is an image or video inside the picker. Discord keeps the
// readable part of its class names, so a prefix match survives a new build.
function insideGifPicker(node) {
    if (!node || typeof node.closest !== "function") return false;
    const picker = node.closest('[class*="gifPicker" i], [class*="gif-picker" i]');
    if (!picker) return false;
    // A real picker has a search box in it.
    return !!picker.querySelector("input");
}

function isGifTile(node) {
    if (!node || typeof node.closest !== "function") return false;
    return !!node.closest('img, video, [class*="gifItem" i], [class*="gif-item" i], [class*="result" i]');
}

module.exports = {
    name: "gifPaste",
    displayName: "GifPaste",
    description: "Puts a GIF link in the chat box when you click it, instead of sending it at once.",
    authors: ["Vendicated and Vencord contributors", "RiftCord"],

    start(ctx) {
        const onClick = event => {
            // Our own repeat click: let Discord handle it.
            if (event.__riftcordGifPaste) return;
            if (event.shiftKey) return;

            const target = event.target;
            if (!insideGifPicker(target) || !isGifTile(target)) return;

            event.preventDefault();
            event.stopPropagation();

            const repeat = new MouseEvent("click", {
                bubbles: true,
                cancelable: true,
                view: window,
                button: 0,
                shiftKey: true,
                ctrlKey: event.ctrlKey,
                altKey: event.altKey,
                metaKey: event.metaKey
            });
            repeat.__riftcordGifPaste = true;

            try {
                target.dispatchEvent(repeat);
                ctx.log("gifPaste: inserted the GIF instead of sending it");
            } catch (error) {
                ctx.log("gifPaste: repeat click failed:", String(error));
            }
        };

        document.addEventListener("click", onClick, true);
        return () => document.removeEventListener("click", onClick, true);
    }
};
