"use strict";
/*
 * RiftCord port of Vencord's BetterUploadButton plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord swaps the attach button's props: one click uploads, right click opens
 * the menu. RiftCord cannot replace React props, so it works on the DOM:
 *   - a plain click on the attach button presses Discord's hidden file input
 *   - a right click on it sends one normal click, which opens the menu
 * If Discord keeps no file input in the chat bar, the click logs one line and
 * the normal menu opens instead.
 */

const ATTACH = '[class*="attachButton"]';

module.exports = {
    name: "betterUploadButton",
    displayName: "BetterUploadButton",
    description: "A single click opens the file picker on the upload button; a right click opens the menu.",
    authors: ["fawn", "Vendicated", "RiftCord"],

    start(ctx) {
        let warned = false;

        /** Find Discord's file input for the chat bar. */
        function fileInput() {
            const inputs = document.querySelectorAll('input[type="file"]');
            return inputs.length > 0 ? inputs[inputs.length - 1] : null;
        }

        const onClick = event => {
            // Our own synthetic click from the right-click path. Let Discord see it.
            if (event.__riftcordSynthetic) return;

            const button = event.target && event.target.closest && event.target.closest(ATTACH);
            if (!button) return;

            const input = fileInput();
            if (!input) {
                if (!warned) {
                    warned = true;
                    ctx.log("betterUploadButton: no file input in the chat bar, Discord's menu opens instead");
                }
                return;
            }

            event.preventDefault();
            event.stopPropagation();
            input.click();
        };

        const onContextMenu = event => {
            const button = event.target && event.target.closest && event.target.closest(ATTACH);
            if (!button) return;

            event.preventDefault();
            event.stopPropagation();

            // One normal click on the button opens Discord's attachment menu.
            const click = new MouseEvent("click", { bubbles: true, cancelable: true });
            click.__riftcordSynthetic = true;
            button.dispatchEvent(click);
        };

        // Capture, so the click is handled before Discord's own React listener.
        document.addEventListener("click", onClick, true);
        document.addEventListener("contextmenu", onContextMenu, true);

        return () => {
            document.removeEventListener("click", onClick, true);
            document.removeEventListener("contextmenu", onContextMenu, true);
        };
    }
};
