"use strict";
/*
 * RiftCord port of Vencord's BetterSettings plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord rewrites Discord's settings layer source, so the crossfade is gone
 * and the settings cog menu is grouped. RiftCord cannot rewrite the source, so
 * this port removes the fade with CSS. The menu grouping and the eager chunk
 * preload are not possible here and are reported in the log instead.
 *
 * RiftCord extras (not in Vencord): the option `markSettingsOpen` puts a
 * `data-riftcord-settings-open` attribute on <html> while settings are open,
 * so a theme can style that state, and `applyDelayMs` sets how often the
 * options are read again from settings.json.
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
            eagerLoad: !!ctx.option("eagerLoad", true),
            markSettingsOpen: !!ctx.option("markSettingsOpen", true)
        });

        let last = null;

        const apply = () => {
            const flags = readFlags();
            if (flags.disableFade) ctx.css("betterSettings", NO_ANIMATION);
            else ctx.removeCss("betterSettings");

            // RiftCord extra: tell themes when the settings window is open.
            const root = typeof document !== "undefined" ? document.documentElement : null;
            if (root) {
                let open = false;
                if (flags.markSettingsOpen) {
                    try {
                        open = !!document.querySelector('[class*="standardSidebarView"]');
                    } catch {
                        open = false;
                    }
                }
                if (open) root.setAttribute("data-riftcord-settings-open", "");
                else root.removeAttribute("data-riftcord-settings-open");
            }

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
        const delay = Math.max(500, Number(ctx.option("applyDelayMs", 3000)) || 3000);
        const timer = setInterval(apply, delay);

        return () => {
            clearInterval(timer);
            ctx.removeCss("betterSettings");
            if (typeof document !== "undefined" && document.documentElement) {
                document.documentElement.removeAttribute("data-riftcord-settings-open");
            }
        };
    }
};
