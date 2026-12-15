"use strict";
/*
 * RiftCord port of Vencord's BetterRoleContext plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord adds items to Discord's role context menu: copy role colour, edit
 * role, view role icon, view role members. RiftCord cannot add items to
 * Discord's own menu, so this port opens a small menu of its own on right
 * click, next to the pointer, for a role in the member list or a profile.
 *
 * Which role is under the pointer comes from the DOM: a role pill (id
 * "role-<id>"), an element with data-role-id, or text that matches one role
 * name in the current server exactly. The first two are exact; the name match
 * is a fallback and says so in the log.
 *
 * RiftCord extras (not in Vencord): a colour swatch at the top of the menu,
 * the option `showMemberCount` to show how many members have the role, and
 * the option `copyMention` to add a "Copy role mention" row.
 */

const MENU_ID = "riftcord-role-context";

function findGuildStore(ctx) {
    return (
        ctx.webpack.findByProps("getGuilds", "getGuild") ||
        ctx.webpack.findByProps("getGuild", "getGuildCount") ||
        null
    );
}

function currentGuildId(ctx) {
    const store =
        ctx.webpack.findByProps("getGuildId", "getLastSelectedGuildId") ||
        ctx.webpack.findByProps("getLastSelectedGuildId");
    try {
        return store ? store.getGuildId() || store.getLastSelectedGuildId() : null;
    } catch {
        return null;
    }
}

function roleFromNode(ctx, node) {
    const guildStore = findGuildStore(ctx);
    const guildId = currentGuildId(ctx);
    if (!guildStore || !guildId) return null;

    const guild = guildStore.getGuild(guildId);
    if (!guild || !guild.roles) return null;

    // Exact: a role pill, or any node that carries the id.
    for (let el = node, depth = 0; el && depth < 14; el = el.parentElement, depth++) {
        if (el.nodeType !== 1) continue;

        const rawId =
            (el.dataset && el.dataset.roleId) ||
            (typeof el.id === "string" && el.id.startsWith("role-") ? el.id.slice(5) : null);
        if (rawId && guild.roles[rawId]) return { role: guild.roles[rawId], exact: true };

        const label = el.getAttribute && el.getAttribute("aria-label");
        if (label && guild.roles) {
            for (const role of Object.values(guild.roles)) {
                if (role.name && role.name === label.trim()) return { role, exact: true };
            }
        }
    }

    // Fallback: the smallest ancestor whose text is exactly one role name.
    for (let el = node, depth = 0; el && depth < 8; el = el.parentElement, depth++) {
        if (el.nodeType !== 1) continue;
        const text = (el.textContent || "").trim();
        if (!text || text.length > 100) continue;
        for (const role of Object.values(guild.roles)) {
            if (role.name && role.name === text) return { role, exact: false };
        }
    }
    return null;
}

function memberCount(guild, roleId) {
    try {
        const members = guild && guild.members ? Object.values(guild.members) : [];
        return members.filter(member => Array.isArray(member.roles) && member.roles.includes(roleId)).length;
    } catch {
        return 0;
    }
}

function copyText(ctx, text, what) {
    try {
        navigator.clipboard.writeText(text);
        ctx.log("copied", what, ":", text);
    } catch (error) {
        ctx.log("cannot copy:", String(error));
    }
}

