"use strict";
/*
 * RiftCord port of Vencord's SortFriendRequests plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord rewrites Discord's sort comparator and wraps each row to add a date.
 * RiftCord does not rewrite components, so this port sorts the drawn friend
 * request rows by the date Discord stored for the relationship, and adds the
 * date under the row when the `showDates` option is on.
 *
 * Only pending rows are touched: incoming and outgoing requests (relationship
 * type 3 and 4). A list that holds friends is left in Discord's order.
 *
 * Discord modules: RelationshipStore (getSince, getRelationships).
 *
 * RiftCord extras: `dateFormat` ("short" or "iso"), `sortOrder` ("newest" or
 * "oldest") and `markRecentDays`, which adds a left bar and a class to
 * requests newer than that many days.
 */

const CLASS_DATE = "riftcord-sfr-date";
const STYLE_ID = "sortFriendRequests";

const MONTHS = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"
];

function formatDate(date, format) {
    if (!(date instanceof Date) || Number.isNaN(date.getTime())) return "";
    if (format === "iso") return date.toISOString().slice(0, 10);
    return MONTHS[date.getMonth()] + " " + date.getDate() + ", " + date.getFullYear();
}

module.exports = {
    name: "sortFriendRequests",
    displayName: "SortFriendRequests",
    description: "Sorts friend requests by the date they arrived, and shows that date.",
    authors: ["Megu", "RiftCord"],

    start(ctx) {
        const showDates = !!ctx.option("showDates", false);
        const dateFormat = String(ctx.option("dateFormat", "short")) === "iso" ? "iso" : "short";
        const sortOrder = String(ctx.option("sortOrder", "newest")) === "oldest" ? "oldest" : "newest";
        const markRecentDays = Math.max(0, Number(ctx.option("markRecentDays", 0)) || 0);

        let store = null;
        let timer = null;
        let busy = false;

        ctx.css(
            STYLE_ID,
            [
                "." + CLASS_DATE + "{margin-left:8px;font-size:11px;line-height:14px;",
                "color:var(--text-muted,#949ba4);white-space:nowrap}",
                ".riftcord-sfr-recent{box-shadow:inset 3px 0 0 var(--brand-experiment,#5865f2)}"
            ].join("")
        );

        function sinceOf(userId) {
            try {
                const value = store.getSince(userId);
                return value ? new Date(value) : null;
            } catch {
                return null;
            }
        }

        function typeOf(userId) {
            try {
                const all = store.getRelationships();
                if (!all) return null;
                const row = all[userId];
                if (row && typeof row === "object") return row.type;
                return typeof row === "number" ? row : null;
            } catch {
                return null;
            }
        }

        function userIdOf(row) {
            const attr =
                row.getAttribute("data-list-item-id") ||
                row.getAttribute("data-user-id") ||
                "";
            const match = /(\d{15,25})/.exec(attr);
            if (match) return match[1];

            const image = row.querySelector("img[src]");
            if (image) {
                const avatar = /\/(?:avatars|users)\/(\d{15,25})\//.exec(image.src);
                if (avatar) return avatar[1];
            }
            return null;
        }

        function rows() {
            const column =
                document.querySelector('[class*="peopleColumn"]') ||
                document.querySelector('[class*="peopleList"]');
            if (!column) return { column: null, list: [] };

            const list = Array.from(column.querySelectorAll('[class*="peopleListItem"]'));
            return { column, list: list.length ? list : Array.from(column.querySelectorAll('[class*="people"][role="listitem"]')) };
        }

        function decorate(entries) {
            const now = Date.now();
            for (const entry of entries) {
                const row = entry.row;
                const date = sinceOf(entry.userId);

                if (markRecentDays > 0 && date) {
                    const ageDays = (now - date.getTime()) / 86400000;
                    row.classList.toggle("riftcord-sfr-recent", ageDays <= markRecentDays);
                }

                if (!showDates) continue;
                if (row.querySelector("." + CLASS_DATE)) continue;

                const text = formatDate(date, dateFormat);
                if (!text) continue;

                const label = document.createElement("span");
                label.className = CLASS_DATE;
                label.textContent = text;
                label.title = date.toISOString();
                row.appendChild(label);
            }
        }

        function pass() {
            if (busy || !store) return;
            const { column, list } = rows();
            if (!column || list.length < 2) return;

            const entries = [];
            for (const row of list) {
                const userId = userIdOf(row);
                if (!userId) return; // Unknown row layout. Leave the list alone.
                entries.push({ row, userId, type: typeOf(userId) });
            }

            // Only reorder a list of pending requests.
            const pending = entries.every(entry => entry.type === 3 || entry.type === 4);
            if (!pending) return;

            busy = true;
            try {
                const sorted = entries
                    .slice()
                    .sort((a, b) => {
                        const left = sinceOf(a.userId);
                        const right = sinceOf(b.userId);
                        const leftTime = left ? left.getTime() : 0;
                        const rightTime = right ? right.getTime() : 0;
                        const direction = sortOrder === "oldest" ? -1 : 1;
                        return (rightTime - leftTime) * direction; // newest first by default
                    });

                const unchanged = sorted.every((entry, index) => entry.row === entries[index].row);
                if (!unchanged) {
                    const parent = entries[0].row.parentElement;
                    if (parent) {
                        for (const entry of sorted) parent.appendChild(entry.row);
                    }
                }

                decorate(sorted);
            } finally {
                busy = false;
            }
        }

        const cancelWait = ctx.waitFor(
            () => ctx.webpack.findByProps("getSince", "getRelationships"),
            found => {
                store = found;
                // Discord redraws the list on every tab change and scroll, so a
                // light poll is enough and cannot loop on its own writes.
                timer = setInterval(pass, 1000);
                pass();
                ctx.log("sortFriendRequests ready, dates:", showDates ? "on" : "off");
            },
            {
                interval: 250,
                onTimeout: () => ctx.log("sortFriendRequests: RelationshipStore not found, plugin stays off")
            }
        );

        return () => {
            cancelWait();
            if (timer) clearInterval(timer);
            for (const label of document.querySelectorAll("." + CLASS_DATE)) label.remove();
            for (const row of document.querySelectorAll(".riftcord-sfr-recent")) {
                row.classList.remove("riftcord-sfr-recent");
            }
            ctx.removeCss(STYLE_ID);
        };
    }
};
