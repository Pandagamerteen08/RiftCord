"use strict";
// Port of Vencord's NoSystemBadge (GPL-3.0-or-later). RiftCord is under the
// same licence.
//
// Vencord replaces the badge and tray-icon functions in Electron's main process
// with empty ones. A RiftCord renderer plugin cannot reach the main process, so
// this port stops the same work one step earlier: it makes the renderer
// functions that ask for a badge or a tray icon do nothing.
//
// If the build has no such function, one line goes to the log and Discord stays
// exactly as it was. The taskbar badge then keeps its normal behaviour.

const TARGETS = ["setBadge", "setSystemTrayIcon", "setOverlayIcon"];

module.exports = {
    name: "noSystemBadge",
    displayName: "NoSystemBadge",
    description: "Stops the taskbar and tray unread badge.",
    authors: ["rushii", "RiftCord"],

    start(ctx) {
        const owners = new Set();

        const looksRight = exports => {
            if (!exports) return false;
            const kind = typeof exports;
            if (kind !== "object" && kind !== "function") return false;
            return TARGETS.some(name => typeof exports[name] === "function");
        };

        const stop = ctx.waitFor(
            () => {
                const found = ctx.webpack.findAll(looksRight);
                for (const owner of found) owners.add(owner);
                return found.length > 0 ? found : undefined;
            },
            found => {
                let patched = 0;
                for (const module of found) {
                    for (const name of TARGETS) {
                        if (typeof module[name] !== "function") continue;
                        try {
                            ctx.patch(module, name, { instead: () => {} });
                            patched++;
                        } catch (error) {
                            ctx.log("noSystemBadge: cannot patch", name + ":", String(error));
                        }
                    }
                }
                ctx.log("noSystemBadge: badge calls silenced:", patched);
            },
            {
                interval: 500,
                timeout: 30_000,
                onTimeout: () =>
                    ctx.log(
                        "noSystemBadge: the badge function is not visible from the page, so the taskbar badge was left alone"
                    )
            }
        );

        return () => stop();
    }
};
