"use strict";
/*
 * RiftCord plugin: SpotifyControls
 * Port of Vencord's SpotifyControls (Vencord contributors, GPL-3.0-or-later).
 * RiftCord is GPL-3.0-or-later too, so the licence matches.
 *
 * Vencord patches Discord's AccountPanel React component and the Spotify API
 * module with regular expressions. RiftCord does not rewrite module source,
 * so this port does two other things:
 *   1. It listens to Discord's own SPOTIFY_PLAYER_STATE flux event for the
 *      track, the position and the repeat/shuffle state.
 *   2. It puts its own player above the account panel with plain DOM.
 * Controls call the Spotify API module that Discord already loaded.
 *
 * RiftCord extras (not in Vencord):
 *   options `refreshMs`, `showAlbumArt`, `compactMode`, `showDeviceName`
 *   behaviour: a copy button that puts the track link on the clipboard
 */

const API_BASE = "https://api.spotify.com/v1/me/player";

// Material Rounded icon paths, the same ones Vencord uses.
const ICON = {
    play: "M8 6.82v10.36c0 .79.87 1.27 1.54.84l8.14-5.18c.62-.39.62-1.29 0-1.69L9.54 5.98C8.87 5.55 8 6.03 8 6.82z",
    pause: "M8 19c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2s-2 .9-2 2v10c0 1.1.9 2 2 2zm6-12v10c0 1.1.9 2 2 2s2-.9 2-2V7c0-1.1-.9-2-2-2s-2 .9-2 2z",
    prev: "M7 6c.55 0 1 .45 1 1v10c0 .55-.45 1-1 1s-1-.45-1-1V7c0-.55.45-1 1-1zm3.66 6.82l5.77 4.07c.66.47 1.58-.01 1.58-.82V7.93c0-.81-.91-1.28-1.58-.82l-5.77 4.07c-.57.4-.57 1.24 0 1.64z",
    next: "M7.58 16.89l5.77-4.07c.56-.4.56-1.24 0-1.63L7.58 7.11C6.91 6.65 6 7.12 6 7.93v8.14c0 .81.91 1.28 1.58.82zM16 7v10c0 .55.45 1 1 1s1-.45 1-1V7c0-.55-.45-1-1-1s-1 .45-1 1z",
    repeat: "M7 7h10v1.79c0 .45.54.67.85.35l2.79-2.79c.2-.2.2-.51 0-.71l-2.79-2.79c-.31-.31-.85-.09-.85.36V5H6c-.55 0-1 .45-1 1v4c0 .55.45 1 1 1s1-.45 1-1V7zm10 10H7v-1.79c0-.45-.54-.67-.85-.35l-2.79 2.79c-.2.2-.2.51 0 .71l2.79 2.79c.31.31.85.09.85-.36V19h11c.55 0 1-.45 1-1v-4c0-.55-.45-1-1-1s-1 .45-1 1v3z",
    shuffle: "M10.59 9.17L6.12 4.7c-.39-.39-1.02-.39-1.41 0-.39.39-.39 1.02 0 1.41l4.46 4.46 1.42-1.4zm4.76-4.32l1.19 1.19L4.7 17.88c-.39.39-.39 1.02 0 1.41.39.39 1.02.39 1.41 0L17.96 7.46l1.19 1.19c.31.31.85.09.85-.36V4.5c0-.28-.22-.5-.5-.5h-3.79c-.45 0-.67.54-.36.85zm-.52 8.56l-1.41 1.41 3.13 3.13-1.2 1.2c-.31.31-.09.85.36.85h3.79c.28 0 .5-.22.5-.5v-3.79c0-.45-.54-.67-.85-.35l-1.19 1.19-3.13-3.14z",
    // RiftCord: Material "link" path, for the copy button.
    link: "M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7c-2.76 0-5 2.24-5 5s2.24 5 5 5h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1zM8 13h8v-2H8v2zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4c2.76 0 5-2.24 5-5s-2.24-5-5-5z"
};

const panelState = {
    track: null,
    isPlaying: false,
    repeat: "off",
    shuffle: false,
    volume: 0,
    device: null,
    basePosition: 0,
    baseTime: 0
};

