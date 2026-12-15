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
 *
 * Extra over Vencord:
 *   - `forceOnAllSystems` (off): block middle-click paste on other systems too.
 *   - `editorsOnly` (off): only block it inside text boxes, not everywhere.
 *   - `shiftAllowsPaste` (on): hold Shift and the paste goes through.
 */

module.exports = {
    name: "noMiddleClickPaste",
    displayName: "NoMiddleClickPaste",
    description: "Stops middle-click paste from dropping text into Discord (Linux, or forced).",
    authors: ["Darxoon", "RiftCord"],

    start(ctx) {
        const platform = typeof process !== "undefined" && process.platform ? process.platform : "";
        const force = !!ctx.option("forceOnAllSystems", false);

        if (platform !== "linux" && !force) {
            ctx.log("noMiddleClickPaste: this system has no middle-click paste, plugin does nothing");
            return;
        }

        const editorsOnly = () => !!ctx.option("editorsOnly", false);
        const shiftAllows = () => !!ctx.option("shiftAllowsPaste", true);

        const onMouseUp = event => {
            if (event.button !== 1) return;
            if (shiftAllows() && event.shiftKey) return;

            if (editorsOnly()) {
                const target = event.target;
                const inEditor =
                    target &&
                    typeof target.closest === "function" &&
                    target.closest('textarea, input, [contenteditable="true"]');
                if (!inEditor) return;
            }

            event.preventDefault();
        };

        window.addEventListener("mouseup", onMouseUp);
        ctx.log("noMiddleClickPaste ready" + (platform === "linux" ? "" : " (forced on " + platform + ")"));

        return () => window.removeEventListener("mouseup", onMouseUp);
    }
};
