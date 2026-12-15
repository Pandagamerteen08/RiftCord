"use strict";
/*
 * RiftCord port of Vencord's BetterSettings plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord rewrites Discord's settings layer source, so the crossfade is gone
 * and the settings cog menu is grouped. RiftCord cannot rewrite the source, so
 * this port removes the fade with CSS. The menu grouping and the eager chunk
 * preload are not possible here and are reported in the log instead.
 */

// Discord keeps the readable part of its class names before the hash.
const NO_ANIMATION = [
    '[data-mana-component="layer-modal"]',
    '[class*="layerContainer"]',
    '[class*="standardSidebarView"]',
    '[class*="animating"]'
]
    .map(selector => `${selector}{animation:none!important;transition:none!important}`)
    .join("");

module.exports = {
    name: "betterSettings",
    displayName: "BetterSettings",
    description: "Removes the fade animation from the settings window.",
    authors: ["Kyuuhachi", "RiftCord"],

    start(ctx) {
        const readFlags = () => ({
            disableFade: !!ctx.option("disableFade", true),
            organizeMenu: !!ctx.option("organizeMenu", true),
            eagerLoad: !!ctx.option("eagerLoad", true)
        });

        let last = null;

        const apply = () => {
            const flags = readFlags();
            if (flags.disableFade) ctx.css("betterSettings", NO_ANIMATION);
            else ctx.removeCss("betterSettings");

            // Log a change once, not every pass.
            const key = JSON.stringify(flags);
            if (key !== last) {
                last = key;
                ctx.log(
                    "betterSettings: fade",
                    flags.disableFade ? "off" : "on",
                    "- settings menu grouping and eager load are not ported"
                );
            }
        };

        apply();
        // The option lives in settings.json, so a hand edit applies live.
        const timer = setInterval(apply, 3000);

        return () => {
            clearInterval(timer);
            ctx.removeCss("betterSettings");
        };
    }
};
