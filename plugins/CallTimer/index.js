"use strict";
/*
 * RiftCord port of Vencord's CallTimer plugin (src/plugins/callTimer),
 * GPL-3.0-or-later.
 *
 * Shows how long you have been in the voice call, next to the call buttons in
 * the user panel. The timer reads Discord's own voice state, so it shows the
 * real connect time and not the time the window was drawn.
 *
 * Difference from Vencord: Vencord patches Discord's React code to put the text
 * in the RTC connection menu and the voice member hover card. RiftCord adds a
 * small DOM node in the call button row instead, which needs no source patch
 * and is removed again when the plugin stops. The hover card part
 * (showInHoverCard) is not built yet.
 *
 * RiftCord extras (not in Vencord):
 *   - showSeconds: set it to false for a shorter timer (hours and minutes only).
 *   - warnAfterMinutes: after this many minutes the timer turns amber. 0 is off.
 *   - copyOnClick: a click on the timer copies "1h 02m 33s" to the clipboard.
 */

const STYLE = "riftcord-callTimer";
const NODE_ID = "riftcord-call-timer";

const CSS = [
    "#" + NODE_ID + "{display:inline-flex;align-items:center;height:20px;padding:0 6px;",
    "border-radius:4px;background:rgba(0,0,0,.25);color:#dbdee1;",
    "font:500 12px/1 ui-monospace,SFMono-Regular,Menlo,monospace;white-space:nowrap;margin-left:4px}"
].join("");

function two(value) {
    return String(value).padStart(2, "0");
}

/** Same two shapes Vencord offers: "30d 23:00:42" and "30d 23h 00m 42s". */
function formatDuration(ms, human, showSeconds = true) {
    const total = Math.max(0, Math.floor(ms / 1000));
    const days = Math.floor(total / 86400);
    const hours = Math.floor((total % 86400) / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = total % 60;

    if (human) {
        const parts = [];
        if (days) parts.push(days + "d");
        if (days || hours) parts.push(hours + "h");
        if (days || hours || minutes || !showSeconds) parts.push(two(minutes) + "m");
        if (showSeconds) parts.push(two(seconds) + "s");
        return parts.join(" ");
    }

    return (days ? days + "d " : "") + two(hours) + ":" + two(minutes) +
        (showSeconds ? ":" + two(seconds) : "");
}

/** The row that holds the disconnect/mute buttons, or the connection block. */
function findRow() {
    const connection = document.querySelector('[class*="rtcConnection"]');
    if (connection && connection.parentElement) return connection.parentElement;

    for (const button of document.querySelectorAll("button[aria-label]")) {
        const label = (button.getAttribute("aria-label") || "").toLowerCase();
        if (label.includes("disconnect") || label.includes("leave call")) {
            return button.parentElement;
        }
    }
    return null;
}

module.exports = {
    name: "callTimer",
    displayName: "CallTimer",
    description: "Shows how long you have been in the current voice call.",
    authors: ["Vendicated", "RiftCord"],

    formatDuration,

    start(ctx) {
        ctx.css(STYLE, CSS);

        let node = null;
        let seenAt = 0;
        let loggedHoverCard = false;
        let lastText = "";

        const removeNode = () => {
            if (node) {
                node.remove();
                node = null;
            }
            lastText = "";
        };

        const onCopy = () => {
            if (!node) return;
            try {
                const clipboard = navigator.clipboard;
                if (clipboard && typeof clipboard.writeText === "function") {
                    clipboard.writeText(lastText).catch(() => {});
                }
            } catch {
                /* no clipboard: the log line still shows the text */
            }
            ctx.log("callTimer copied", lastText);
        };

        const tick = () => {
            const selectedChannel = ctx.webpack.findByProps("getVoiceChannelId");
            const channelId = selectedChannel ? selectedChannel.getVoiceChannelId() : undefined;

            if (!channelId) {
                seenAt = 0;
                removeNode();
                return;
            }

            if (!seenAt) seenAt = Date.now();

            let connectedAt = null;
            try {
                const voiceStates = ctx.webpack.findByProps("getVoiceStateForChannel");
                const state = voiceStates ? voiceStates.getVoiceStateForChannel(channelId) : null;
                if (state && state.connectedAt) connectedAt = state.connectedAt * 1000;
            } catch {
                /* the store may not be ready yet */
            }

            const human = ctx.option("format", "stopwatch") === "human";
            const showSeconds = ctx.option("showSeconds", true) !== false;
            const copyOnClick = ctx.option("copyOnClick", true) !== false;
            const warnAfter = Number(ctx.option("warnAfterMinutes", 0)) || 0;
            const elapsed = connectedAt ? Date.now() - connectedAt : Date.now() - seenAt;
            const text = formatDuration(elapsed, human, showSeconds);

            if (!node) {
                const row = findRow();
                if (!row) return;
                node = document.createElement("span");
                node.id = NODE_ID;
                node.title = "Time in this voice call";
                row.insertBefore(node, row.firstChild);
                node.addEventListener("click", onCopy);
            }
            if (lastText !== text) {
                lastText = text;
                node.textContent = text;
                node.title = copyOnClick ? "Time in this voice call. Click to copy." : "Time in this voice call";
            }
            node.style.color = warnAfter > 0 && elapsed >= warnAfter * 60000 ? "#faa61a" : "";
            node.style.cursor = copyOnClick ? "pointer" : "";

            if (!loggedHoverCard && ctx.option("showInHoverCard", true) === true) {
                loggedHoverCard = true;
                ctx.log("callTimer: showInHoverCard is on, but the hover card is not built yet");
            }
        };

        tick();
        const timer = setInterval(tick, 1000);

        return () => {
            clearInterval(timer);
            if (node) node.removeEventListener("click", onCopy);
            removeNode();
            ctx.removeCss(STYLE);
        };
    }
};
