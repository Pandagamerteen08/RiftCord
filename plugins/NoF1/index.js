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
 *
 * RiftCord extras: `extraKeys` blocks more bare keys as well (comma separated,
 * default empty), and `showHint` shows a small note for `hintMs` when a key is
 * blocked.
 */

const KEY = "F1";

module.exports = {
    name: "noF1",
    displayName: "NoF1",
    description: "F1 no longer opens Discord's help window.",
    authors: ["Cyn", "RiftCord"],

    start(ctx) {
        let hintTimer = null;
        let hintNode = null;

        const clearHint = () => {
            if (hintTimer) clearTimeout(hintTimer);
            hintTimer = null;
            if (hintNode) hintNode.remove();
            hintNode = null;
        };

        const showHint = key => {
            if (!ctx.option("showHint", false)) return;
            clearHint();
            const ms = Math.max(300, Number(ctx.option("hintMs", 1200)) || 1200);
            hintNode = document.createElement("div");
            hintNode.className = "riftcord-nof1-hint";
            hintNode.textContent = "RiftCord blocked " + key;
            document.body.appendChild(hintNode);
            hintTimer = setTimeout(clearHint, ms);
        };

        const onKeyDown = event => {
            const key = String(event.key || "");
            const extra = String(ctx.option("extraKeys", "") || "")
                .split(",")
                .map(part => part.trim().toLowerCase())
                .filter(Boolean);
            const blocked = key === KEY || extra.includes(key.toLowerCase());
            if (!blocked) return;
            if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;

            event.preventDefault();
            // Discord listens for keybinds below us in the tree. Stopping here
            // keeps the help window from opening.
            event.stopImmediatePropagation();
            showHint(key);
        };

        ctx.css(
            "noF1",
            [
                ".riftcord-nof1-hint{position:fixed;right:16px;bottom:16px;z-index:2147483000;",
                "background:#23252b;color:#e6e7ea;border:1px solid #33363d;border-radius:8px;",
                "padding:6px 10px;font:500 12px/1.4 system-ui,sans-serif}"
            ].join("")
        );

        window.addEventListener("keydown", onKeyDown, true);
        document.addEventListener("keydown", onKeyDown, true);

        ctx.log("noF1: F1 is taken before Discord's keybinds");

        return () => {
            window.removeEventListener("keydown", onKeyDown, true);
            document.removeEventListener("keydown", onKeyDown, true);
            clearHint();
            ctx.removeCss("noF1");
        };
    }
};
