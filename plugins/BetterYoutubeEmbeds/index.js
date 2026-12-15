"use strict";
/*
 * RiftCord port of Vencord's BetterYoutubeEmbeds plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * In Vencord this plugin is only a settings holder now: the video fix and the
 * ad block live in Discord's player and in the embed source, which a client
 * mod can only reach by rewriting code that RiftCord does not rewrite.
 *
 * So the port keeps the same two option keys and says plainly, in one log line
 * and in settings, that the fix is not applied. Nothing pretends to work, and
 * nothing touches YouTube's player.
 *
 * RiftCord extras (not in Vencord):
 *   - rightClickCopy: a right click on a YouTube link copies a clean link to
 *     the clipboard, so the tracking part does not come with it.
 *   - stripTrackingParams: which shared-links parameters are dropped when that
 *     copied link is built (`si`, `feature`, `pp`, `ab_channel`, `utm_*`).
 */

const YOUTUBE_LINK = 'a[href*="youtube.com/"], a[href*="youtu.be/"]';

const TRACKING = ["si", "feature", "pp", "ab_channel"];

/** Remove the tracking part of a YouTube link, keep the rest. */
function cleanLink(href, strip) {
    try {
        const url = new URL(href);
        if (strip) {
            for (const key of TRACKING) url.searchParams.delete(key);
            for (const key of Array.from(url.searchParams.keys())) {
                if (key.startsWith("utm_")) url.searchParams.delete(key);
            }
        }
        return url.toString();
    } catch {
        return href;
    }
}

module.exports = {
    name: "betterYoutubeEmbeds",
    displayName: "BetterYoutubeEmbeds",
    description: "Keeps Vencord's two YouTube embed switches. The video fix is not applied by this build.",
    authors: ["coolelectronics", "ImLvna", "Vendicated", "RiftCord"],

    cleanLink,

    start(ctx) {
        const fixBlockedEmbeds = !!ctx.option("fixBlockedEmbeds", true);
        const blockAds = !!ctx.option("blockAds", true);
        const rightClickCopy = ctx.option("rightClickCopy", true) !== false;
        const stripTrackingParams = ctx.option("stripTrackingParams", true) !== false;

        ctx.log(
            "betterYoutubeEmbeds: switches fixBlockedEmbeds=" + fixBlockedEmbeds +
                " blockAds=" + blockAds +
                "; this build does not rewrite Discord's player, so no change is made"
        );

        if (!rightClickCopy) return;

        const onContextMenu = event => {
            const target = event.target;
            if (!target || typeof target.closest !== "function") return;
            const link = target.closest(YOUTUBE_LINK);
            if (!link) return;

            event.preventDefault();
            event.stopPropagation();

            const href = link.getAttribute("href") || "";
            const text = cleanLink(href, stripTrackingParams);
            try {
                const clipboard = navigator.clipboard;
                if (clipboard && typeof clipboard.writeText === "function") {
                    clipboard.writeText(text).catch(() => {});
                }
            } catch {
                /* no clipboard in this window: the log line still has the link */
            }
            ctx.log("betterYoutubeEmbeds: copied", text);
        };

        document.addEventListener("contextmenu", onContextMenu, true);

        return () => {
            document.removeEventListener("contextmenu", onContextMenu, true);
        };
    }
};
