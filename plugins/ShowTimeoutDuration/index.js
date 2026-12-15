"use strict";
/*
 * RiftCord port of Vencord's ShowTimeoutDuration plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord rewrites the timeout icon component so its tooltip or the text next
 * to it shows a countdown. RiftCord does not rewrite components, so this port
 * reads the member's `communicationDisabledUntil` from Discord's stores and
 * draws a small countdown next to the author name, or puts the time into the
 * icon's title, depending on the option.
 *
 * Discord modules: MessageStore (getMessage), ChannelStore (getChannel),
 * GuildMemberStore (getMember).
 */

const CLASS = "riftcord-std-label";
const ROW = 'li[id^="chat-messages-"]';

function format(ms) {
    const total = Math.max(0, Math.floor(ms / 1000));
    const days = Math.floor(total / 86400);
    const hours = Math.floor((total % 86400) / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = total % 60;

    if (days > 0) return days + "d " + hours + "h";
    if (hours > 0) return hours + "h " + minutes + "m";
    if (minutes > 0) return minutes + "m " + seconds + "s";
    return seconds + "s";
}

module.exports = {
    name: "showTimeoutDuration",
    displayName: "ShowTimeoutDuration",
    description: "Shows how much longer a user's timeout lasts, next to the name or on the icon.",
    authors: ["Vendicated", "Sqaaakoi", "RiftCord"],

    start(ctx) {
        // Vencord stores "tooltip" or "ssalggnikool" (inline). Keep both.
        const style = String(ctx.option("displayStyle", "ssalggnikool"));
        const inline = style !== "tooltip";

        const stores = { messages: null, channels: null, members: null };
        const spans = new WeakMap();
        let observer = null;
        let timer = null;
        let scanTimer = null;

        ctx.css(
            "showTimeoutDuration",
            [
                "." + CLASS + "{margin-left:6px;font-size:11px;line-height:14px;",
                "color:var(--status-danger,#f23f43);font-weight:600;white-space:nowrap}"
            ].join("")
        );

        function idsOf(row) {
            const match = /^chat-messages-(\d+)-(\d+)$/.exec(row.id || "");
            return match ? { channelId: match[1], messageId: match[2] } : null;
        }

        function authorOf(row, channelId, messageId) {
            try {
                const message = stores.messages && stores.messages.getMessage(channelId, messageId);
                if (message && message.author) return message.author.id;
            } catch {
                // The store may not be ready yet.
            }
            const avatar = /\/avatars\/(\d+)\//.exec(row.innerHTML || "");
            return avatar ? avatar[1] : null;
        }

        function removeSpan(row) {
            const span = spans.get(row);
            if (span && span.parentElement) span.remove();
            spans.delete(row);
        }

        function timeoutEnd(row) {
            const ids = idsOf(row);
            if (!ids) return 0;

            let channel = null;
            try {
                channel = stores.channels && stores.channels.getChannel(ids.channelId);
            } catch {
                channel = null;
            }
            if (!channel || !channel.guild_id) return 0;

            const authorId = authorOf(row, ids.channelId, ids.messageId);
            if (!authorId) return 0;

            let member = null;
            try {
                member =
                    stores.members &&
                    stores.members.getMember(channel.guild_id, authorId);
            } catch {
                member = null;
            }
            if (!member || !member.communicationDisabledUntil) return 0;

            // Discord sends an ISO string; older builds used milliseconds.
            const end = new Date(member.communicationDisabledUntil).getTime();
            return Number.isFinite(end) ? end : 0;
        }

        function updateRow(row) {
            if (!row || row.nodeType !== 1) return;

            const end = timeoutEnd(row);
            if (!end || end <= Date.now()) {
                removeSpan(row);
                return;
            }

            const text = format(end - Date.now()) + " timeout remaining";

            if (!inline) {
                // "Tooltip" style: put the time on the timeout icon's title.
                const icon = row.querySelector('[class*="communicationDisabled"]');
                if (icon) icon.setAttribute("title", text);
                removeSpan(row);
                return;
            }

            let span = spans.get(row);
            if (!span || !span.isConnected) {
                span = document.createElement("span");
                span.className = CLASS;
                spans.set(row, span);

                const name = row.querySelector('[id^="message-username-"]');
                const parent = name && name.parentElement ? name.parentElement : row;
                parent.appendChild(span);
            }
            if (span.textContent !== text) span.textContent = text;
        }

        function scan() {
            const rows = document.querySelectorAll(ROW);
            for (const row of rows) updateRow(row);
        }

        function scheduleScan() {
            if (scanTimer) return;
            scanTimer = setTimeout(() => {
                scanTimer = null;
                scan();
            }, 250);
        }

        const cancelWait = ctx.waitFor(
            () => {
                const messages = ctx.webpack.findByProps("getMessage", "getMessages");
                const channels = ctx.webpack.findByProps("getChannel", "getChannels");
                const members = ctx.webpack.findByProps("getMember", "getMembers");
                if (!messages || !channels || !members) return null;
                return { messages, channels, members };
            },
            found => {
                stores.messages = found.messages;
                stores.channels = found.channels;
                stores.members = found.members;

                observer = new MutationObserver(records => {
                    for (const record of records) {
                        if (record.addedNodes.length > 0) {
                            scheduleScan();
                            return;
                        }
                    }
                });
                observer.observe(document.body || document.documentElement, {
                    childList: true,
                    subtree: true
                });

                // A countdown moves on its own, so it needs one timer.
                timer = setInterval(scan, 1000);
                scan();
                ctx.log("showTimeoutDuration ready, style:", inline ? "inline" : "tooltip");
            },
            {
                interval: 250,
                onTimeout: () => ctx.log("showTimeoutDuration: Discord stores not found, plugin stays off")
            }
        );

        return () => {
            cancelWait();
            if (observer) observer.disconnect();
            if (timer) clearInterval(timer);
            if (scanTimer) clearTimeout(scanTimer);
            for (const row of document.querySelectorAll(ROW)) removeSpan(row);
            ctx.removeCss("showTimeoutDuration");
        };
    }
};
