"use strict";
/*
 * RiftCord port of Vencord's ServerInfo plugin.
 * Vencord: src/plugins/serverInfo (Ven, Nuckyz).
 * GPL-3.0-or-later. See LICENSE.
 *
 * What it does: right-click a server in the server list and press "Server
 * Info". A panel shows what Discord knows about the server: owner, creation
 * date, member and boost counts, roles, channels, features and so on.
 *
 * Vencord opens its own modal from Discord's server context menu. RiftCord
 * cannot add an entry to that menu, so the button sits near the mouse and the
 * panel is a plain overlay. The data comes from GuildStore, the same store
 * Vencord reads.
 *
 * RiftCord extras (not in Vencord):
 *   options `showBoosts`, `showEmojis`, `showFeatures`, `showRoles`
 *   behaviour: a "Copy JSON" button that puts the whole server record on the
 *   clipboard, so it can be pasted into a report
 */

/** Discord snowflake to a date. */
function snowflakeDate(id) {
    try {
        return new Date(Number(BigInt(id) >> 22n) + 1420070400000);
    } catch {
        return null;
    }
}

function formatDate(date) {
    if (!date) return "unknown";
    return date.toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric"
    });
}

module.exports = {
    name: "serverInfo",
    displayName: "ServerInfo",
    description: "Shows everything Discord knows about a server in one panel.",
    authors: ["Vendicated", "Nuckyz", "RiftCord"],

    start(ctx) {
        const CSS_ID = "serverInfo";
        let stores = null;
        let button = null;
        let panel = null;

        // RiftCord extras. Every default keeps the rows Vencord shows.
        const view = {
            showBoosts: ctx.option("showBoosts", true) !== false,
            showEmojis: ctx.option("showEmojis", true) !== false,
            showFeatures: ctx.option("showFeatures", true) !== false,
            showRoles: ctx.option("showRoles", false) === true
        };

        ctx.css(
            CSS_ID,
            `
            #riftcord-serverinfo-btn{position:fixed;z-index:2147483001;padding:6px 10px;border-radius:6px;
                background:#313338;color:#dbdee1;font:500 13px/1.2 system-ui,sans-serif;cursor:pointer;
                border:1px solid #1e1f22;box-shadow:0 4px 14px rgba(0,0,0,.4)}
            #riftcord-serverinfo-btn:hover{background:#404249}
            #riftcord-serverinfo{position:fixed;z-index:2147483002;top:10vh;left:50%;transform:translateX(-50%);
                width:min(480px,92vw);max-height:74vh;overflow:auto;background:#2b2d31;color:#dbdee1;
                border:1px solid #1e1f22;border-radius:10px;box-shadow:0 12px 40px rgba(0,0,0,.55);
                font:400 13px/1.45 system-ui,sans-serif}
            #riftcord-serverinfo header{display:flex;align-items:center;gap:12px;padding:12px 14px;
                border-bottom:1px solid #1e1f22;position:sticky;top:0;background:#2b2d31}
            #riftcord-serverinfo header img{width:44px;height:44px;border-radius:10px;background:#1e1f22}
            #riftcord-serverinfo h3{margin:0;font-size:15px;font-weight:600}
            #riftcord-serverinfo .sub{margin:2px 0 0;font-size:12px;color:#949ba4;word-break:break-all}
            #riftcord-serverinfo header button{margin-left:auto;background:#404249;color:#dbdee1;border:0;
                border-radius:6px;padding:5px 9px;cursor:pointer;font:500 12px system-ui,sans-serif}
            #riftcord-serverinfo header button + button{margin-left:6px}
            #riftcord-serverinfo header button:hover{background:#4e5058}
            #riftcord-serverinfo dl{display:grid;grid-template-columns:150px 1fr;gap:6px 12px;margin:0;
                padding:12px 14px 16px}
            #riftcord-serverinfo dt{color:#949ba4}
            #riftcord-serverinfo dd{margin:0;word-break:break-word}
            `
        );

        function loadStores() {
            const GuildStore = ctx.webpack.findByProps("getGuild", "getGuilds", "getGuildCount");
            const ChannelStore =
                ctx.webpack.findByProps("getChannel", "getSortedGuildChannelIds") ||
                ctx.webpack.findByProps("getChannel", "hasChannel");
            const UserStore = ctx.webpack.findByProps("getCurrentUser", "getUser");
            if (!GuildStore) return null;
            return { GuildStore, ChannelStore, UserStore };
        }

        function closePanel() {
            if (panel) {
                panel.remove();
                panel = null;
            }
        }

        function ownerName(guild) {
            const user = stores.UserStore && stores.UserStore.getUser(guild.ownerId);
            return user ? user.globalName || user.username : guild.ownerId;
        }

        function channelCount(guild) {
            if (!stores.ChannelStore) return null;
            try {
                const ids =
                    (guild.channels && Object.keys(guild.channels)) ||
                    stores.ChannelStore.getSortedGuildChannelIds?.(guild.id) ||
                    [];
                return ids.length;
            } catch {
                return null;
            }
        }

        function featureList(guild) {
            const features = Array.isArray(guild.features) ? guild.features : [];
            if (!features.length) return "none";
            return features
                .slice(0, 12)
                .map(name => name.toLowerCase().replace(/_/g, " "))
                .join(", ");
        }

        /** RiftCord extra: the role names, highest first. */
        function roleNames(guild) {
            const list = guild.roles ? Object.values(guild.roles) : [];
            const names = list
                .filter(role => role && role.name && role.name !== "@everyone")
                .sort((a, b) => (b.position || 0) - (a.position || 0))
                .slice(0, 40)
                .map(role => role.name);
            return names.length ? names.join(", ") : "none";
        }

        function copyText(text) {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                return navigator.clipboard.writeText(text).catch(() => writeWithArea(text));
            }
            writeWithArea(text);
            return Promise.resolve();
        }

        function writeWithArea(text) {
            const area = document.createElement("textarea");
            area.value = text;
            area.style.position = "fixed";
            area.style.opacity = "0";
            document.body.appendChild(area);
            area.select();
            try {
                document.execCommand("copy");
            } catch {
                /* nothing else to try */
            }
            area.remove();
        }

        /** RiftCord extra: the same data as the panel, as JSON for a bug report. */
        function copyJson(guild) {
            const fields = {};
            for (const [term, value] of rows(guild)) fields[term] = value;
            const data = {
                id: guild.id,
                name: guild.name || null,
                ownerId: guild.ownerId || null,
                created: snowflakeDate(guild.id),
                joinedAt: guild.joinedAt ? new Date(guild.joinedAt) : null,
                memberCount: guild.memberCount ?? null,
                presenceCount: guild.presenceCount ?? null,
                premiumSubscriptionCount: guild.premiumSubscriptionCount ?? null,
                premiumTier: guild.premiumTier ?? null,
                verificationLevel: guild.verificationLevel ?? null,
                preferredLocale: guild.preferredLocale || null,
                vanityURLCode: guild.vanityURLCode || null,
                description: guild.description || null,
                features: Array.isArray(guild.features) ? guild.features : [],
                fields
            };
            copyText(JSON.stringify(data, null, 2));
            ctx.log("serverInfo: copied", guild.id, "as JSON");
        }

        function rows(guild) {
            const channels = channelCount(guild);
            const roles = guild.roles ? Object.keys(guild.roles).length : null;
            const emojis = guild.emojis ? Object.keys(guild.emojis).length : null;
            const created = snowflakeDate(guild.id);

            const out = [
                ["Name", guild.name || "unknown"],
                ["Id", guild.id],
                ["Owner", ownerName(guild)],
                ["Created", formatDate(created)],
                ["You joined", guild.joinedAt ? formatDate(new Date(guild.joinedAt)) : "unknown"],
                ["Members", guild.memberCount == null ? "unknown" : String(guild.memberCount)],
                ["Online", guild.presenceCount == null ? "unknown" : String(guild.presenceCount)]
            ];

            if (view.showBoosts) {
                out.push([
                    "Boosts",
                    (guild.premiumSubscriptionCount == null
                        ? "unknown"
                        : String(guild.premiumSubscriptionCount)) +
                        (guild.premiumTier ? " (level " + guild.premiumTier + ")" : "")
                ]);
            }

            out.push(["Roles", roles == null ? "unknown" : String(roles)]);
            out.push(["Channels", channels == null ? "unknown" : String(channels)]);
            if (view.showEmojis) out.push(["Emojis", emojis == null ? "unknown" : String(emojis)]);
            out.push(["Verification", String(guild.verificationLevel ?? "unknown")]);
            out.push(["Locale", guild.preferredLocale || "unknown"]);
            out.push(["Vanity URL", guild.vanityURLCode || "none"]);
            out.push(["Description", guild.description || "none"]);
            if (view.showFeatures) out.push(["Features", featureList(guild)]);
            if (view.showRoles) out.push(["Role names", roleNames(guild)]);

            return out;
        }

        function openPanel(guild) {
            closePanel();

            panel = document.createElement("div");
            panel.id = "riftcord-serverinfo";

            const header = document.createElement("header");
            if (guild.icon) {
                const img = document.createElement("img");
                img.alt = "";
                img.src =
                    "https://cdn.discordapp.com/icons/" +
                    guild.id +
                    "/" +
                    guild.icon +
                    ".png?size=64";
                header.append(img);
            }

            const titles = document.createElement("div");
            const heading = document.createElement("h3");
            heading.textContent = guild.name || "Server";
            const sub = document.createElement("p");
            sub.className = "sub";
            sub.textContent = guild.id;
            titles.append(heading, sub);

            const close = document.createElement("button");
            close.type = "button";
            close.textContent = "Close";
            close.addEventListener("click", closePanel);

            // RiftCord extra: copy the server record as JSON.
            const copy = document.createElement("button");
            copy.type = "button";
            copy.textContent = "Copy JSON";
            copy.title = "Copy everything in this panel, and the raw fields, as JSON";
            copy.addEventListener("click", () => copyJson(guild));

            header.append(titles, copy, close);

            const list = document.createElement("dl");
            for (const [term, value] of rows(guild)) {
                const dt = document.createElement("dt");
                dt.textContent = term;
                const dd = document.createElement("dd");
                dd.textContent = value;
                list.append(dt, dd);
            }

            panel.append(header, list);
            document.body.appendChild(panel);
        }

        function show(guildId) {
            const guild = stores.GuildStore.getGuild(guildId);
            if (!guild) {
                ctx.log("serverInfo: no guild", guildId);
                return;
            }
            openPanel(guild);
        }

        function removeButton() {
            if (button) {
                button.remove();
                button = null;
            }
        }

        function guildIdAt(element) {
            if (!element || !element.closest) return null;
            const item = element.closest('[data-list-item-id^="guildsnav___"]');
            if (!item) return null;
            const id = String(item.getAttribute("data-list-item-id")).split("___")[1];
            return id || null;
        }

        function onContextMenu(event) {
            removeButton();
            if (panel) closePanel();

            const guildId = guildIdAt(event.target);
            if (!guildId) return;

            button = document.createElement("div");
            button.id = "riftcord-serverinfo-btn";
            button.textContent = "Server Info";
            button.style.left = Math.min(event.clientX, window.innerWidth - 130) + "px";
            button.style.top = Math.min(event.clientY, window.innerHeight - 40) + "px";
            button.addEventListener("click", event2 => {
                event2.stopPropagation();
                removeButton();
                try {
                    show(guildId);
                } catch (error) {
                    ctx.log("serverInfo failed:", String(error));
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

        ctx.log("serverInfo: waiting for Discord stores");

        ctx.waitFor(
            () => loadStores(),
            found => {
                stores = found;
                ctx.log("serverInfo ready");
                document.addEventListener("contextmenu", onContextMenu, true);
                document.addEventListener("keydown", onKeyDown, true);
            }
        );

        return () => {
            document.removeEventListener("contextmenu", onContextMenu, true);
            document.removeEventListener("keydown", onKeyDown, true);
            closePanel();
            removeButton();
            ctx.removeCss(CSS_ID);
        };
    }
};