module.exports = {
    name: "betterRoleContext",
    displayName: "BetterRoleContext",
    description: "Right click a role to copy its colour, name, id or icon. Adds a small menu of its own.",
    authors: ["Vendicated and Vencord contributors", "RiftCord"],

    start(ctx) {
        const fileFormat = () => String(ctx.option("roleIconFileFormat", "png"));
        // RiftCord extras.
        const showMemberCount = () => !!ctx.option("showMemberCount", false);
        const copyMention = () => !!ctx.option("copyMention", false);

        let menu = null;

        const close = () => {
            if (menu && menu.parentElement) menu.parentElement.removeChild(menu);
            menu = null;
        };

        const item = (label, action) => {
            const row = document.createElement("div");
            row.className = "riftcord-role-item";
            row.textContent = label;
            row.addEventListener("click", event => {
                event.preventDefault();
                event.stopPropagation();
                close();
                action();
            });
            return row;
        };

        const onContextMenu = event => {
            close();
            if (!event.target || event.target.closest(`#${MENU_ID}`)) return;

            const found = roleFromNode(ctx, event.target);
            if (!found) return;

            const { role, exact } = found;
            if (!exact) ctx.log("role matched by name only:", role.name);

            menu = document.createElement("div");
            menu.id = MENU_ID;

            // RiftCord extra: a small bar that shows the role colour.
            const swatch = document.createElement("div");
            swatch.className = "riftcord-role-swatch";
            swatch.style.background = role.colorString || "transparent";
            swatch.title = role.colorString ? `role colour ${role.colorString}` : "no colour set";
            menu.appendChild(swatch);

            menu.appendChild(item("Copy role name", () => copyText(ctx, role.name, "role name")));

            if (copyMention()) {
                menu.appendChild(item("Copy role mention", () => copyText(ctx, `<@&${role.id}>`, "role mention")));
            }

            if (showMemberCount()) {
                const store = findGuildStore(ctx);
                const guild = store ? store.getGuild(role.guild) : null;
                menu.appendChild(item(`Members with this role: ${memberCount(guild, role.id)}`, () => {}));
            }

            if (role.colorString) {
                menu.appendChild(item(`Copy role colour (${role.colorString})`, () => copyText(ctx, role.colorString, "role colour")));
            } else {
                menu.appendChild(item("Copy role colour (no colour set)", () => copyText(ctx, "#000000", "role colour")));
            }

            menu.appendChild(item("Copy role id", () => copyText(ctx, role.id, "role id")));

            if (role.icon) {
                const ext = fileFormat() === "webp" ? "webp" : "png";
                const url = `https://cdn.discordapp.com/role-icons/${role.id}/${role.icon}.${ext}?size=512`;
                menu.appendChild(item("Copy role icon link", () => copyText(ctx, url, "role icon link")));
            }

            if (!role.managed && role.id !== role.guild) {
                menu.appendChild(
                    item("Open server settings (roles)", () => {
                        const settings = ctx.webpack.findByProps("open", "selectRole", "updateGuild");
                        if (settings && typeof settings.open === "function") {
                            try {
                                settings.open(role.guild);
                            } catch (error) {
                                ctx.log("cannot open server settings:", String(error));
                            }
                        } else {
                            ctx.log("server settings module not found");
                        }
                    })
                );
            }

            document.body.appendChild(menu);
            const box = menu.getBoundingClientRect();
            const left = Math.min(event.clientX, window.innerWidth - box.width - 8);
            const top = Math.min(event.clientY, window.innerHeight - box.height - 8);
            menu.style.left = `${Math.max(4, left)}px`;
            menu.style.top = `${Math.max(4, top)}px`;
        };

        const onDown = event => {
            if (menu && !event.target.closest(`#${MENU_ID}`)) close();
        };
        const onKey = event => {
            if (event.key === "Escape") close();
        };

        document.addEventListener("contextmenu", onContextMenu, true);
        document.addEventListener("mousedown", onDown, true);
        document.addEventListener("keydown", onKey, true);
        window.addEventListener("blur", close);

        ctx.css(
            "betterRoleContext",
            [
                `#${MENU_ID}{position:fixed;z-index:2147483001;min-width:210px;padding:6px;`,
                "background:#111214;border:1px solid #2b2d31;border-radius:8px;",
                "box-shadow:0 8px 24px rgba(0,0,0,.45);font:14px/1.3 system-ui,sans-serif;color:#dbdee1}",
                ".riftcord-role-swatch{height:8px;border-radius:4px;margin:0 4px 5px 4px;border:1px solid #2b2d31}",
                ".riftcord-role-item{padding:6px 10px;border-radius:4px;cursor:pointer;white-space:nowrap}",
                ".riftcord-role-item:hover{background:#5865f2;color:#fff}"
            ].join("")
        );

        return () => {
            document.removeEventListener("contextmenu", onContextMenu, true);
            document.removeEventListener("mousedown", onDown, true);
            document.removeEventListener("keydown", onKey, true);
            window.removeEventListener("blur", close);
            close();
            ctx.removeCss("betterRoleContext");
        };
    }
};
