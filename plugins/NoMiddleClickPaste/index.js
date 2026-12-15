"use strict";
/*
 * RiftCord port of Vencord's NoMiddleClickPaste plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Middle-click paste is a Linux desktop feature. Vencord hides this plugin on
 * other systems; RiftCord has no per-system plugin list yet, so the plugin
 * stays visible and does nothing outside Linux. It says that once, in the log.
 *
 * The listener is the same one Vencord adds: mouseup with button 1 is
 * prevented, which stops the paste that the desktop would start.
 */

module.exports = {
    name: "noMiddleClickPaste",
    displayName: "NoMiddleClickPaste",
    description: "Stops Linux middle-click paste from dropping text into Discord (Linux only).",
    authors: ["Darxoon", "RiftCord"],

    start(ctx) {
        const platform = typeof process !== "undefined" && process.platform ? process.platform : "";

        if (platform !== "linux") {
            ctx.log("noMiddleClickPaste: this system has no middle-click paste, plugin does nothing");
            return;
        }

        const onMouseUp = event => {
            if (event.button === 1) event.preventDefault();
        };

        window.addEventListener("mouseup", onMouseUp);
        ctx.log("noMiddleClickPaste ready");

        return () => window.removeEventListener("mouseup", onMouseUp);
    }
};
