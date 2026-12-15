"use strict";
// Port of Vencord's showHiddenThings (GPL-3.0-or-later).
//
// Vencord rewrites five places in Discord's code so three hidden things show:
// timeout icons, the "invites paused" tooltip and the Mod View menu item.
//
// RiftCord cannot rewrite those components, and it cannot open Mod View at
// all: that view needs the moderator permission on the server, so a client
// change cannot produce it. Two of the three are drawn locally instead, from
// Discord's own stores, and the third says so in the log.

const STYLE_ID = "showHiddenThings";
const ROW = 'li[id^="chat-messages-"]';
const GUILD_ITEM = '[data-list-item-id^="guildsnav_"]';

module.exports = {
    name: "showHiddenThings",
    displayName: "ShowHiddenThings",
    description: "Shows timeouts in chat and paused invites in the server list, to anyone.",
    authors: ["Dolfies"],

    start(ctx) {
        const showTimeouts = !!ctx.option("showTimeouts", true);
        const showInvitesPaused = !!ctx.option("showInvitesPaused", true);
        const showModView = !!ctx.option("showModView", true);

        ctx.css(
            STYLE_ID,
            [
                ".riftcord-sht-timeout{display:inline-flex;align-items:center;gap:3px;",
                "margin-left:5px;padding:0 4px;border-radius:4px;font-size:11px;font-weight:600;",
                "line-height:14px;color:#f0b232;background:rgba(240,178,50,.14);",
                "border:1px solid rgba(240,178,50,.4);vertical-align:middle}",
                ".riftcord-sht-paused{position:absolute;right:-2px;bottom:-2px;width:14px;height:14px;",
                "border-radius:50%;background:#f0b232;color:#1b1c20;font:700 10px/14px system-ui,sans-serif;",
                "text-align:center;pointer-events:none;z-index:2}"
            ].join("")
        );

        const stopWaiters = [];
        let messageStore = null;
        let guildStore = null;
        let memberStore = null;
        const marked = new Map();
        const paused = new Map();

        // --- Timeouts in chat -------------------------------------------------

        function timeoutOf(row) {
            const match = /^chat-messages-(\d+)-(\d+)$/.exec(row.id || "");
            if (!match || !messageStore) return 0;
            const message = messageStore.getMessage(match[1], match[2]);
            if (!message || !message.author) return 0;
            let member = message.member;
            if (!member && memberStore) {
                try {
                    member = memberStore.getMember(message.guild_id, message.author.id);
                } catch {
                    member = null;
                }
            }
            const until = member && member.communicationDisabledUntil
                ? Date.parse(member.communicationDisabledUntil)
                : 0;
            return Number.isFinite(until) && until > Date.now() ? until : 0;
        }

        function markRow(row) {
            if (marked.has(row)) return;
            const until = timeoutOf(row);
            if (!until) return;

            const header = row.querySelector('[id^="message-username-"]');
            if (!header || !header.parentElement) return;

            const tag = document.createElement("span");
            tag.className = "riftcord-sht-timeout";
            tag.textContent = "timeout";
            tag.title = "Timed out until " + new Date(until).toLocaleString();
            header.parentElement.appendChild(tag);
            marked.set(row, tag);
        }

        // --- Paused invites in the server list --------------------------------

        function markGuild(item) {
            if (paused.has(item) || !guildStore) return;
            const id = (item.getAttribute("data-list-item-id") || "").replace("guildsnav_", "");
            if (!id || !/^\d+$/.test(id)) return;
            let guild = null;
            try {
                guild = guildStore.getGuild(id);
            } catch {
                guild = null;
            }
            const features = (guild && guild.features) || [];
            if (!features.includes("INVITES_DISABLED")) return;

            const badge = document.createElement("span");
            badge.className = "riftcord-sht-paused";
            badge.textContent = "!";
            badge.title = "Invites are paused in this server";
            // The item must be a positioning box for the badge.
            if (getComputedStyle(item).position === "static") item.style.position = "relative";
            item.appendChild(badge);
            paused.set(item, badge);
        }

        if (showTimeouts || showInvitesPaused) {
            stopWaiters.push(
                ctx.waitFor(
                    () => {
                        const store = ctx.webpack.findByProps("getMessage", "getMessages");
                        const guilds = ctx.webpack.findByProps("getGuild", "getGuilds");
                        if (!store || !guilds) return null;
                        return { store, guilds };
                    },
                    found => {
                        messageStore = found.store;
                        guildStore = found.guilds;
                        memberStore = ctx.webpack.findByProps("getMember", "getMembers") || null;

                        for (const row of document.querySelectorAll(ROW)) {
                            if (showTimeouts) markRow(row);
                        }
                        for (const item of document.querySelectorAll(GUILD_ITEM)) {
                            if (showInvitesPaused) markGuild(item);
                        }
                    },
                    { interval: 250 }
                )
            );
        }

        const observer = new MutationObserver(records => {
            for (const record of records) {
                for (const node of record.addedNodes) {
                    if (node.nodeType !== 1) continue;
                    if (showTimeouts && node.matches && node.matches(ROW)) markRow(node);
                    if (showInvitesPaused && node.matches && node.matches(GUILD_ITEM)) markGuild(node);
                    if (!node.querySelectorAll) continue;
                    if (showTimeouts) {
                        for (const row of node.querySelectorAll(ROW)) markRow(row);
                    }
                    if (showInvitesPaused) {
                        for (const item of node.querySelectorAll(GUILD_ITEM)) markGuild(item);
                    }
                }
            }
        });

        stopWaiters.push(
            ctx.waitFor(
                () => document.body || document.documentElement,
                target => observer.observe(target, { childList: true, subtree: true }),
                { interval: 100 }
            )
        );

        // A timeout can end, or start, while the row is on screen.
        const timer = setInterval(() => {
            if (!showTimeouts) return;
            for (const row of document.querySelectorAll(ROW)) markRow(row);
        }, 20000);

        if (showModView) {
            ctx.log(
                "showHiddenThings: Mod View needs the moderator permission on the server, so it is not opened from the client"
            );
        }

        return () => {
            observer.disconnect();
            clearInterval(timer);
            for (const stop of stopWaiters) stop();
            for (const [row, tag] of marked) {
                tag.remove();
                void row;
            }
            marked.clear();
            for (const [item, badge] of paused) {
                badge.remove();
                item.style.position = "";
            }
            paused.clear();
            ctx.removeCss(STYLE_ID);
        };
    }
};
