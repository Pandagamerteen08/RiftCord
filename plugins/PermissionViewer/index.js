"use strict";
/*
 * RiftCord port of Vencord's PermissionsViewer plugin.
 * Vencord: src/plugins/permissionsViewer (Nuckyz, Vendicated).
 * GPL-3.0-or-later. See LICENSE.
 *
 * What it does: right-click a server, a channel or a user avatar, then press
 * the RiftCord "View Permissions" button. A panel lists the permissions that
 * apply there, with the values worked out the way Discord does it:
 * everyone role, then the member's roles, then the channel overwrites.
 *
 * Vencord adds its entry to Discord's own context menu. RiftCord cannot patch
 * the source of Discord's menu builder, so the button is a small overlay near
 * the mouse instead. The permissions data comes from Discord's own stores.
 *
 * RiftCord extras (not in Vencord): `showDenied` lists denied permissions as
 * well, `sortBy` (`name` or `allowed`) changes the order, `maxRows` caps the
 * list, `copyPermission` copies a permission name when its row is clicked, and
 * RiftCord.permissionsViewer.last() returns the last list that was shown.
 */

const MAX_ROWS = 120;

function humanise(name) {
    return name
        .toLowerCase()
        .split("_")
        .join(" ")
        .replace(/^./, first => first.toUpperCase());
}

/** BigInt from a permission value that Discord may store as a string. */
function bits(value) {
    if (typeof value === "bigint") return value;
    if (typeof value === "number") return BigInt(Math.trunc(value));
    if (typeof value === "string" && value.length) {
        try {
            return BigInt(value);
        } catch {
            return 0n;
        }
    }
    return 0n;
}

