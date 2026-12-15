"use strict";
/*
 * RiftCord port of Vencord's FixSpotifyEmbeds plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord's whole plugin lives in Electron's main process: it finds the
 * Spotify embed frame, runs a small script inside it, and sets the volume of
 * every Audio object there.
 *
 * A RiftCord renderer plugin runs in Discord's page. The Spotify embed is a
 * frame on open.spotify.com, so the browser's same-origin rule keeps the page
 * out of it: no script and no volume value can reach that frame from here.
 *
 * So this port does not pretend. It keeps the Vencord option, so an imported
 * settings file still has its value, and it says in the log that the fix needs
 * the main process. The main-process side is a separate piece of work
 * (runtime/main/features.js), outside a plugin folder.
 */

module.exports = {
    name: "fixSpotifyEmbeds",
    displayName: "FixSpotifyEmbeds",
    description: "Sets the volume of Spotify embeds. Needs the main process, so it is off for now.",
    authors: ["Vendicated", "RiftCord"],

    start(ctx) {
        const volume = Number(ctx.option("volume", 10));
        ctx.log(
            "fixSpotifyEmbeds: volume setting is",
            volume + "%",
            "- the embed lives in another frame, so the volume change needs the Electron main process and is not applied yet"
        );
        // Nothing to undo: this port changes nothing in the page.
        return () => {};
    }
};
