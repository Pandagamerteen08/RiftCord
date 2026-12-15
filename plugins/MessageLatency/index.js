"use strict";
// Port of Vencord's MessageLatency (GPL-3.0-or-later).
// Shows a small bar icon on a message when it came from the gateway late.
// The delay is the message id's snowflake time minus the nonce's, the same sum
// Vencord does.
//
// RiftCord extras: options ignoreBots, titlePrefix and highlightColor, and a
// click on a badge copies its delay text to the clipboard.

const ROW = 'li[id^="chat-messages-"]';
const EPHEMERAL = 64;
// Old Discord Android clients are about 17 days behind.
const DISCORD_KT_DELAY = 1471228928;
const TROLL_LIMIT = 2 * 60 * 1000;

function snowflakeTime(id) {
    try {
        if (!/^\d{5,}$/.test(String(id))) return null;
        return Number(BigInt(id) >> 22n) + 1420070400000;
    } catch {
        return null;
    }
}

function rowIds(row) {
    const match = /^chat-messages-(\d+)-(\d+)$/.exec(row.id || "");
    return match ? { channelId: match[1], messageId: match[2] } : null;
}

/** "3 minutes and 2 seconds" - same wording as Vencord. */
function stringDelta(delta, showMillis) {
    const diff = {
        days: Math.floor(delta / 86400000),
        hours: Math.floor((delta / 3600000) % 24),
        minutes: Math.floor((delta / 60000) % 60),
        seconds: Math.floor((delta / 1000) % 60),
        milliseconds: Math.floor(delta % 1000)
    };
    let out = "";
    for (const key of Object.keys(diff)) {
        const value = diff[key];
        if (value <= 0) continue;
        const part = value + " " + (value > 1 ? key : key.slice(0, -1));
        if (out === "") out = part;
        else {
            const joinWithAnd = showMillis ? key === "milliseconds" : key === "seconds";
            out += (joinWithAnd ? " and " : " ") + part;
        }
    }
    return out || "0 seconds";
}

