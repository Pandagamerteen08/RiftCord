"use strict";
/*
 * RiftCord port of Vencord's VoiceChatDoubleClick plugin (folder vcDoubleClick).
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord rewrites the channel row's click handler so a voice or stage channel
 * needs a double click to join. RiftCord blocks the first click on the row
 * before Discord sees it, and lets the second click of a double click pass.
 *
 * The invite auto-join part of Vencord is not ported: that flag lives inside
 * Discord's invite handler, which cannot be reached from the page.
 *
 * RiftCord extras: the double-click window is an option, Shift or Alt can
 * still join at once, and a short hint names the rule the first click hits.
 */

const VOICE = 2;
const STAGE = 13;
const DOUBLE_CLICK_MS = 500;

module.exports = {
    name: "vcDoubleClick",
    displayName: "VcDoubleClick",
    description: "Join a voice or stage channel with a double click, so one click does not join.",
    authors: ["Vendicated", "D3SOX", "RiftCord"],
    aliases: ["voiceChatDoubleClick"],

    start(ctx) {
        const doubleClickMs = clamp(Number(ctx.option("doubleClickMs", DOUBLE_CLICK_MS)), 150, 1500);
        const shiftJoinsAtOnce = !!ctx.option("shiftJoinsAtOnce", false);
        const showHint = !!ctx.option("showHint", false);
        const hintMs = clamp(Number(ctx.option("hintMs", 1200)), 300, 5000);

        let channels = null;
        let selected = null;
        // channel id -> time of the last blocked click
        const lastBlocked = new Map();
        const timers = new Set();
        let hint = null;

        function clamp(value, min, max) {
            if (!Number.isFinite(value)) return min;
            return Math.min(max, Math.max(min, value));
        }

        function closeHint() {
            if (!hint) return;
            hint.remove();
            hint = null;
        }

        function say(text) {
            closeHint();
            hint = document.createElement("div");
            hint.className = "riftcord-vcdoubleclick-hint";
            hint.textContent = text;
            document.body.appendChild(hint);
            const id = setTimeout(() => {
                timers.delete(id);
                closeHint();
            }, hintMs);
            timers.add(id);
        }

        const stopWait = ctx.waitFor(
            () => ctx.webpack.findByProps("getChannel", "getChannels"),
            module => {
                channels = module;
                selected = ctx.webpack.findByProps("getVoiceChannelId", "getSelectedChannelId") || null;
                ctx.log("vcDoubleClick ready");
            },
            { interval: 500 }
        );

        function channelOf(id) {
            if (!channels) channels = ctx.webpack.findByProps("getChannel", "getChannels");
            if (!channels || typeof channels.getChannel !== "function") return null;
            try {
                return channels.getChannel(id);
            } catch {
                return null;
            }
        }

        function inThisVoiceChannel(id) {
            if (!selected) selected = ctx.webpack.findByProps("getVoiceChannelId", "getSelectedChannelId") || null;
            if (!selected || typeof selected.getVoiceChannelId !== "function") return false;
            try {
                return selected.getVoiceChannelId() === id;
            } catch {
                return false;
            }
        }

        const onClick = event => {
            const target = event.target;
            if (!target || typeof target.closest !== "function") return;

            const row = target.closest('[data-list-item-id^="channels___"]');
            if (!row) return;

            const id = (row.getAttribute("data-list-item-id") || "").replace("channels___", "");
            if (!/^\d{5,}$/.test(id)) return;

            const channel = channelOf(id);
            if (!channel) return;
            if (channel.type !== VOICE && channel.type !== STAGE) return;

            // A click inside the channel you are already in is a normal click.
            if (inThisVoiceChannel(id)) return;

            // Shift or Alt joins at once when the option is on.
            if (shiftJoinsAtOnce && (event.shiftKey || event.altKey)) {
                lastBlocked.delete(id);
                return;
            }

            // The second click of a double click arrives as detail 2.
            if (event.detail >= 2) {
                lastBlocked.delete(id);
                return;
            }

            // Some builds report every click as detail 1, so keep a short window.
            const previous = lastBlocked.get(id);
            const now = Date.now();
            if (previous && now - previous < doubleClickMs) {
                lastBlocked.delete(id);
                for (const other of lastBlocked.keys()) {
                    if (other !== id) lastBlocked.delete(other);
                }
                return;
            }
            lastBlocked.set(id, now);
            if (showHint && !previous) say("Double click to join");

            event.preventDefault();
            event.stopPropagation();
            if (typeof event.stopImmediatePropagation === "function") event.stopImmediatePropagation();
        };

        ctx.css(
            "vcDoubleClick",
            [
                ".riftcord-vcdoubleclick-hint{position:fixed;left:50%;bottom:18px;",
                "transform:translateX(-50%);z-index:2147483000;background:#1b1c20;",
                "color:#dbdee1;border:1px solid #2b2d31;border-radius:6px;",
                "padding:6px 10px;font:12px/1.4 system-ui,sans-serif;pointer-events:none}"
            ].join("")
        );

        document.addEventListener("click", onClick, true);
        if (!channels) ctx.log("vcDoubleClick: waiting for Discord's channel store");

        return () => {
            stopWait();
            document.removeEventListener("click", onClick, true);
            lastBlocked.clear();
            for (const id of timers) clearTimeout(id);
            timers.clear();
            closeHint();
            ctx.removeCss("vcDoubleClick");
        };
    }
};
