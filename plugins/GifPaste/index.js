"use strict";
/*
 * RiftCord port of Vencord's GifPaste plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord rewrites Discord's shift-key test in the GIF picker, so a clicked
 * GIF is inserted into the chat box instead of sent at once. RiftCord cannot
 * rewrite Discord's code, so it repeats the click with Shift held down.
 * Discord's own "insert" path then runs, and no module has to be found.
 *
 * RiftCord extras (not in Vencord): middle click on a GIF also inserts it
 * (middleClickInserts), and a small hint can say so (showHint, hintMs).
 */

const HINT_ID = "riftcord-gif-paste-hint";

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
        const showHint = !!ctx.option("showHint", false);
        const middleClickInserts = !!ctx.option("middleClickInserts", false);
        const hintMs = Math.min(10000, Math.max(300, Number(ctx.option("hintMs", 1200)) || 1200));

        let hint = null;
        let hintTimer = null;

        if (showHint) {
            ctx.css(
                "gifPaste",
                [
                    "#" + HINT_ID + "{position:fixed;right:16px;bottom:16px;z-index:2147483002;",
                    "padding:8px 12px;border-radius:6px;background:var(--background-floating,#111214);",
                    "color:var(--text-normal,#dbdee1);border:1px solid var(--background-modifier-accent,#2b2d31);",
                    "font:500 13px/18px system-ui,sans-serif;box-shadow:0 8px 20px rgba(0,0,0,.45)}"
                ].join("")
            );
        }

        function showText(text) {
            if (!showHint) return;
            if (hint) hint.remove();
            if (hintTimer) clearTimeout(hintTimer);
            hint = document.createElement("div");
            hint.id = HINT_ID;
            hint.textContent = text;
            document.body.appendChild(hint);
            hintTimer = setTimeout(() => {
                hintTimer = null;
                if (hint) {
                    hint.remove();
                    hint = null;
                }
            }, hintMs);
        }

        function insertWithShift(target, event) {
            const repeat = new MouseEvent("click", {
                bubbles: true,
                cancelable: true,
                view: window,
                button: 0,
                shiftKey: true,
                ctrlKey: !!event.ctrlKey,
                altKey: !!event.altKey,
                metaKey: !!event.metaKey
            });
            repeat.__riftcordGifPaste = true;

            try {
                target.dispatchEvent(repeat);
                ctx.log("gifPaste: inserted the GIF instead of sending it");
                showText("GIF inserted into the chat box");
            } catch (error) {
                ctx.log("gifPaste: repeat click failed:", String(error));
            }
        }

        const onClick = event => {
            // Our own repeat click: let Discord handle it.
            if (event.__riftcordGifPaste) return;
            if (event.shiftKey) return;

            const target = event.target;
            if (!insideGifPicker(target) || !isGifTile(target)) return;

            event.preventDefault();
            event.stopPropagation();
            insertWithShift(target, event);
        };

        // RiftCord extra: the middle mouse button does the same as Shift+click.
        const onMouseDown = event => {
            if (!middleClickInserts || event.button !== 1) return;
            const target = event.target;
            if (!insideGifPicker(target) || !isGifTile(target)) return;

            event.preventDefault();
            event.stopPropagation();
            insertWithShift(target, event);
        };

        document.addEventListener("click", onClick, true);
        document.addEventListener("mousedown", onMouseDown, true);
        return () => {
            document.removeEventListener("click", onClick, true);
            document.removeEventListener("mousedown", onMouseDown, true);
            if (hintTimer) clearTimeout(hintTimer);
            if (hint) hint.remove();
            hint = null;
            ctx.removeCss("gifPaste");
        };
    }
};
