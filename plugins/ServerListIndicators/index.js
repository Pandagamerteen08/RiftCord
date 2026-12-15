"use strict";
/*
 * RiftCord port of Vencord's ServerListIndicators plugin.
 * Vencord: src/plugins/serverListIndicators (Rini).
 * GPL-3.0-or-later. See LICENSE.
 *
 * What it does: a line above the server list shows how many friends are online,
 * how many servers you are in, or both. Vencord draws it with a React element
 * through its ServerListAPI. RiftCord has no such API yet, so it adds one small
 * plain element at the top of the server list scroller and refreshes it once a
 * second. Discord re-renders that list on its own, so the element is put back
 * when it goes missing.
 *
 * Extras beyond Vencord: separator (text between the counts), refreshMs,
 * clickToCopy (click the line to copy it), and
 * RiftCord.serverListIndicators.refresh() / .text().
 */

const FIREND_BIT = 1 << 1; // 2: online friend count
const SERVER_BIT = 1 << 0; // 1: server count
const BOTH = FIREND_BIT | SERVER_BIT; // 3

function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
}

module.exports = {
    name: "serverListIndicators",
    displayName: "ServerListIndicators",
    description: "Shows the number of online friends, servers, or both, above the server list.",
    authors: ["Rini", "RiftCord"],

    start(ctx) {
        const CSS_ID = "serverListIndicators";
        const ELEMENT_ID = "riftcord-serverlist-indicators";

        let stores = null;
        let timer = null;
        let element = null;
        let lastText = "";
        const separator = String(ctx.option("separator", " \u00b7 ") || " \u00b7 ");
        const refreshMs = clamp(Number(ctx.option("refreshMs", 1000)) || 1000, 250, 60000);
        const clickToCopy = !!ctx.option("clickToCopy", false);
        const host = typeof window !== "undefined" ? (window.RiftCord = window.RiftCord || {}) : null;

        ctx.css(
            CSS_ID,
            `
            #${ELEMENT_ID}{display:block;width:100%;padding:6px 2px 4px;font:600 11px/1.3 system-ui,sans-serif;
                letter-spacing:.04em;text-transform:uppercase;text-align:center;
                color:var(--text-default,#dbdee1);user-select:none;
                ${clickToCopy ? "pointer-events:auto;cursor:pointer" : "pointer-events:none"}}
            #${ELEMENT_ID} .row{opacity:.75}
            `
        );

        function mode() {
            const raw = ctx.option("mode", FIREND_BIT);
            const value = typeof raw === "number" ? raw : Number(raw);
            if (!Number.isFinite(value) || value <= 0) return FIREND_BIT;
            return value & BOTH || FIREND_BIT;
        }

        function loadStores() {
            const GuildStore = ctx.webpack.findByProps("getGuild", "getGuilds", "getGuildCount");
            const RelationshipStore = ctx.webpack.findByProps("getFriendIDs", "isFriend");
            const PresenceStore = ctx.webpack.findByProps("getStatus", "getActivities");
            if (!GuildStore || !RelationshipStore) return null;
            return { GuildStore, RelationshipStore, PresenceStore };
        }

        function onlineFriends() {
            const { RelationshipStore, PresenceStore } = stores;
            let friends = [];
            try {
                friends = RelationshipStore.getFriendIDs() || [];
            } catch {
                return 0;
            }
            if (!PresenceStore) return friends.length;

            let count = 0;
            for (const id of friends) {
                let status = null;
                try {
                    status = PresenceStore.getStatus(id);
                } catch {
                    status = null;
                }
                if (status && status !== "offline") count++;
            }
            return count;
        }

        function serverCount() {
            try {
                return stores.GuildStore.getGuildCount();
            } catch {
                let guilds = {};
                try {
                    guilds = stores.GuildStore.getGuilds() || {};
                } catch {
                    guilds = {};
                }
                return Object.keys(guilds).length;
            }
        }

        /** The scroller that holds the server list. */
        function findScroller() {
            const item = document.querySelector('[data-list-item-id^="guildsnav___"]');
            if (!item) return null;

            let node = item.parentElement;
            for (let depth = 0; depth < 6 && node; depth++) {
                if (node.scrollHeight > node.clientHeight + 4) return node;
                node = node.parentElement;
            }
            return item.parentElement;
        }

        function place() {
            const scroller = findScroller();
            if (!scroller) return false;

            if (!element) {
                element = document.createElement("div");
                element.id = ELEMENT_ID;
                if (clickToCopy) {
                    element.title = "Click to copy";
                    element.addEventListener("click", () => {
                        try {
                            if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
                                const written = navigator.clipboard.writeText(lastText || text());
                                if (written && typeof written.catch === "function") written.catch(() => {});
                            }
                        } catch (error) {
                            ctx.log("serverListIndicators: copy failed:", String(error));
                        }
                    });
                }
            }

            if (element.parentElement !== scroller) {
                scroller.insertBefore(element, scroller.firstChild);
            }
            return true;
        }

        function text() {
            const value = mode();
            const parts = [];
            if (value & FIREND_BIT) parts.push(onlineFriends() + " online");
            if (value & SERVER_BIT) parts.push(serverCount() + " servers");
            if (!parts.length) parts.push(onlineFriends() + " online");
            return parts.join(separator);
        }

        function tick() {
            try {
                if (!place()) return;
                const next = text();
                if (next !== lastText) {
                    lastText = next;
                    element.textContent = next;
                }
            } catch (error) {
                ctx.log("serverListIndicators tick failed:", String(error));
            }
        }

        ctx.log("serverListIndicators: waiting for Discord stores");

        const stopWait = ctx.waitFor(
            () => loadStores(),
            found => {
                stores = found;
                tick();
                timer = setInterval(tick, refreshMs);
                if (host) host.serverListIndicators = { refresh: tick, text: () => lastText };
                ctx.log("serverListIndicators started");
            }
        );

        return () => {
            stopWait();
            if (timer) {
                clearInterval(timer);
                timer = null;
            }
            if (element) {
                element.remove();
                element = null;
            }
            lastText = "";
            if (host) delete host.serverListIndicators;
            ctx.removeCss(CSS_ID);
        };
    }
};