function position() {
    const extra = panelState.isPlaying ? Date.now() - panelState.baseTime : 0;
    return panelState.basePosition + extra;
}

function formatDuration(ms) {
    const total = Math.max(0, Math.floor(ms / 1000));
    const minutes = Math.floor(total / 60);
    const seconds = total % 60;
    return minutes + ":" + String(seconds).padStart(2, "0");
}

function svg(path, label) {
    return (
        '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-label="' +
        label + '" focusable="false"><path d="' + path + '"/></svg>'
    );
}

module.exports = {
    name: "spotifyControls",
    displayName: "SpotifyControls",
    description: "Adds a Spotify player above the account panel.",
    authors: ["Vendicated", "afn", "KraXen72", "Av32000", "nin0dev"],

    start(ctx) {
        let api = null;
        let socketModule = null;
        let dispatcher = null;
        let stateHandler = null;
        let deviceHandler = null;
        let root = null;
        let timer = null;
        let mountTimer = null;
        let dragging = false;

        // RiftCord extras. Every default keeps the player as it was.
        const ui = {
            refreshMs: Math.max(250, Number(ctx.option("refreshMs", 1000)) || 1000),
            showAlbumArt: ctx.option("showAlbumArt", true) !== false,
            compactMode: !!ctx.option("compactMode", false),
            showDeviceName: !!ctx.option("showDeviceName", false)
        };

        /* --- Discord modules ---------------------------------------------- */

        // The Spotify API wrapper has get, post and put, and takes
        // (accountId, accessToken, options). Nothing else in Discord does.
        function findApi() {
            if (api) return api;
            const all = ctx.webpack.findAll(
                e =>
                    e &&
                    typeof e.get === "function" &&
                    typeof e.post === "function" &&
                    typeof e.put === "function"
            );
            api = all.find(e => e.get.length === 3) || all[0] || null;
            if (!api) ctx.log("SpotifyControls: Spotify API module not found");
            return api;
        }

        function request(method, route, extra) {
            const module = findApi();
            if (!socketModule) socketModule = ctx.webpack.findByProps("getActiveSocketAndDevice");
            const active =
                socketModule && typeof socketModule.getActiveSocketAndDevice === "function"
                    ? socketModule.getActiveSocketAndDevice()
                    : null;
            const socket = active && active.socket;
            if (!module || !socket) {
                ctx.log("SpotifyControls: cannot send", method, route, "- not connected to Spotify");
                return Promise.resolve();
            }

            const options = { url: API_BASE + route, ...(extra || {}) };
            if (panelState.device && panelState.device.is_active) {
                options.query = { ...(options.query || {}), device_id: panelState.device.id };
            }

            try {
                return Promise.resolve(
                    module[method](socket.accountId, socket.accessToken, options)
                ).catch(error => {
                    ctx.log("SpotifyControls:", method, route, "failed:", String(error));
                });
            } catch (error) {
                ctx.log("SpotifyControls:", method, route, "threw:", String(error));
                return Promise.resolve();
            }
        }

        /** Copy text, with a fallback for a window where the clipboard API is blocked. */
        function copyText(text) {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                return navigator.clipboard.writeText(text).catch(() => writeWithArea(text));
            }
            writeWithArea(text);
            return Promise.resolve();
        }

        function writeWithArea(text) {
            const area = document.createElement("textarea");
            area.value = text;
            area.style.position = "fixed";
            area.style.opacity = "0";
            document.body.appendChild(area);
            area.select();
            try {
                document.execCommand("copy");
            } catch {
                /* nothing else to try */
            }
            area.remove();
        }

        /** RiftCord extra: the plain link to the track that is playing. */
        function trackLink(track) {
            if (!track) return null;
            if (track.id) return "https://open.spotify.com/track/" + track.id;
            if (track.uri) return "https://open.spotify.com/track/" + String(track.uri).split(":").pop();
            return null;
        }

        function copyTrackLink() {
            const link = trackLink(panelState.track);
            if (!link) {
                ctx.log("SpotifyControls: no track to copy");
                return;
            }
            copyText(link);
            ctx.log("SpotifyControls: copied", link);
        }

        function openExternal(path) {
            const useUri = ctx.option("useSpotifyUris", false);
            const url = useUri
                ? "spotify:" + path.replace(/^\//, "").replace(/\//g, ":")
                : "https://open.spotify.com" + path;
            const link = document.createElement("a");
            link.href = url;
            link.target = "_blank";
            link.rel = "noreferrer";
            document.body.appendChild(link);
            link.click();
            link.remove();
        }

        /* --- Controls ----------------------------------------------------- */

        const controls = {
            prev() {
                // Restart the track when it has played for more than 3 seconds.
                if (ctx.option("previousButtonRestartsTrack", true) && position() > 3000) {
                    this.seek(0);
                    return;
                }
                request("post", "/previous");
            },
            next() {
                request("post", "/next");
            },
            toggle() {
                const now = position();
                const playing = !panelState.isPlaying;
                panelState.isPlaying = playing;
                panelState.basePosition = now;
                panelState.baseTime = Date.now();
                request("put", playing ? "/play" : "/pause");
                render();
            },
            setShuffle(value) {
                panelState.shuffle = value;
                request("put", "/shuffle", { query: { state: value } });
                render();
            },
            setRepeat(value) {
                panelState.repeat = value;
                request("put", "/repeat", { query: { state: value } });
                render();
            },
            seek(ms) {
                panelState.basePosition = ms;
                panelState.baseTime = Date.now();
                request("put", "/seek", { query: { position_ms: Math.round(ms) } });
            }
        };

        function nextRepeat() {
            if (panelState.repeat === "off") return "context";
            if (panelState.repeat === "context") return "track";
            return "off";
        }

        /* --- The player ---------------------------------------------------- */

        function build() {
            root = document.createElement("div");
            root.id = "riftcord-spotify";
            root.innerHTML = [
                '<div class="rc-sp-head">',
                '<img class="rc-sp-art" alt="" />',
                '<div class="rc-sp-meta">',
                '<div class="rc-sp-title"></div>',
                '<div class="rc-sp-artists"></div>',
                '<div class="rc-sp-device"></div>',
                "</div></div>",
                '<div class="rc-sp-seek">',
                '<span class="rc-sp-time rc-sp-left">0:00</span>',
                '<input class="rc-sp-range" type="range" min="0" max="1000" value="0" />',
                '<span class="rc-sp-time rc-sp-right">0:00</span>',
                "</div>",
                '<div class="rc-sp-buttons">',
                '<button data-act="shuffle" title="Shuffle">' + svg(ICON.shuffle, "shuffle") + "</button>",
                '<button data-act="prev" title="Previous">' + svg(ICON.prev, "previous") + "</button>",
                '<button data-act="toggle" title="Play or pause">' + svg(ICON.play, "play") + "</button>",
                '<button data-act="next" title="Next">' + svg(ICON.next, "next") + "</button>",
                '<button data-act="repeat" title="Repeat">' + svg(ICON.repeat, "repeat") + "</button>",
                '<button data-act="copy" title="Copy track link">' + svg(ICON.link, "copy track link") + "</button>",
                "</div>"
            ].join("");

            root.addEventListener("click", event => {
                const button = event.target.closest("button[data-act]");
                if (!button) {
                    const art = event.target.closest(".rc-sp-art, .rc-sp-title");
                    const track = panelState.track;
                    if (art && track && track.album && track.album.id) {
                        openExternal("/album/" + track.album.id);
                    }
                    return;
                }
                const act = button.dataset.act;
                if (act === "shuffle") controls.setShuffle(!panelState.shuffle);
                else if (act === "prev") controls.prev();
                else if (act === "next") controls.next();
                else if (act === "toggle") controls.toggle();
                else if (act === "repeat") controls.setRepeat(nextRepeat());
                else if (act === "copy") copyTrackLink();
            });

            const range = root.querySelector(".rc-sp-range");
            range.addEventListener("pointerdown", () => {
                dragging = true;
            });
            range.addEventListener("pointerup", () => {
                dragging = false;
            });
            range.addEventListener("input", () => {
                const track = panelState.track;
                if (!track) return;
                const ms = (Number(range.value) / 1000) * track.duration;
                root.querySelector(".rc-sp-left").textContent = formatDuration(ms);
            });
            range.addEventListener("change", () => {
                const track = panelState.track;
                if (!track) return;
                controls.seek((Number(range.value) / 1000) * track.duration);
            });

            // Right-click a track name to copy it, as Vencord's menu does.
            root.addEventListener("contextmenu", event => {
                const track = panelState.track;
                if (!track || !event.target.closest(".rc-sp-art, .rc-sp-title")) return;
                event.preventDefault();
                const text = track.name + " — " + (track.artists || []).map(a => a.name).join(", ");
                if (navigator.clipboard) navigator.clipboard.writeText(text).catch(() => {});
                ctx.log("SpotifyControls: copied track name");
            });
        }

        function render() {
            if (!root) return;
            const track = panelState.track;
            root.classList.toggle("rc-sp-hidden", !track);
            root.classList.toggle("rc-sp-hover-only", !!ctx.option("hoverControls", false));
            root.classList.toggle("rc-sp-compact", ui.compactMode);
            root.classList.toggle("rc-sp-no-art", !ui.showAlbumArt);
            if (!track) return;

            const art = root.querySelector(".rc-sp-art");
            const image = track.album && track.album.image ? track.album.image.url : "";
            if (ui.showAlbumArt && image && art.src !== image) art.src = image;
            art.title = track.album ? track.album.name : "";

            // RiftCord extra: name the device that is playing, when asked.
            const deviceLine = root.querySelector(".rc-sp-device");
            deviceLine.textContent =
                ui.showDeviceName && panelState.device
                    ? String(panelState.device.name || panelState.device.id || "")
                    : "";

            root.querySelector(".rc-sp-title").textContent = track.name;
            root.querySelector(".rc-sp-artists").textContent = (track.artists || [])
                .map(artist => artist.name)
                .join(", ");

            root.querySelector('[data-act="toggle"]').innerHTML = svg(
                panelState.isPlaying ? ICON.pause : ICON.play,
                panelState.isPlaying ? "pause" : "play"
            );
            root.querySelector('[data-act="shuffle"]').classList.toggle("rc-sp-on", panelState.shuffle);
            root.querySelector('[data-act="repeat"]').classList.toggle(
                "rc-sp-on",
                panelState.repeat !== "off"
            );
            root.querySelector('[data-act="repeat"]').title =
                panelState.repeat === "track" ? "Repeat one" : "Repeat";

            const range = root.querySelector(".rc-sp-range");
            const total = track.duration || 0;
            if (!dragging && total) {
                const now = Math.min(position(), total);
                range.value = String(Math.round((now / total) * 1000));
                root.querySelector(".rc-sp-left").textContent = formatDuration(now);
            }
            root.querySelector(".rc-sp-right").textContent = formatDuration(total);
        }

        function mount() {
            if (!document.body) return;
            const panels = document.querySelector('[class*="panels_"]');
            if (!panels) return;
            if (!root) build();
            if (!panels.contains(root)) panels.insertBefore(root, panels.firstChild);
        }

        function style() {
            ctx.css(
                "spotifyControls",
                [
                    "#riftcord-spotify{margin:0 8px 8px;padding:8px;border-radius:8px;",
                    "background:var(--background-secondary-alt,#2b2d31);color:var(--text-normal,#dbdee1);",
                    "font:12px/1.2 var(--font-primary,system-ui,sans-serif);user-select:none}",
                    "#riftcord-spotify.rc-sp-hidden{display:none}",
                    ".rc-sp-head{display:flex;gap:8px;align-items:center;margin-bottom:6px}",
                    ".rc-sp-art{width:36px;height:36px;border-radius:4px;object-fit:cover;cursor:pointer}",
                    ".rc-sp-meta{min-width:0;flex:1}",
                    ".rc-sp-title{font-weight:600;white-space:nowrap;overflow:hidden;",
                    "text-overflow:ellipsis;cursor:pointer}",
                    ".rc-sp-artists{opacity:.7;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
                    ".rc-sp-device{font-size:10px;opacity:.55;white-space:nowrap;overflow:hidden;",
                    "text-overflow:ellipsis}",
                    ".rc-sp-device:empty{display:none}",
                    ".rc-sp-compact{margin:0 6px 4px;padding:5px}",
                    ".rc-sp-compact .rc-sp-seek{display:none}",
                    ".rc-sp-compact .rc-sp-art{width:24px;height:24px}",
                    ".rc-sp-no-art .rc-sp-art{display:none}",
                    ".rc-sp-seek{display:flex;align-items:center;gap:6px}",
                    ".rc-sp-time{font-size:10px;opacity:.7;min-width:28px;text-align:center}",
                    ".rc-sp-range{flex:1;height:3px;appearance:none;border-radius:2px;",
                    "background:var(--background-modifier-accent,#4f545c);cursor:pointer}",
                    ".rc-sp-range::-webkit-slider-thumb{appearance:none;width:10px;height:10px;",
                    "border-radius:50%;background:var(--text-normal,#dbdee1)}",
                    ".rc-sp-buttons{display:flex;justify-content:space-around;align-items:center;margin-top:4px}",
                    ".rc-sp-buttons button{background:none;border:0;padding:2px;color:inherit;",
                    "opacity:.75;cursor:pointer;display:flex;align-items:center}",
                    ".rc-sp-buttons button:hover{opacity:1}",
                    ".rc-sp-buttons button.rc-sp-on{color:#1db954;opacity:1}",
                    ".rc-sp-hover-only .rc-sp-buttons{height:0;opacity:0;pointer-events:none;",
                    "transition:height .2s,opacity .2s}",
                    ".rc-sp-hover-only:hover .rc-sp-buttons{height:28px;opacity:1;pointer-events:auto}"
                ].join("")
            );
        }

        /* --- Wiring -------------------------------------------------------- */

        style();

        // Flux: Discord sends the player state here when a track changes.
        const stopFlux = ctx.waitFor(
            () => {
                dispatcher = ctx.webpack.findByProps("subscribe", "unsubscribe", "dispatch");
                return dispatcher;
            },
            () => {
                stateHandler = event => {
                    panelState.track = event.track || null;
                    panelState.device = event.device || null;
                    panelState.isPlaying = !!event.isPlaying;
                    panelState.repeat = event.actual_repeat || event.repeat || "off";
                    panelState.shuffle = !!event.shuffle;
                    panelState.volume = event.volumePercent || 0;
                    panelState.basePosition = event.position || 0;
                    panelState.baseTime = Date.now();
                    // Vencord adds shuffle and repeat to this event with a patch.
                    // Without that patch Discord does not always send them.
                    ctx.log("SpotifyControls: player state", panelState.track ? panelState.track.name : "none");
                    render();
                };

                deviceHandler = event => {
                    const devices = (event && event.devices) || [];
                    panelState.device = devices.find(d => d.is_active) || devices[0] || null;
                };

                dispatcher.subscribe("SPOTIFY_PLAYER_STATE", stateHandler);
                dispatcher.subscribe("SPOTIFY_SET_DEVICES", deviceHandler);
            },
            { interval: 500, timeout: 120_000 }
        );

        mount();
        mountTimer = setInterval(mount, 2000);
        timer = setInterval(() => {
            if (panelState.isPlaying) render();
        }, ui.refreshMs);

        render();

        return () => {
            stopFlux();
            if (mountTimer) clearInterval(mountTimer);
            if (timer) clearInterval(timer);
            if (dispatcher) {
                try {
                    if (stateHandler) dispatcher.unsubscribe("SPOTIFY_PLAYER_STATE", stateHandler);
                    if (deviceHandler) dispatcher.unsubscribe("SPOTIFY_SET_DEVICES", deviceHandler);
                } catch (error) {
                    ctx.log("SpotifyControls: unsubscribe failed:", String(error));
                }
            }
            if (root) root.remove();
            ctx.removeCss("spotifyControls");
            root = null;
        };
    }
};
