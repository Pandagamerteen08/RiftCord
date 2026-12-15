"use strict";
/*
 * RiftCord port of Vencord's TypingIndicator plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord adds a React node to the channel list items. RiftCord has no
 * component patcher, so it adds the same indicator as a DOM span inside each
 * channel item and keeps it in step with Discord's typing store. The option
 * keys and the look are the same.
 *
 * Extra options (not in Vencord): `maxAvatars` (default 3, clamp 1-6) limits
 * how many avatar pictures one indicator shows, and `refreshMs` (default 400,
 * clamp 100-5000) sets how often the indicator looks at the typing store.
 * Extra behaviour: the tooltip lists the names of who is typing, and the span
 * carries `data-typing-count` for themes.
 */

const MODE_DOTS = 1;
const MODE_AVATARS = 2;
const STYLE_ID = "typingIndicator";
const INDICATOR = "riftcord-typing-indicator";
const REFRESH_MS = 400;

const CSS = `
.riftcord-typing-indicator{display:inline-flex;align-items:center;gap:2px;margin-left:6px;vertical-align:middle;height:16px}
.riftcord-typing-indicator img{width:14px;height:14px;border-radius:50%;object-fit:cover}
.riftcord-typing-dots{display:inline-flex;align-items:center;gap:2px;height:16px}
.riftcord-typing-dots i{width:3px;height:3px;border-radius:50%;background:currentColor;opacity:.5;animation:riftcord-typing 1.2s infinite}
.riftcord-typing-dots i:nth-child(2){animation-delay:.15s}
.riftcord-typing-dots i:nth-child(3){animation-delay:.3s}
@keyframes riftcord-typing{0%,60%,100%{opacity:.35;transform:translateY(0)}30%{opacity:1;transform:translateY(-2px)}}
`;

function avatarUrl(user) {
    if (!user) return "https://cdn.discordapp.com/embed/avatars/0.png";
    if (user.avatar) {
        const ext = String(user.avatar).startsWith("a_") ? "gif" : "png";
        return `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.${ext}?size=32`;
    }
    let index = 0;
    try {
        index = Number((BigInt(user.id) >> 22n) % 6n);
    } catch {
        index = 0;
    }
    return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
}

/** The channel list item for a channel id, or null when it is not drawn. */
function channelNode(channelId) {
    return document.getElementById("channels___" + channelId);
}

function buildIndicator(ctx, users) {
    const mode = Number(ctx.option("indicatorMode", MODE_DOTS | MODE_AVATARS));
    const wrap = document.createElement("span");
    wrap.className = INDICATOR;

    const maxAvatars = Math.max(1, Math.min(6, Number(ctx.option("maxAvatars", 3)) || 3));

    if (mode & MODE_AVATARS) {
        for (const user of users.slice(0, maxAvatars)) {
            const img = document.createElement("img");
            img.src = avatarUrl(user);
            img.alt = user && user.username ? user.username : "typing";
            wrap.appendChild(img);
        }
    }

    if (mode & MODE_DOTS) {
        const dots = document.createElement("span");
        dots.className = "riftcord-typing-dots";
        dots.append(document.createElement("i"), document.createElement("i"), document.createElement("i"));
        wrap.appendChild(dots);
    }

    // Extra, not in Vencord: name who is typing in the tooltip, and expose the
    // count as an attribute so themes can style the indicator.
    const names = users.slice(0, 5).map(user => (user && user.username ? user.username : "Someone"));
    const more = users.length > 5 ? " and " + (users.length - 5) + " more" : "";
    wrap.title = users.length === 1
        ? names[0] + " is typing"
        : names.join(", ") + more + " are typing";
    wrap.setAttribute("data-typing-count", String(users.length));
    return wrap;
}

