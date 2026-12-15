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
 */

module.exports = {
    name: "betterYoutubeEmbeds",
    displayName: "BetterYoutubeEmbeds",
    description: "Keeps Vencord's two YouTube embed switches. The video fix is not applied by this build.",
    authors: ["coolelectronics", "ImLvna", "Vendicated", "RiftCord"],

    start(ctx) {
        const fixBlockedEmbeds = !!ctx.option("fixBlockedEmbeds", true);
        const blockAds = !!ctx.option("blockAds", true);

        ctx.log(
            "betterYoutubeEmbeds: switches fixBlockedEmbeds=" + fixBlockedEmbeds +
                " blockAds=" + blockAds +
                "; this build does not rewrite Discord's player, so no change is made"
        );

        // No timers, no patches: there is nothing to undo.
    }
};
