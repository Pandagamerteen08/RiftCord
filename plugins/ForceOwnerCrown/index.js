"use strict";
/*
 * RiftCord port of Vencord's ForceOwnerCrown (GPL-3.0-or-later).
 *
 * Vencord rewrites the username decorator so Discord's own isOwner flag is
 * true for the guild owner. RiftCord cannot rewrite React, so it reads the
 * owner id from GuildStore and marks the owner's name in the member list and
 * in the chat. The mark is a small crown, the same idea Vencord forces on.
 */

const MARK = "riftcord-owner-crown";
const MEMBER_ROW = 'li[data-list-item-id^="members-"]';
const USERNAME = '[id^="message-username-"]';

function guildIdFromPath() {
    const match = /^\/channels\/(\d+)/.exec(window.location.pathname || "");
    return match ? match[1] : null;
}

/** Discord puts the user id in the row id. */
function memberId(row) {
    const value = row.getAttribute("data-list-item-id") || "";
    const id = value.slice("members-".length);
    return /^\d+$/.test(id) ? id : null;
}

function nameId(node) {
    const value = node.id || "";
    const id = value.slice("message-username-".length);
    return /^\d+$/.test(id) ? id : null;
}

module.exports = {
    name: "forceOwnerCrown",
    displayName: "ForceOwnerCrown",
    description: "Shows the server owner's crown even where Discord hides it.",
    authors: ["D3SOX", "Nickyux"],

    start(ctx) {
        let guildStore = null;
        let ownerId = null;
        let lastGuildId = null;
        let timer = null;
        const pending = new Set();

        ctx.css(
            "forceOwnerCrown",
            [
                "." + MARK + "{display:inline-block;width:14px;height:14px;margin-right:3px;",
                "vertical-align:-2px;font-size:11px;line-height:1;color:#f0b232}",
                "." + MARK + " svg{width:14px;height:14px;fill:currentColor}"
            ].join("")
        );

        const CROWN_SVG =
            '<svg viewBox="0 0 24 24" aria-hidden="true">' +
            '<path d="M2 19h20v2H2v-2Zm1.6-3.4L1 8.6l5.4 2.7L12 4l5.6 7.3L23 8.6l-2.6 7H3.6Z"/>' +
            "</svg>";

        function mark(node) {
            if (node.querySelector("." + MARK)) return;
            const span = document.createElement("span");
            span.className = MARK;
            span.title = "Server owner";
            span.setAttribute("aria-label", "Server owner");
            span.innerHTML = CROWN_SVG;
            node.prepend(span);
        }

        function decorate(root) {
            if (!ownerId || !root || !root.querySelectorAll) return;

            for (const row of root.querySelectorAll(MEMBER_ROW)) {
                if (memberId(row) !== ownerId) continue;
                const name = row.querySelector('[class*="username"]');
                if (name) mark(name);
            }

            for (const name of root.querySelectorAll(USERNAME)) {
                if (nameId(name) !== ownerId) continue;
                mark(name);
            }
        }

        function flush() {
            timer = null;
            const roots = pending;
            pending.clear();
            for (const root of roots) {
                try {
                    decorate(root);
                } catch (error) {
                    ctx.log("forceOwnerCrown mark failed:", String(error));
                }
            }
        }

        function queue(node) {
            if (!node || node.nodeType !== 1) return;
            pending.add(node);
            if (!timer) timer = setTimeout(flush, 250);
        }

        function refreshOwner() {
            const guildId = guildIdFromPath();
            if (!guildId) {
                ownerId = null;
                lastGuildId = null;
                return;
            }
            if (guildId === lastGuildId) return;
            lastGuildId = guildId;
            ownerId = null;
            try {
                const guild = guildStore.getGuild(guildId);
                ownerId = guild ? guild.ownerId : null;
            } catch (error) {
                ctx.log("forceOwnerCrown guild read failed:", String(error));
            }
            if (ownerId) queue(document.body);
        }

        const observer = new MutationObserver(records => {
            refreshOwner();
            for (const record of records) {
                for (const node of record.addedNodes) queue(node);
            }
        });

        const stopLookup = ctx.waitFor(
            () => ctx.webpack.findByProps("getGuild", "getGuilds"),
            store => {
                guildStore = store;
                observer.observe(document.body || document.documentElement, {
                    childList: true,
                    subtree: true
                });
                refreshOwner();
                ctx.log("forceOwnerCrown ready");
            },
            {
                interval: 250,
                onTimeout: () => ctx.log("forceOwnerCrown: GuildStore not found, plugin off")
            }
        );

        // The guild changes when the user moves between servers, and that is
        // not always a DOM change, so check it on a slow timer too.
        const poll = setInterval(refreshOwner, 4000);

        return () => {
            stopLookup();
            clearInterval(poll);
            if (timer) clearTimeout(timer);
            observer.disconnect();
            pending.clear();
            for (const node of document.querySelectorAll("." + MARK)) node.remove();
            ctx.removeCss("forceOwnerCrown");
        };
    }
};