module.exports = {
    name: "typingIndicator",
    displayName: "TypingIndicator",
    description: "Shows a typing indicator next to a channel when someone is typing in it.",
    authors: ["Nuckyz", "fawn", "Sqaaakoi"],

    start(ctx) {
        const webpack = ctx.webpack;
        let timer = null;
        let stopped = false;
        const drawn = new Set();

        ctx.css(STYLE_ID, CSS);

        const remove = channelId => {
            const node = channelNode(channelId);
            if (node) {
                const old = node.querySelector("." + INDICATOR);
                if (old) old.remove();
            }
            drawn.delete(channelId);
        };

        const tick = () => {
            if (stopped) return;

            const TypingStore = webpack.findByProps("getTypingUsers", "isTyping");
            const UserStore = webpack.findByProps("getCurrentUser", "getUser");
            const ChannelStore = webpack.findByProps("getChannel", "getDMFromUserId");
            if (!TypingStore || !UserStore || !ChannelStore) return;

            const SelectedChannelStore = webpack.findByProps("getChannelId", "getLastSelectedChannelId");
            const UserGuildSettingsStore = webpack.findByProps("isChannelMuted", "isGuildMuted");
            const RelationshipStore = webpack.findByProps("isBlocked", "isIgnored");

            const currentChannelId = SelectedChannelStore ? SelectedChannelStore.getChannelId() : null;
            const me = UserStore.getCurrentUser();
            const myId = me && me.id;

            const nodes = document.querySelectorAll('[id^="channels___"]');
            const seen = new Set();

            for (const node of nodes) {
                const channelId = node.id.slice("channels___".length);
                if (!channelId) continue;

                const typing = TypingStore.getTypingUsers(channelId) || {};
                const users = [];

                for (const userId of Object.keys(typing)) {
                    if (userId === myId) continue;
                    if (RelationshipStore) {
                        if (!ctx.option("includeBlockedUsers", false) && RelationshipStore.isBlocked(userId)) continue;
                        if (!ctx.option("includeIgnoredUsers", false) && RelationshipStore.isIgnored(userId)) continue;
                    }
                    users.push(UserStore.getUser(userId));
                }

                let allowed = users.length > 0;
                if (allowed && !ctx.option("includeCurrentChannel", true) && channelId === currentChannelId) {
                    allowed = false;
                }
                if (allowed && !ctx.option("includeMutedChannels", false) && UserGuildSettingsStore) {
                    const channel = ChannelStore.getChannel(channelId);
                    const guildId = channel && channel.guild_id;
                    if (guildId && UserGuildSettingsStore.isChannelMuted(guildId, channelId)) allowed = false;
                }

                if (!allowed) {
                    if (drawn.has(channelId)) remove(channelId);
                    continue;
                }

                seen.add(channelId);
                // The key stops the dots from restarting on every pass.
                const key = (ctx.option("indicatorMode", MODE_DOTS | MODE_AVATARS)) + "|" + users.map(user => (user && user.id) || "?").join(",");
                let indicator = node.querySelector("." + INDICATOR);
                if (indicator && indicator.getAttribute("data-key") === key) {
                    drawn.add(channelId);
                    continue;
                }
                if (indicator) indicator.remove();
                indicator = buildIndicator(ctx, users);
                indicator.setAttribute("data-key", key);
                node.appendChild(indicator);
                drawn.add(channelId);
            }

            // Channels that left the list keep no indicator.
            for (const channelId of [...drawn]) {
                if (!seen.has(channelId)) remove(channelId);
            }
        };

        const refreshMs = Math.max(100, Math.min(5000, Number(ctx.option("refreshMs", REFRESH_MS)) || REFRESH_MS));

        timer = setInterval(() => {
            try {
                tick();
            } catch (error) {
                ctx.log("typing indicator tick failed:", String(error));
            }
        }, refreshMs);

        return () => {
            stopped = true;
            if (timer) clearInterval(timer);
            for (const channelId of [...drawn]) remove(channelId);
            ctx.removeCss(STYLE_ID);
        };
    }
};
