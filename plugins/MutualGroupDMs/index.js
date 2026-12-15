"use strict";
/*
 * RiftCord port of Vencord's MutualGroupDMs (GPL-3.0-or-later).
 *
 * Vencord adds a "N Mutual Groups" tab to the profile. RiftCord cannot replace
 * Discord's components, so it adds a small block at the end of an open profile
 * popout instead. The list is the same: the group chats you share with that
 * person, newest first, and one click opens the chat.
 *
 * RiftCord extras: `maxGroups` caps the list, `showMemberCount` trims the row
 * text, `hideWhenEmpty` keeps the block off a profile with no shared groups,
 * and Shift+click on a row copies the group's channel link.
 */

const POPOUTS = '[class*="userPopout"],[class*="profilePanel"],[class*="userProfileModal"]';

module.exports = {
    name: "mutualGroupDMs",
    displayName: "MutualGroupDMs",
    description: "Lists the group chats you share with someone in their profile.",
    authors: ["amia", "RiftCord"],

    start(ctx) {
        const channels = () => ctx.webpack.findByProps("getSortedPrivateChannels");
        const users = () => ctx.webpack.findByProps("getCurrentUser", "getUser");
        const selection = () => ctx.webpack.findByProps("selectPrivateChannel");
        const relationships = () => ctx.webpack.findByProps("getNickname", "isBlocked");

        const num = (key, fallback) => {
            const value = Number(ctx.option(key, fallback));
            return Number.isFinite(value) ? value : fallback;
        };

        function copyLink(groupId) {
            const link = `https://discord.com/channels/@me/${groupId}`;
            try {
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard
                        .writeText(link)
                        .catch(() => ctx.log("mutualGroupDMs: clipboard refused, link is", link));
                } else {
                    ctx.log("mutualGroupDMs: no clipboard, link is", link);
                }
            } catch (error) {
                ctx.log("mutualGroupDMs: copy failed:", String(error));
            }
        }

        function currentUser() {
            try {
                const store = users();
                return store ? store.getCurrentUser() : null;
            } catch {
                return null;
            }
        }

        function nameOfGroup(channel) {
            if (channel.name) return channel.name;
            const store = users();
            const names = (channel.recipients || [])
                .map(id => {
                    try {
                        const user = store ? store.getUser(id) : null;
                        if (!user) return null;
                        let nickname = null;
                        try {
                            const rel = relationships();
                            if (rel && typeof rel.getNickname === "function") nickname = rel.getNickname(id);
                        } catch {
                            nickname = null;
                        }
                        return nickname || user.globalName || user.username;
                    } catch {
                        return null;
                    }
                })
                .filter(Boolean);
            return names.length ? names.join(", ") : "Group chat";
        }

        function sharedGroups(userId) {
            const store = channels();
            if (!store) return [];
            try {
                return store
                    .getSortedPrivateChannels()
                    .filter(channel => {
                        if (typeof channel.isGroupDM === "function" && !channel.isGroupDM()) return false;
                        return (channel.recipients || []).includes(userId);
                    });
            } catch (error) {
                ctx.log("mutualGroupDMs: channel list failed:", String(error));
                return [];
            }
        }

        /** The user of a popout, read from the avatar picture. */
        function userOf(root) {
            const image = root.querySelector('img[src*="/avatars/"],img[src*="/users/"]');
            if (!image) return null;
            const match = /\/avatars\/(\d+)\/|\/users\/(\d+)\/|avatars\/(\d+)/.exec(image.src);
            return match ? match[1] || match[2] || match[3] : null;
        }

        function build(userId) {
            const groups = sharedGroups(userId);
            const limit = Math.max(0, Math.floor(num("maxGroups", 0)));
            const shown = limit > 0 ? groups.slice(0, limit) : groups;
            const hidden = groups.length - shown.length;

            if (groups.length === 0 && !!ctx.option("hideWhenEmpty", false)) return null;

            const box = document.createElement("div");
            box.className = "riftcord-mgdms";

            const title = document.createElement("div");
            title.className = "riftcord-mgdms-title";
            title.textContent = groups.length
                ? `Mutual group chats (${groups.length})`
                : "No mutual group chats";
            box.appendChild(title);

            for (const group of shown) {
                const row = document.createElement("div");
                row.className = "riftcord-mgdms-row";
                row.title = "Click to open, Shift+click to copy the link";
                const members = (group.recipients || []).length + 1;
                row.textContent = !!ctx.option("showMemberCount", true)
                    ? `${nameOfGroup(group)} - ${members} members`
                    : nameOfGroup(group);
                row.addEventListener("click", event => {
                    if (event.shiftKey) {
                        copyLink(group.id);
                        return;
                    }
                    try {
                        const select = selection();
                        if (!select) return ctx.log("mutualGroupDMs: Discord channel selector not found");
                        select.selectPrivateChannel(group.id);
                    } catch (error) {
                        ctx.log("mutualGroupDMs: cannot open the chat:", String(error));
                    }
                });
                box.appendChild(row);
            }

            if (hidden > 0) {
                const more = document.createElement("div");
                more.className = "riftcord-mgdms-more";
                more.textContent = `+${hidden} more group chats`;
                box.appendChild(more);
            }
            return box;
        }

        function fill(popout) {
            if (popout.dataset.riftcordMgdm === "done") return;
            const userId = userOf(popout);
            if (!userId) return;

            const self = currentUser();
            if (self && self.id === userId) return;

            popout.dataset.riftcordMgdm = "done";
            const box = build(userId);
            if (box) popout.appendChild(box);
        }

        function scan(root) {
            if (!root || !root.querySelectorAll) return;
            if (root.matches && root.matches(POPOUTS)) fill(root);
            for (const popout of root.querySelectorAll(POPOUTS)) fill(popout);
        }

        ctx.css(
            "mutualGroupDMs",
            [
                ".riftcord-mgdms{margin:12px 0 4px 0;padding-top:8px;",
                "border-top:1px solid var(--background-modifier-accent)}",
                ".riftcord-mgdms-title{font-size:11px;font-weight:700;text-transform:uppercase;",
                "letter-spacing:.02em;color:var(--header-secondary);margin-bottom:6px}",
                ".riftcord-mgdms-row{font-size:13px;line-height:18px;color:var(--text-normal);",
                "padding:4px 6px;border-radius:4px;cursor:pointer;overflow:hidden;",
                "white-space:nowrap;text-overflow:ellipsis}",
                ".riftcord-mgdms-row:hover{background:var(--background-modifier-hover)}",
                ".riftcord-mgdms-more{font-size:11px;color:var(--text-muted);padding:2px 6px}"
            ].join("")
        );

        const observer = new MutationObserver(records => {
            for (const record of records) {
                for (const node of record.addedNodes) {
                    if (node.nodeType === 1) scan(node);
                }
            }
        });

        ctx.waitFor(
            () => document.body,
            body => {
                observer.observe(body, { childList: true, subtree: true });
                scan(body);
            },
            { interval: 200, timeout: 30_000 }
        );

        return () => {
            observer.disconnect();
            for (const box of document.querySelectorAll(".riftcord-mgdms")) box.remove();
            for (const popout of document.querySelectorAll(POPOUTS)) {
                delete popout.dataset.riftcordMgdm;
            }
            ctx.removeCss("mutualGroupDMs");
        };
    }
};
