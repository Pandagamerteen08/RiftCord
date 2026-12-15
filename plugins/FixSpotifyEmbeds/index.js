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
 * So this port does not pretend about the volume. It keeps the Vencord option
 * so an imported settings file still has its value, and it says in the log
 * that the volume fix needs the main process.
 *
 * Extra, not in Vencord (all local, nothing is sent):
 *   openButton    a small "Open in browser" chip over a Spotify embed, so the
 *                 track can be opened outside the frame when the volume is
 *                 too loud
 *   dimEmbed      a switch that lowers a Spotify embed's opacity until the
 *                 mouse is over it
 *   consoleHelper adds RiftCord.fixSpotifyEmbeds.status() for a one-line check
 */

const CHIP_CLASS = "riftcord-spotify-open";
const DIM_CLASS = "riftcord-spotify-dim";
const TYPES = ["track", "album", "playlist", "artist", "episode", "show"];

module.exports = {
    name: "fixSpotifyEmbeds",
    displayName: "FixSpotifyEmbeds",
    description: "Spotify embeds: volume needs the main process. Extra: open chip and dim mode.",
    authors: ["Vendicated", "RiftCord"],

    start(ctx) {
        const volume = Number(ctx.option("volume", 10));
        const openButton = ctx.option("openButton", false) === true;
        const dimEmbed = ctx.option("dimEmbed", false) === true;
        const consoleHelper = ctx.option("consoleHelper", true) !== false;

        const chips = new Map(); // iframe -> chip
        let timer = null;
        let observer = null;

        ctx.log(
            "fixSpotifyEmbeds: volume setting is",
            volume + "%",
            "- the embed lives in another frame, so the volume change needs the Electron main process and is not applied yet"
        );

        function embedUrl(src) {
            try {
                const url = new URL(src, window.location.href);
                if (url.hostname !== "open.spotify.com") return null;
                const parts = url.pathname.split("/").filter(Boolean);
                const kind = parts[0] && TYPES.includes(parts[0]) ? parts[0] : "track";
                const id = parts[1];
                if (!id) return url.toString();
                return "https://open.spotify.com/" + kind + "/" + id;
            } catch {
                return null;
            }
        }

        function addChip(frame) {
            if (chips.has(frame)) return;
            const link = embedUrl(frame.getAttribute("src") || frame.src || "");
            if (!link) return;

            const parent = frame.parentElement;
            if (!parent) return;

            const chip = document.createElement("button");
            chip.type = "button";
            chip.className = CHIP_CLASS;
            chip.textContent = "Open in browser";
            chip.title = "Open this Spotify link outside Discord";
            chip.addEventListener("click", event => {
                event.preventDefault();
                event.stopPropagation();
                try {
                    window.open(link, "_blank", "noopener");
                } catch (error) {
                    ctx.log("fixSpotifyEmbeds: open failed:", String(error));
                }
            });

            parent.appendChild(chip);
            chips.set(frame, chip);
        }

        function pass() {
            if (openButton) {
                for (const frame of document.querySelectorAll('iframe[src*="open.spotify.com"]')) {
                    addChip(frame);
                }
            }
            for (const frame of document.querySelectorAll('iframe[src*="open.spotify.com"]')) {
                frame.classList.toggle(DIM_CLASS, dimEmbed);
            }
        }

        function schedule() {
            if (timer) return;
            timer = setTimeout(() => {
                timer = null;
                pass();
            }, 300);
        }

        if (openButton || dimEmbed) {
            const style = [];
            if (dimEmbed) {
                style.push("." + DIM_CLASS + "{opacity:.45;transition:opacity .15s ease}");
                style.push("." + DIM_CLASS + ":hover{opacity:1}");
            }
            style.push(
                "." + CHIP_CLASS + "{position:absolute;right:8px;bottom:8px;z-index:5;",
                "font:500 11px/1 system-ui,sans-serif;color:#fff;background:rgba(0,0,0,.65);",
                "border:1px solid rgba(255,255,255,.25);border-radius:4px;padding:4px 7px;cursor:pointer}"
            );
            style.push("." + CHIP_CLASS + ":hover{background:#1db954;border-color:#1db954}");
            ctx.css("fixSpotifyEmbeds", style.join(""));

            pass();
            observer = new MutationObserver(schedule);
            observer.observe(document.body || document.documentElement, {
                childList: true,
                subtree: true
            });
        }

        if (consoleHelper) {
            window.RiftCord = window.RiftCord || {};
            window.RiftCord.fixSpotifyEmbeds = {
                status: () => ({
                    volumeOption: volume,
                    volumeApplied: false,
                    reason: "the embed is a cross-origin frame; the main process must set it",
                    openButton,
                    dimEmbed
                })
            };
        }

        return () => {
            if (observer) observer.disconnect();
            if (timer) clearTimeout(timer);
            for (const chip of chips.values()) chip.remove();
            chips.clear();
            for (const frame of document.querySelectorAll("." + DIM_CLASS)) {
                frame.classList.remove(DIM_CLASS);
            }
            ctx.removeCss("fixSpotifyEmbeds");
            if (consoleHelper && window.RiftCord) delete window.RiftCord.fixSpotifyEmbeds;
        };
    }
};
