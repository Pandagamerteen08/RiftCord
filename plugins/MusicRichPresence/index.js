"use strict";
// Port of Vencord's MusicRichPresence (GPL-3.0-or-later).
//
// Shows the track you are playing on Last.fm or ListenBrainz as a Discord
// activity. The track data comes from the service's public API with your own
// username and, for Last.fm, your own API key. This port does the API path
// only: Vencord's HTML scraping lives in its native helper, and RiftCord has
// none. Without a key the plugin says so and does nothing.
//
// RiftCord extras: options refreshSeconds, statusSuffix and logTrackChanges, and
// a console helper RiftCord.musicRichPresence.current() / .refresh().

const DISCORD_APP_ID = "1108588077900898414";
// Snowflakes and tracks do not need the app asset uploader to work, but the
// large image does. If the uploader is missing, the plain cover URL is used.
const LASTFM_API = "https://ws.audioscrobbler.com/2.0/";
const LISTENBRAINZ_API = "https://api.listenbrainz.org";

const ACTIVITY_PLAYING = 0;
const ACTIVITY_LISTENING = 2;
const ACTIVITY_CUSTOM = 4;
const STATUS_DISPLAY = { off: 0, artist: 1, track: 2 };

module.exports = {
    name: "musicRichPresence",
    displayName: "MusicRichPresence",
    description: "Shows your Last.fm or ListenBrainz track as a Discord activity.",
    authors: ["Vini, Ven and Vencord contributors", "RiftCord"],

    start(ctx) {
        const opt = (key, fallback) => ctx.option(key, fallback);
        const backend = () => String(opt("scrobblerBackend", "lastfm"));
        const username = () => String(opt("username", "") || "").trim();

        let timer = null;
        let flux = null;
        let presence = null;
        let users = null;
        let assets = null;
        let stopped = false;
        let lastSent = "";
        let warnedNoKey = false;
        let lastTrackKey = "";
        let lastActivity = null;

        function base() {
            return backend() === "lastfm" ? "https://www.last.fm" : "https://listenbrainz.org";
        }

        function instanceApi() {
            const raw = String(opt("instanceAPIBaseUrl", "") || "").replace(/\/$/, "");
            return raw || LISTENBRAINZ_API;
        }

        async function fromLastFm() {
            const key = String(opt("apiKey", "") || "").trim();
            const user = username();
            if (!key) {
                if (!warnedNoKey) {
                    warnedNoKey = true;
                    ctx.log(
                        "musicRichPresence: no Last.fm API key. Add plugins.musicRichPresence.apiKey to settings.json."
                    );
                }
                return null;
            }
            const params = new URLSearchParams({
                method: "user.getrecenttracks",
                api_key: key,
                user,
                limit: "1",
                format: "json"
            });
            const response = await fetch(LASTFM_API + "?" + params);
            if (!response.ok) {
                ctx.log("musicRichPresence: Last.fm answered", response.status);
                return null;
            }
            const json = await response.json();
            if (json.error) {
                ctx.log("musicRichPresence: Last.fm error", json.message || json.error);
                return null;
            }
            const track = json.recenttracks && json.recenttracks.track && json.recenttracks.track[0];
            if (!track || !track["@attr"] || !track["@attr"].nowplaying) return null;

            const artist = (track.artist && track.artist["#text"]) || "Unknown";
            const album = (track.album && track.album["#text"]) || "";
            return {
                name: track.name || "Unknown",
                artist,
                album,
                trackURL: track.url,
                artistURL: base() + "/music/" + encodeURIComponent(artist),
                albumURL: album ? base() + "/music/" + encodeURIComponent(artist) + "/" + encodeURIComponent(album) : undefined,
                imageURL: Array.isArray(track.image)
                    ? (track.image.find(size => size.size === "large") || {}).text || undefined
                    : undefined
            };
        }

        async function fromListenBrainz() {
            const user = username();
            const response = await fetch(instanceApi() + "/1/user/" + encodeURIComponent(user) + "/playing-now");
            if (!response.ok) {
                ctx.log("musicRichPresence: ListenBrainz answered", response.status);
                return null;
            }
            const json = await response.json();
            const playing = json.playing_now && json.playing_now.payload && json.playing_now.payload[0];
            if (!playing) return null;
            const meta = playing.track_metadata || {};
            const extra = meta.additional_info || {};
            const artist = meta.artist_name || "Unknown";
            return {
                name: meta.track_name || "Unknown",
                artist,
                album: meta.release_name || "",
                trackURL: extra.track_mbid ? "https://musicbrainz.org/recording/" + extra.track_mbid : undefined,
                artistURL: extra.artist_mbids && extra.artist_mbids[0]
                    ? "https://musicbrainz.org/artist/" + extra.artist_mbids[0]
                    : undefined,
                imageURL: undefined
            };
        }

        async function trackData() {
            if (!username()) return null;
            if (backend() === "listenbrainz" || backend() === "listenbrainz-compatible") {
                return await fromListenBrainz();
            }
            return await fromLastFm();
        }

        function myId() {
            try {
                const user = users && users.getCurrentUser();
                return user ? user.id : null;
            } catch {
                return null;
            }
        }

        function hiddenByOtherActivity(myActivities) {
            if (opt("hideWithActivity", false)) {
                for (const activity of myActivities) {
                    if (activity.application_id !== DISCORD_APP_ID && activity.type !== ACTIVITY_CUSTOM) {
                        return true;
                    }
                }
            }
            if (opt("hideWithSpotify", true)) {
                for (const activity of myActivities) {
                    if (activity.type === ACTIVITY_LISTENING && activity.application_id !== DISCORD_APP_ID) {
                        return true;
                    }
                }
            }
            return false;
        }

        function statusName(track) {
            const custom = String(opt("statusName", "some music"))
                .replace(/\{artist\}/g, track.artist || "")
                .replace(/\{album\}/g, track.album || "")
                .replace(/\{title\}/g, track.name || "");
            switch (String(opt("nameFormat", "status-name"))) {
                case "artist-first":
                    return track.artist + " - " + track.name;
                case "song-first":
                    return track.name + " - " + track.artist;
                case "artist":
                    return track.artist;
                case "song":
                    return track.name;
                case "album":
                    return track.album || custom;
                default:
                    return custom;
            }
        }

        let cachedAsset = { key: "", id: null };

        async function assetId(key) {
            if (!assets || !key) return key;
            if (cachedAsset.key === key && cachedAsset.id) return cachedAsset.id;
            try {
                const ids = await assets.fetchAssetIds(DISCORD_APP_ID, [key]);
                const id = ids && ids[0];
                if (id) {
                    cachedAsset = { key, id };
                    return id;
                }
            } catch {
                // Fall back to the plain URL below.
            }
            return key;
        }

        async function buildActivity(track) {
            const showCover = !!opt("showAlbumCover", true);
            const image = showCover ? track.imageURL : undefined;
            const large =
                image || (await assetId(String(opt("scrobblerBackend", "lastfm")) + "-large"));

            const activity = {
                application_id: DISCORD_APP_ID,
                name: statusName(track) + String(opt("statusSuffix", "") || ""),
                details: track.name,
                state: track.artist,
                status_display_type:
                    STATUS_DISPLAY[String(opt("statusDisplayType", "artist"))] ?? STATUS_DISPLAY.artist,
                assets: {
                    large_image: large,
                    large_text: track.album || undefined
                },
                type: opt("useListeningStatus", false) ? ACTIVITY_LISTENING : ACTIVITY_PLAYING,
                flags: 1
            };

            if (opt("clickableLinks", true)) {
                activity.details_url = track.trackURL;
                activity.state_url = track.artistURL;
                if (track.album && track.albumURL) activity.assets.large_url = track.albumURL;
            }

            if (opt("shareUsername", false)) {
                const label = backend() === "lastfm" ? "Last.fm Profile" : "ListenBrainz Profile";
                activity.buttons = [label];
                activity.metadata = {
                    button_urls: [
                        backend() === "lastfm"
                            ? "https://www.last.fm/user/" + encodeURIComponent(username())
                            : "https://listenbrainz.org/user/" + encodeURIComponent(username())
                    ]
                };
            }

            if (opt("showLogo", true) && image) {
                activity.assets.small_image = await assetId(backend() + "-small");
                activity.assets.small_text = backend();
            }

            return activity;
        }

        function send(activity) {
            lastActivity = activity;
            if (!flux) return;
            const json = JSON.stringify(activity);
            if (json === lastSent) return;
            lastSent = json;
            flux.dispatch({
                type: "LOCAL_ACTIVITY_UPDATE",
                activity,
                socketId: "RiftCordMusic"
            });
        }

        async function update() {
            if (stopped) return;
            let activities = [];
            try {
                activities = presence ? presence.getActivities(myId()) || [] : [];
            } catch {
                activities = [];
            }
            if (hiddenByOtherActivity(activities)) {
                send(null);
                return;
            }
            let track;
            try {
                track = await trackData();
            } catch (error) {
                ctx.log("musicRichPresence: fetch failed:", String(error));
                return;
            }
            if (!track) {
                lastTrackKey = "";
                send(null);
                return;
            }
            const key = (track.artist || "") + " - " + (track.name || "");
            if (key !== lastTrackKey) {
                if (opt("logTrackChanges", false)) ctx.log("musicRichPresence track:", key);
                lastTrackKey = key;
            }
            send(await buildActivity(track));
        }

        // RiftCord extra: a small console helper to look at the current track.
        const helper = {
            current: () => ({
                backend: backend(),
                username: username() || null,
                track: lastTrackKey || null,
                activity: lastActivity
            }),
            refresh: () => update()
        };
        try {
            if (typeof window !== "undefined") {
                window.RiftCord = window.RiftCord || {};
                window.RiftCord.musicRichPresence = helper;
            }
        } catch {
            // The console helper is optional.
        }

        const stop = ctx.waitFor(
            () => {
                flux = ctx.webpack.findByProps("dispatch", "subscribe") || null;
                presence = ctx.webpack.findByProps("getActivities", "hasActivity") || null;
                users = ctx.webpack.findByProps("getCurrentUser", "getUser") || null;
                assets = ctx.webpack.findByProps("fetchAssetIds") || null;
                return flux ? flux : null;
            },
            () => {
                update();
                const refresh = Math.min(600, Math.max(5, Number(opt("refreshSeconds", 16)) || 16));
                timer = setInterval(update, refresh * 1000);
                ctx.log("musicRichPresence ready, backend:", backend());
            },
            {
                interval: 500,
                onTimeout: () => ctx.log("musicRichPresence: Discord modules not found, plugin idle")
            }
        );

        return () => {
            stopped = true;
            stop();
            if (timer) clearInterval(timer);
            send(null);
            try {
                if (
                    typeof window !== "undefined" &&
                    window.RiftCord &&
                    window.RiftCord.musicRichPresence === helper
                ) {
                    delete window.RiftCord.musicRichPresence;
                }
            } catch {
                // Nothing to clean.
            }
        };
    }
};
