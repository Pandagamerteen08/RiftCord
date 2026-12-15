"use strict";
// Port of Vencord's ReplyTimestamp plugin (GPL-3.0-or-later).
//
// Vencord patches Discord's reply component to add a timestamp next to the
// replied message. RiftCord has no component patch, so this file watches the
// chat and adds the same timestamp as a small span. No settings in Vencord, so
// none there; RiftCord adds its own:
//   use24Hour      - 24-hour clock (default off)
//   showSeconds    - include seconds (default off)
//   alwaysShowDate - show the date even for today's replies (default off)
//   Click the stamp to copy the full date and time of the replied message.

const REPLY = '[class*="repliedMessage"]';
const STAMP = "riftcord-reply-ts";
const LINK = 'a[href*="/channels/"]';

/** Format a date the way Vencord's DateUtils does: time today, date before. */
function format(when, now, options = {}) {
    if (Number.isNaN(when.getTime())) return null;
    const time = when.toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
        ...(options.showSeconds ? { second: "2-digit" } : {}),
        hour12: !options.use24Hour
    });
    const sameDay =
        when.getFullYear() === now.getFullYear() &&
        when.getMonth() === now.getMonth() &&
        when.getDate() === now.getDate();
    if (sameDay && !options.alwaysShowDate) return time;
    return when.toLocaleDateString([], { month: "numeric", day: "numeric" }) + ", " + time;
}

/** The full date and time, for the tooltip and the copy click. */
function fullStamp(when) {
    return (
        when.toLocaleDateString([], { year: "numeric", month: "long", day: "numeric" }) +
        ", " +
        when.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })
    );
}

/** Message id and channel id from a reply link, or null. */
function idsFrom(link) {
    if (!link) return null;
    try {
        const parts = new URL(link.getAttribute("href"), location.origin).pathname.split("/");
        const at = parts.indexOf("channels");
        if (at === -1) return null;
        const rest = parts.slice(at + 1).filter(Boolean);
        if (rest.length >= 2) return { channelId: rest[1], messageId: rest[rest.length - 1] };
    } catch {
        // A malformed href is not worth a crash.
    }
    return null;
}

module.exports = {
    name: "replyTimestamp",
    displayName: "ReplyTimestamp",
    description: "Shows a timestamp on the message a reply points at.",
    authors: ["Kyuuhachi", "RiftCord"],

    start(ctx) {
        let messageStore = null;
        let pending = false;
        let queue = [];

        ctx.css(
            "replyTimestamp",
            [
                "." + STAMP + "{margin-inline-start:4px;color:var(--text-muted,#949ba4);",
                "font-size:12px;line-height:16px;white-space:nowrap}"
            ].join("")
        );

        const findStore = () => {
            if (messageStore) return messageStore;
            messageStore = ctx.webpack.findByProps("getMessage", "getMessages") || null;
            return messageStore;
        };

        const readOptions = () => ({
            use24Hour: !!ctx.option("use24Hour", false),
            showSeconds: !!ctx.option("showSeconds", false),
            alwaysShowDate: !!ctx.option("alwaysShowDate", false)
        });

        const stampFrom = when => {
            const options = readOptions();
            const text = format(when, new Date(), options);
            return text ? { text, full: fullStamp(when) } : null;
        };

        function stampFor(reply) {
            // 1. The message Discord already has in its store.
            const ids = idsFrom(reply.querySelector(LINK));
            const store = findStore();
            if (ids && store) {
                const message = store.getMessage(ids.channelId, ids.messageId);
                if (message && message.timestamp) return stampFrom(new Date(message.timestamp));
            }

            // 2. The reply preview sometimes carries its own <time> element.
            const time = reply.querySelector("time[datetime]");
            if (time) return stampFrom(new Date(time.getAttribute("datetime")));

            return null;
        }

        function decorate(reply) {
            if (!reply.isConnected) return;
            if (reply.querySelector("." + STAMP)) return;

            const stamp = stampFor(reply);
            if (!stamp || !stamp.text) return;

            const span = document.createElement("span");
            span.className = STAMP;
            span.textContent = "[" + stamp.text + "]";
            span.title = "Replied at " + stamp.full + " (click to copy)";
            span.style.cursor = "pointer";
            // RiftCord extra: a click copies the full date and time.
            span.addEventListener("click", event => {
                event.stopPropagation();
                let ok = false;
                try {
                    if (navigator.clipboard && navigator.clipboard.writeText) {
                        navigator.clipboard.writeText(stamp.full);
                        ok = true;
                    }
                } catch {
                    ok = false;
                }
                ctx.log(
                    ok
                        ? "replyTimestamp: copied " + stamp.full
                        : "replyTimestamp: clipboard refused, reply time is " + stamp.full
                );
            });
            reply.appendChild(span);
        }

        function flush() {
            pending = false;
            const rows = queue;
            queue = [];
            for (const row of rows) {
                try {
                    if (row.nodeType === 1 && row.matches(REPLY)) decorate(row);
                    if (row.nodeType === 1 && row.querySelectorAll) {
                        for (const reply of row.querySelectorAll(REPLY)) decorate(reply);
                    }
                } catch (error) {
                    ctx.log("replyTimestamp: skipped a row:", String(error));
                }
            }
        }

        function schedule(node) {
            if (queue.length > 300) return;
            queue.push(node);
            if (pending) return;
            pending = true;
            setTimeout(flush, 150);
        }

        const observer = new MutationObserver(records => {
            for (const record of records) {
                for (const node of record.addedNodes) {
                    if (node.nodeType === 1) schedule(node);
                }
            }
        });

        ctx.waitFor(
            () => document.body,
            body => observer.observe(body, { childList: true, subtree: true }),
            { interval: 100 }
        );

        // Replies that were already on screen when the plugin started.
        for (const reply of document.querySelectorAll(REPLY)) schedule(reply);

        return () => {
            observer.disconnect();
            queue = [];
            for (const span of document.querySelectorAll("." + STAMP)) span.remove();
            ctx.removeCss("replyTimestamp");
        };
    }
};
