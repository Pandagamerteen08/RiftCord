"use strict";
/*
 * RiftCord port of Vencord's NoF1 plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord deletes `"f1"` from Discord's global keybind list, so the key does
 * nothing. RiftCord cannot edit that list, so it takes the key press first:
 * a capture-phase keydown listener on the window stops a plain F1 before
 * Discord's own keybind handler sees it.
 *
 * A key with a modifier (Ctrl+F1 and so on) is left alone, because Vencord
 * only removes the bare "f1" combo.
 */

const KEY = "F1";

module.exports = {
    name: "noF1",
    displayName: "NoF1",
    description: "F1 no longer opens Discord's help window.",
    authors: ["Cyn", "RiftCord"],

    start(ctx) {
        const onKeyDown = event => {
            if (event.key !== KEY) return;
            if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;

            event.preventDefault();
            // Discord listens for keybinds below us in the tree. Stopping here
            // keeps the help window from opening.
            event.stopImmediatePropagation();
        };

        window.addEventListener("keydown", onKeyDown, true);
        document.addEventListener("keydown", onKeyDown, true);

        ctx.log("noF1: F1 is taken before Discord's keybinds");

        return () => {
            window.removeEventListener("keydown", onKeyDown, true);
            document.removeEventListener("keydown", onKeyDown, true);
        };
    }
};
