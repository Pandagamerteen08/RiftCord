"use strict";
// Port of Vencord's spotifyShareCommands (GPL-3.0-or-later).
//
// Vencord adds three slash commands, /track, /album and /artist, that send a
// link to what you are playing. RiftCord has no command API, so the same three
// words are read from the outgoing message and replaced with the link before
// Discord sends it. The Spotify state comes from Discord's own Spotify store.
//
// RiftCord extras: `format` ("link" or "markdown"), `aliases` for /tr, /al and
// /ar, `keepText` to keep or drop the words after the command, and `showHint`,
// which shows a short "nothing playing" hint when there is nothing to share.

const COMMANDS = ["track", "album", "artist"];

module.exports = {
    name: "spotifyShareCommands",
    displayName: "SpotifyShareCommands",
    description: "Turns /track, /album and /artist into a link to what you are playing on Spotify.",
    authors: ["katlyn", "RiftCord"],

    start(ctx) {
        let spotify = null;
        let actions = null;

        const format = String(ctx.option("format", "link")) === "markdown" ? "markdown" : "link";
        const aliases = !!ctx.option("aliases", true);
        const keepText = !!ctx.option("keepText", true);
        const showHint = !!ctx.option("showHint", true);

        const ALIAS = { tr: "track", al: "album", ar: "artist" };

        let toastNode = null;
        let toastTimer = null;

        ctx.css(
            "spotifyShareCommands",
            [
                "#riftcord-spotify-hint{position:fixed;right:18px;bottom:84px;z-index:2147483000;",
                "padding:4px 10px;border-radius:10px;font:600 12px/16px system-ui,sans-serif;",
                "color:#fff;background:rgba(30,215,96,.92);pointer-events:none}"
            ].join("")
        );

        function hint(text) {
            if (!showHint) return;
            if (!toastNode) {
                toastNode = document.createElement("div");
                toastNode.id = "riftcord-spotify-hint";
                (document.body || document.documentElement).appendChild(toastNode);
            }
            toastNode.textContent = text;
            if (toastTimer) clearTimeout(toastTimer);
            toastTimer = setTimeout(() => {
                if (toastNode) toastNode.remove();
                toastNode = null;
                toastTimer = null;
            }, 2000);
        }

        function findSpotify() {
            if (spotify) return spotify;
            spotify = ctx.webpack.find(
                exports =>
                    exports &&
                    typeof exports.getTrack === "function" &&
                    typeof exports.getActivity === "function"
            );
            return spotify || null;
        }

        /** The link for one word as { url, label }, or null when there is nothing to share. */
        function linkFor(word, track) {
            if (!track) return null;
            if (word === "track") {
                // A local file has no id, so it cannot be linked.
                return track.id == null
                    ? null
                    : { url: "https://open.spotify.com/track/" + track.id, label: track.name || "Track" };
            }
            if (word === "album") {
                const album = track.album || {};
                if (!album.id) return null;
                return { url: "https://open.spotify.com/album/" + album.id, label: album.name || "Album" };
            }
            if (word === "artist") {
                const artist = (track.artists || [])[0];
                const url = artist && artist.external_urls && artist.external_urls.spotify;
                return url ? { url, label: artist.name || "Artist" } : null;
            }
            return null;
        }

        const cancelPatch = ctx.waitFor(
            () => ctx.webpack.findByProps("sendMessage", "editMessage", "deleteMessage"),
            module => {
                actions = module;

                try {
                    ctx.patch(actions, "sendMessage", {
                        before(args) {
                            const message = args[1];
                            if (!message || typeof message.content !== "string") return;

                            // "/track please" -> "please <link>"
                            const match = /^\/(track|album|artist|tr|al|ar)\b\s*([\s\S]*)$/i.exec(message.content);
                            if (!match) return;

                            let word = match[1].toLowerCase();
                            if (ALIAS[word]) {
                                if (!aliases) return;
                                word = ALIAS[word];
                            }
                            const rest = match[2].trim();
                            const store = findSpotify();
                            const track = store ? store.getTrack() : null;
                            const found = linkFor(word, track);

                            if (!found) {
                                // Nothing to share: hold the message back instead
                                // of sending the word to the channel, and say so
                                // in a short hint.
                                hint("Nothing playing on Spotify to share");
                                ctx.log(
                                    "spotifyShareCommands: no Spotify " +
                                        word +
                                        " to share, message not sent"
                                );
                                return Promise.resolve();
                            }

                            const link =
                                format === "markdown"
                                    ? "[" + found.label + "](" + found.url + ")"
                                    : found.url;
                            message.content = keepText && rest ? rest + " " + link : link;
                            ctx.log("spotifyShareCommands: /" + word + " -> " + found.url);
                        }
                    });
                } catch (error) {
                    ctx.log("spotifyShareCommands: cannot patch sendMessage:", String(error));
                }
            },
            { interval: 300, onTimeout: () => ctx.log("spotifyShareCommands: send path not found, plugin off") }
        );

        return () => {
            cancelPatch();
            spotify = null;
            if (toastTimer) clearTimeout(toastTimer);
            if (toastNode) toastNode.remove();
            toastNode = null;
            toastTimer = null;
            ctx.removeCss("spotifyShareCommands");
        };
    }
};