module.exports = {
    name: "messageLatency",
    displayName: "MessageLatency",
    description: "Marks messages that took longer than your threshold to arrive.",
    authors: ["arHSM", "RiftCord"],

    start(ctx) {
        let messages = null;
        let users = null;
        let warned = false;

        ctx.css(
            "messageLatency",
            [
                ".riftcord-latency{display:inline-flex;align-items:center;margin-right:6px;",
                "vertical-align:-1px;opacity:.85;cursor:pointer}",
                ".riftcord-latency:hover{opacity:1}"
            ].join("")
        );

        function badgeInfo(message) {
            const latency = Number(ctx.option("latency", 2)) * 1000;
            const showMillis = !!ctx.option("showMillis", false);
            const detectKotlin = !!ctx.option("detectDiscordKotlin", true);
            const ignoreSelf = !!ctx.option("ignoreSelf", false);
            const ignoreBots = !!ctx.option("ignoreBots", true);

            if (!message || !message.nonce) return null;
            if (ignoreBots && message.author && message.author.bot) return null;
            if ((message.flags & EPHEMERAL) === EPHEMERAL) return null;
            if (ignoreSelf && users && message.author && message.author.id === currentUserId()) return null;

            const sent = snowflakeTime(message.id);
            const started = snowflakeTime(message.nonce);
            if (sent === null || started === null) return null;

            let delta = sent - started;
            if (!showMillis) delta = Math.round(delta / 1000) * 1000;

            let kotlin = false;
            if (-delta >= DISCORD_KT_DELAY - 86400000) {
                kotlin = detectKotlin;
                delta += DISCORD_KT_DELAY;
            }

            const abs = Math.abs(delta);
            const ahead = abs !== delta;
            const text = abs >= latency ? stringDelta(abs, showMillis) : null;
            if (abs < latency && !kotlin) return null;

            if (!text) {
                return { text: "User is suspected to be on an old Discord Android client", fill: "status-positive" };
            }

            let fill;
            if (kotlin) fill = "status-positive";
            else if (delta >= TROLL_LIMIT || ahead) fill = "text-muted";
            else if (delta >= latency * 2) fill = "status-danger";
            else fill = "status-warning";

            const tooltip =
                (ahead
                    ? "This user's clock is " + text + " ahead."
                    : "This message was sent with a delay of " + text + ".") +
                (kotlin ? " User is suspected to be on an old Discord Android client." : "");

            return { text: tooltip, fill };
        }

        function currentUserId() {
            try {
                const user = users && users.getCurrentUser();
                return user ? user.id : null;
            } catch {
                return null;
            }
        }

        function decorate(row) {
            if (!row || row.querySelector(".riftcord-latency")) return;
            const ids = rowIds(row);
            if (!ids) return;

            let message;
            try {
                message = messages && messages.getMessage(ids.channelId, ids.messageId);
            } catch {
                return;
            }
            const info = badgeInfo(message);
            if (!info) return;

            const prefix = String(ctx.option("titlePrefix", "") || "");
            const title = prefix ? prefix + info.text : info.text;
            const customColor = String(ctx.option("highlightColor", "") || "").trim();
            const fill = customColor ? "currentColor" : "var(--" + info.fill + ",currentColor)";

            const wrap = document.createElement("span");
            wrap.className = "riftcord-latency";
            wrap.title = title;
            wrap.setAttribute("role", "img");
            wrap.setAttribute("aria-label", title);
            if (customColor) wrap.style.color = customColor;
            wrap.innerHTML =
                '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="12" height="12" fill="none">' +
                '<path fill="' + fill + '" d="M4.8 12c0-.44-.29-.8-.64-.8H2.24c-.35 0-.64.36-.64.8v1.6c0 .44.29.8.64.8h1.92c.35 0 .64-.36.64-.8V12Z"/>' +
                '<path fill="' + fill + '" opacity=".75" d="M9.6 7.13c0-.4-.29-.73-.64-.73H7.04c-.35 0-.64.33-.64.73v6.55c0 .4.29.72.64.72h1.92c.35 0 .64-.32.64-.72V7.13Z"/>' +
                '<path fill="' + fill + '" opacity=".5" d="M14.4 2.31c0-.39-.29-.71-.64-.71h-1.92c-.35 0-.64.32-.64.71v11.38c0 .39.29.71.64.71h1.92c.35 0 .64-.32.64-.71V2.31Z"/>' +
                "</svg>";

            // RiftCord extra: click the badge to copy the delay text.
            wrap.addEventListener("click", () => {
                let copied = false;
                try {
                    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
                        navigator.clipboard.writeText(title);
                        copied = true;
                    }
                } catch {
                    copied = false;
                }
                ctx.log(copied ? "messageLatency copied:" : "messageLatency value:", title);
            });

            const header = row.querySelector('[class*="header"]');
            const place = header || row;
            place.insertBefore(wrap, place.firstChild);
        }

        const observer = new MutationObserver(records => {
            for (const record of records) {
                for (const node of record.addedNodes) {
                    if (node.nodeType !== 1) continue;
                    if (node.matches && node.matches(ROW)) decorate(node);
                    else if (node.querySelectorAll) {
                        for (const row of node.querySelectorAll(ROW)) decorate(row);
                    }
                }
            }
        });

        const stop = ctx.waitFor(
            () => {
                messages = ctx.webpack.findByProps("getMessage", "getMessages") || null;
                users = ctx.webpack.findByProps("getCurrentUser", "getUser") || null;
                return messages ? messages : null;
            },
            () => {
                observer.observe(document.body || document.documentElement, {
                    childList: true,
                    subtree: true
                });
                for (const row of document.querySelectorAll(ROW)) decorate(row);
                ctx.log("messageLatency ready");
            },
            {
                interval: 500,
                onTimeout: () => {
                    if (!warned) {
                        warned = true;
                        ctx.log("messageLatency: Discord message store not found, plugin idle");
                    }
                }
            }
        );

        return () => {
            stop();
            observer.disconnect();
            for (const badge of document.querySelectorAll(".riftcord-latency")) badge.remove();
            ctx.removeCss("messageLatency");
        };
    }
};
