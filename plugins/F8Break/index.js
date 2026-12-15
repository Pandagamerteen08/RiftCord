"use strict";
/*
 * RiftCord port of Vencord's F8Break plugin.
 * Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Press F8 and the page pauses on a breakpoint, so you can walk the call
 * stack in DevTools. Press F8 again, in DevTools or in the page, to continue.
 *
 * Nothing here patches Discord: it is one key listener on the window.
 */

module.exports = {
    name: "f8break",
    displayName: "F8Break",
    description: "Pauses the client when you press F8, so DevTools opens on that line.",
    authors: ["lewisakura", "RiftCord"],

    start(ctx) {
        const onKeyDown = event => {
            if (event.code !== "F8") return;
            if (event.repeat) return;
            // Only useful with DevTools open. Without it, the statement is a
            // no-op and nothing happens.
            ctx.log("f8break: paused on F8");
            // eslint-disable-next-line no-debugger
            debugger;
        };

        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }
};
