"use strict";
/*
 * Port of Vencord's UnlockedAvatarZoom (GPL-3.0-or-later).
 * Original author: nakoyasha and Vencord contributors.
 *
 * Vencord rewrites `maxValue:<n>` inside Discord's avatar crop modal. RiftCord
 * has no source rewrite, so it raises the limit of the slider Discord draws in
 * that modal, and puts the old limit back when the plugin stops.
 */

const OLD_MAX = "data-riftcord-zoom-old";

// A crop modal holds a picture, a crop frame and one slider. The class names
// keep a readable prefix when Discord adds a hash to the end.
function isCropDialog(dialog) {
    if (!dialog.querySelector('[class*="crop"], [class*="media"], [class*="image"]')) return false;
    return !!dialog.querySelector('input[type="range"], [role="slider"]');
}

module.exports = {
    name: "unlockedAvatarZoom",
    displayName: "UnlockedAvatarZoom",
    description: "Lets the avatar crop slider zoom in further than Discord allows.",
    authors: ["nakoyasha", "Vendicated and Vencord contributors", "RiftCord"],

    start(ctx) {
        const limit = Math.max(2, Math.min(16, Number(ctx.option("zoomMultiplier", 4)) || 4));
        const changed = new Set();

        function raise(dialog) {
            for (const slider of dialog.querySelectorAll('input[type="range"]')) {
                if (slider.getAttribute(OLD_MAX) === null) {
                    slider.setAttribute(OLD_MAX, slider.max || "");
                }
                if (slider.max !== String(limit)) slider.max = String(limit);
                changed.add(slider);
            }

            // Some builds draw the slider as a div with ARIA values.
            for (const slider of dialog.querySelectorAll('[role="slider"][aria-valuemax]')) {
                if (slider.getAttribute(OLD_MAX) === null) {
                    slider.setAttribute(OLD_MAX, slider.getAttribute("aria-valuemax") || "");
                }
                if (slider.getAttribute("aria-valuemax") !== String(limit)) {
                    slider.setAttribute("aria-valuemax", String(limit));
                }
                changed.add(slider);
            }
        }

        function scan() {
            try {
                for (const dialog of document.querySelectorAll('[role="dialog"]')) {
                    if (isCropDialog(dialog)) raise(dialog);
                }
            } catch (error) {
                ctx.log("unlockedAvatarZoom scan failed:", String(error));
            }
        }

        const observer = new MutationObserver(scan);
        observer.observe(document.body || document.documentElement, {
            childList: true,
            subtree: true
        });
        scan();

        ctx.log("unlockedAvatarZoom: zoom limit is", limit);

        return () => {
            observer.disconnect();
            for (const slider of changed) {
                const old = slider.getAttribute(OLD_MAX);
                if (old === null) continue;
                if (slider.tagName === "INPUT") slider.max = old;
                else slider.setAttribute("aria-valuemax", old);
                slider.removeAttribute(OLD_MAX);
            }
            changed.clear();
        };
    }
};
