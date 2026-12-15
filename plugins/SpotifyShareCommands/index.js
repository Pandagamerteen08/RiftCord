"use strict";
// Port of Vencord's spotifyShareCommands (GPL-3.0-or-later).
//
// Vencord adds three slash commands, /track, /album and /artist, that send a
// link to what you are playing. RiftCord has no command API, so the same three
// words are read from the outgoing message and replaced with the link before
// Discord sends it. The Spotify state comes from Discord's own Spotify store.

const COMMANDS = ["track", "album", "artist"];

module.exports = {
    name: "spotifyShareCommands",
    displayName: "SpotifyShareCommands",
    description: "Turns /track, /album and /artist into a link to what you are playing on Spotify.",
    authors: ["katlyn", "RiftCord"],

    start(ctx) {
        let spotify = null;
        let actions = null;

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

        /** The link for one word, or null when there is nothing to share. */
        function linkFor(word, track) {
            if (!track) return null;
            if (word === "track") {
                // A local file has no id, so it cannot be linked.
                return track.id == null ? null : "https://open.spotify.com/track/" + track.id;
            }
            if (word === "album") {
                const id = track.album && track.album.id;
                return id ? "https://open.spotify.com/album/" + id : null;
            }
            if (word === "artist") {
                const artist = (track.artists || [])[0];
                return (artist && artist.external_urls && artist.external_urls.spotify) || null;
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
                            const match = /^\/(track|album|artist)\b\s*([\s\S]*)$/i.exec(message.content);
                            if (!match) return;

                            const word = match[1].toLowerCase();
                            const rest = match[2].trim();
                            const store = findSpotify();
                            const track = store ? store.getTrack() : null;
                            const link = linkFor(word, track);

                            if (!link) {
                                // Nothing to share: hold the message back instead
                                // of sending the word to the channel.
                                ctx.log(
                                    "spotifyShareCommands: no Spotify " +
                                        word +
                                        " to share, message not sent"
                                );
                                return Promise.resolve();
                            }

                            message.content = rest ? rest + " " + link : link;
                            ctx.log("spotifyShareCommands: /" + word + " -> " + link);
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
        };
    }
};