module.exports = {
    name: "permissionsViewer",
    displayName: "PermissionViewer",
    description: "View the permissions a user, a channel or a server has.",
    authors: ["Nuckyz", "Vendicated", "RiftCord"],

    start(ctx) {
        let stores = null;
        let button = null;
        let panel = null;
        let panelKey = "";
        let last = null;

        const helper = { last: () => last };
        window.RiftCord = window.RiftCord || {};
        window.RiftCord.permissionsViewer = helper;

        const CSS_ID = "permissionsViewer";

        ctx.css(
            CSS_ID,
            `
            #riftcord-perms-btn{position:fixed;z-index:2147483001;padding:6px 10px;border-radius:6px;
                background:#313338;color:#dbdee1;font:500 13px/1.2 system-ui,sans-serif;cursor:pointer;
                border:1px solid #1e1f22;box-shadow:0 4px 14px rgba(0,0,0,.4)}
            #riftcord-perms-btn:hover{background:#404249}
            #riftcord-perms{position:fixed;z-index:2147483002;top:12vh;left:50%;transform:translateX(-50%);
                width:min(460px,92vw);max-height:72vh;overflow:auto;background:#2b2d31;color:#dbdee1;
                border:1px solid #1e1f22;border-radius:10px;box-shadow:0 12px 40px rgba(0,0,0,.55);
                font:400 13px/1.45 system-ui,sans-serif}
            #riftcord-perms header{display:flex;align-items:center;justify-content:space-between;gap:12px;
                padding:12px 14px;border-bottom:1px solid #1e1f22;position:sticky;top:0;background:#2b2d31}
            #riftcord-perms h3{margin:0;font-size:14px;font-weight:600}
            #riftcord-perms .sub{margin:2px 0 0;font-size:12px;color:#949ba4}
            #riftcord-perms button{background:#404249;color:#dbdee1;border:0;border-radius:6px;
                padding:5px 9px;cursor:pointer;font:500 12px system-ui,sans-serif}
            #riftcord-perms ul{list-style:none;margin:0;padding:8px 14px 14px}
            #riftcord-perms li{display:flex;justify-content:space-between;gap:12px;padding:3px 0;
                border-bottom:1px solid rgba(255,255,255,.04)}
            #riftcord-perms li span:last-child{color:#23a55a;font-variant-numeric:tabular-nums}
            #riftcord-perms li.no span:last-child{color:#f23f43}
            #riftcord-perms .empty{color:#949ba4;padding:10px 0}
            `
        );

        function loadStores() {
            const GuildStore = ctx.webpack.findByProps("getGuild", "getGuilds", "getGuildCount");
            const ChannelStore =
                ctx.webpack.findByProps("getChannel", "getSortedGuildChannelIds") ||
                ctx.webpack.findByProps("getChannel", "hasChannel");
            const GuildMemberStore = ctx.webpack.findByProps("getMember", "isMember");
            const SelectedGuildStore = ctx.webpack.findByProps(
                "getSelectedGuildId",
                "getLastSelectedGuildId"
            );
            const PermissionsBits = ctx.webpack.findByProps("ADMINISTRATOR", "VIEW_CHANNEL");
            if (!GuildStore || !ChannelStore || !PermissionsBits) return null;
            return { GuildStore, ChannelStore, GuildMemberStore, SelectedGuildStore, PermissionsBits };
        }

        /** Work out the permission bits for one user, in one guild, on one channel. */
        function permissionsFor(guild, userId, channel) {
            const { PermissionsBits } = stores;
            if (!guild) return { value: 0n, admin: false };

            const everyone = guild.roles && guild.roles[guild.id];
            let value = everyone ? bits(everyone.permissions) : 0n;

            let roleIds = [];
            const member =
                stores.GuildMemberStore && userId
                    ? stores.GuildMemberStore.getMember(guild.id, userId)
                    : null;
            if (member && Array.isArray(member.roles)) roleIds = member.roles;

            for (const roleId of roleIds) {
                const role = guild.roles && guild.roles[roleId];
                if (role) value |= bits(role.permissions);
            }

            if (guild.ownerId && guild.ownerId === userId) {
                return { value: allBits(), admin: true };
            }
            if (value & bits(PermissionsBits.ADMINISTRATOR)) {
                return { value: allBits(), admin: true };
            }

            const overwrites = channel && channel.permissionOverwrites;
            if (overwrites) {
                const apply = overwrite => {
                    if (!overwrite) return;
                    value &= ~bits(overwrite.deny);
                    value |= bits(overwrite.allow);
                };
                apply(overwrites[guild.id]);
                for (const roleId of roleIds) apply(overwrites[roleId]);
                if (userId) apply(overwrites[userId]);
            }

            return { value, admin: false };
        }

        function allBits() {
            let out = 0n;
            for (const key of Object.keys(stores.PermissionsBits)) {
                const value = stores.PermissionsBits[key];
                if (typeof value === "bigint" || typeof value === "number") out |= bits(value);
            }
            return out;
        }

        function rowsFor(value) {
            const rows = [];
            for (const key of Object.keys(stores.PermissionsBits)) {
                const raw = stores.PermissionsBits[key];
                if (typeof raw !== "bigint" && typeof raw !== "number") continue;
                const mask = bits(raw);
                if (mask === 0n) continue;
                rows.push({ label: humanise(key), granted: (value & mask) === mask });
            }
            rows.sort((a, b) => a.label.localeCompare(b.label));
            return rows;
        }

        function closePanel() {
            if (panel) {
                panel.remove();
                panel = null;
                panelKey = "";
            }
        }

        function openPanel(title, subtitle, rows) {
            closePanel();
            panel = document.createElement("div");
            panel.id = "riftcord-perms";

            const header = document.createElement("header");
            const left = document.createElement("div");
            const heading = document.createElement("h3");
            heading.textContent = title;
            const sub = document.createElement("p");
            sub.className = "sub";
            sub.textContent = subtitle;
            left.append(heading, sub);

            const close = document.createElement("button");
            close.type = "button";
            close.textContent = "Close";
            close.addEventListener("click", closePanel);

            header.append(left, close);

            const list = document.createElement("ul");
            const showDenied = !!ctx.option("showDenied", false);
            const sortBy = String(ctx.option("sortBy", "name"));
            const maxRows = Math.max(10, Math.min(500, Number(ctx.option("maxRows", MAX_ROWS)) || MAX_ROWS));
            const copyPermission = !!ctx.option("copyPermission", true);
            const granted = rows.filter(row => row.granted);
            let shown = granted.length ? granted : rows;
            if (showDenied) shown = rows;
            shown = shown.slice().sort((a, b) =>
                sortBy === "allowed"
                    ? Number(b.granted) - Number(a.granted) || a.label.localeCompare(b.label)
                    : a.label.localeCompare(b.label)
            );
            last = shown.map(row => ({ name: row.label, granted: row.granted }));
            if (!shown.length) {
                const empty = document.createElement("li");
                empty.className = "empty";
                empty.textContent = "No permission data for this place.";
                list.append(empty);
            }
            for (const row of shown.slice(0, maxRows)) {
                const item = document.createElement("li");
                if (!row.granted) item.className = "no";
                const label = document.createElement("span");
                label.textContent = row.label;
                const mark = document.createElement("span");
                mark.textContent = row.granted ? "allowed" : "no";
                item.append(label, mark);
                if (copyPermission) {
                    item.title = "Click to copy this permission name";
                    item.style.cursor = "pointer";
                    item.addEventListener("click", () => {
                        try {
                            if (navigator.clipboard && navigator.clipboard.writeText) {
                                navigator.clipboard.writeText(row.label).then(
                                    () => ctx.log("permissionsViewer: copied", row.label),
                                    () => ctx.log("permissionsViewer: copy refused, name is", row.label)
                                );
                            } else {
                                ctx.log("permissionsViewer: name is", row.label);
                            }
                        } catch (error) {
                            ctx.log("permissionsViewer: copy failed:", String(error));
                        }
                    });
                }
                list.append(item);
            }

            panel.append(header, list);
            document.body.appendChild(panel);
            panelKey = title;
        }

        function show(target) {
            const { GuildStore, ChannelStore, SelectedGuildStore } = stores;
            const me = selectedUserId();
            let guild = null;
            let channel = null;
            let userId = me;
            let title = "Permissions";
            let subtitle = "";

            if (target.kind === "channel") {
                channel = ChannelStore.getChannel(target.channelId);
                if (!channel) return;
                guild = channel.guild_id ? GuildStore.getGuild(channel.guild_id) : null;
                title = "#" + channel.name;
                subtitle = guild ? guild.name : "Direct message";
            } else if (target.kind === "guild") {
                guild = GuildStore.getGuild(target.guildId);
                if (!guild) return;
                title = guild.name;
                subtitle = "Your permissions in this server";
            } else if (target.kind === "user") {
                userId = target.userId;
                const guildId =
                    (SelectedGuildStore &&
                        (SelectedGuildStore.getSelectedGuildId() ||
                            SelectedGuildStore.getLastSelectedGuildId())) ||
                    null;
                guild = guildId ? GuildStore.getGuild(guildId) : null;
                title = displayNameOf(userId);
                subtitle = guild ? "In server " + guild.name : "No server selected";
            }

            if (!guild) return;
            const { value, admin } = permissionsFor(guild, userId, channel);
            openPanel(title, subtitle + (admin ? " - administrator" : ""), rowsFor(value));
        }

        function selectedUserId() {
            const UserStore = ctx.webpack.findByProps("getCurrentUser", "getUser");
            const user = UserStore && UserStore.getCurrentUser();
            return user ? user.id : null;
        }

        function displayNameOf(userId) {
            const UserStore = ctx.webpack.findByProps("getCurrentUser", "getUser");
            const user = UserStore && UserStore.getUser(userId);
            return (user && (user.globalName || user.username)) || "User";
        }

        /** Which thing did the user right-click? */
        function targetOf(element) {
            if (!element || !element.closest) return null;

            const channelEl = element.closest('[data-list-item-id^="channels___"]');
            if (channelEl) {
                const id = String(channelEl.getAttribute("data-list-item-id")).split("___")[1];
                if (id) return { kind: "channel", channelId: id };
            }

            const guildEl = element.closest('[data-list-item-id^="guildsnav___"]');
            if (guildEl) {
                const id = String(guildEl.getAttribute("data-list-item-id")).split("___")[1];
                if (id) return { kind: "guild", guildId: id };
            }

            const avatar = element.closest("img[src*='/avatars/']");
            if (avatar) {
                const match = /\/avatars\/(\d+)\//.exec(avatar.getAttribute("src") || "");
                if (match) return { kind: "user", userId: match[1] };
            }

            return null;
        }

        function removeButton() {
            if (button) {
                button.remove();
                button = null;
            }
        }

        function onContextMenu(event) {
            removeButton();
            if (!stores || panel) closePanel();
            const target = targetOf(event.target);
            if (!target) return;

            button = document.createElement("div");
            button.id = "riftcord-perms-btn";
            button.textContent = "View Permissions";
            button.style.left = Math.min(event.clientX, window.innerWidth - 160) + "px";
            button.style.top = Math.min(event.clientY, window.innerHeight - 40) + "px";
            button.addEventListener("click", event2 => {
                event2.stopPropagation();
                removeButton();
                try {
                    show(target);
                } catch (error) {
                    ctx.log("permissions failed:", String(error));
                }
            });
            document.body.appendChild(button);

            setTimeout(() => {
                if (button && button.parentElement) removeButton();
            }, 4000);
        }

        function onKeyDown(event) {
            if (event.key === "Escape") {
                closePanel();
                removeButton();
            }
        }

        function onClickAway(event) {
            if (button && event.target !== button) removeButton();
        }

        ctx.log("permissionsViewer: waiting for Discord stores");

        ctx.waitFor(
            () => loadStores(),
            found => {
                stores = found;
                ctx.log("permissionsViewer ready");
                document.addEventListener("contextmenu", onContextMenu, true);
                document.addEventListener("keydown", onKeyDown, true);
                document.addEventListener("click", onClickAway, true);
            }
        );

        return () => {
            document.removeEventListener("contextmenu", onContextMenu, true);
            document.removeEventListener("keydown", onKeyDown, true);
            document.removeEventListener("click", onClickAway, true);
            closePanel();
            removeButton();
            ctx.removeCss(CSS_ID);
            if (window.RiftCord && window.RiftCord.permissionsViewer === helper) {
                delete window.RiftCord.permissionsViewer;
            }
            void panelKey;
        };
    }
};
