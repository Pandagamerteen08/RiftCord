"use strict";
// Port of Vencord's TypingTweaks (GPL-3.0-or-later).
//
// Vencord swaps the children of Discord's typing indicator for its own React
// nodes, so each name gets an avatar and the member's role colour.
// RiftCord reads the same two stores (TypingStore and GuildMemberStore) and
// draws the line itself in the same place, hiding Discord's own text.

const HOST_SELECTOR = '[class*="typing"]';
const LINE_CLASS = "riftcord-typing-line";
const HOST_CLASS = "riftcord-typing-host";
const CSS = [
    `.${HOST_CLASS} > *:not(.${LINE_CLASS}){display:none!important}`,
    `.${LINE_CLASS}{display:flex;align-items:center;gap:4px;flex-wrap:wrap;`,
    "font-size:14px;line-height:18px;color:var(--text-normal);padding:0 2px}",
    `.${LINE_CLASS} img{width:16px;height:16px;border-radius:50%;object-fit:cover}`,
    `.${LINE_CLASS} strong{font-weight:600}`
].join("");

module.exports = {
    name: "typingTweaks",
    displayName: "TypingTweaks",
    description: "Shows avatars and role colours in the typing indicator.",
    authors: ["zt", "sadan", "Vendicated", "RiftCord"],

    start(ctx) {
        let stores = null;
        let line = null;
        let host = null;
        let lastSignature = "";
        let lastWarning = 0;

        function findStores() {
            if (stores) return stores;
            stores = {
                typing: ctx.webpack.findByProps("getTypingUsers", "isTyping"),
                users: ctx.webpack.findByProps("getCurrentUser", "getUser"),
                members: ctx.webpack.findByProps("getMember", "getNick"),
                channels: ctx.webpack.findByProps("getChannel", "getChannels"),
                selected: ctx.webpack.findByProps("getChannelId", "getLastSelectedChannelId"),
                relationships: ctx.webpack.findByProps("isBlockedOrIgnored", "isBlocked")
            };
            return stores;
        }

        /** The smallest element that holds Discord's typing text. */
        function findHost() {
            if (host && host.isConnected) return host;
            const candidates = document.querySelectorAll(HOST_SELECTOR);
            for (const candidate of candidates) {
                if (candidate.closest("[class*='messagesWrapper']")) continue;
                if (!candidate.textContent || !candidate.textContent.trim()) continue;
                if (candidate.querySelector(`.${LINE_CLASS}`)) {
                    host = candidate;
                    return host;
                }
                return candidate;
            }
            return null;
        }

        function typingUsers() {
            const s = findStores();
            if (!s.typing || !s.users) return [];

            const channelId = s.selected ? s.selected.getChannelId() || s.selected.getLastSelectedChannelId() : null;
            if (!channelId) return [];

            const me = s.users.getCurrentUser();
            let raw = {};
            try {
                raw = s.typing.getTypingUsers(channelId) || {};
            } catch {
                return [];
            }

            const out = [];
            for (const id of Object.keys(raw)) {
                if (!id || (me && id === me.id)) continue;
                if (s.relationships && s.relationships.isBlockedOrIgnored && s.relationships.isBlockedOrIgnored(id)) {
                    continue;
                }
                const user = s.users.getUser(id);
                if (user) out.push(user);
            }
            return out;
        }

        function nameOf(user, guildId) {
            const s = findStores();
            try {
                if (guildId && s.members) {
                    const nick = s.members.getNick(guildId, user.id);
                    if (nick) return nick;
                }
            } catch {
                // A store that is not ready yet is not a problem.
            }
            return user.globalName || user.username || "someone";
        }

        function colorOf(user, guildId) {
            const s = findStores();
            try {
                if (!guildId || !s.members) return null;
                const member = s.members.getMember(guildId, user.id);
                return member && member.colorString ? member.colorString : null;
            } catch {
                return null;
            }
        }

        function draw() {
            const s = findStores();
            const channelId = s.selected ? s.selected.getChannelId() || s.selected.getLastSelectedChannelId() : null;
            const channel = channelId && s.channels ? s.channels.getChannel(channelId) : null;
            const guildId = channel ? channel.guild_id : null;
            const users = typingUsers();

            if (users.length === 0) {
                if (line && line.parentNode) line.parentNode.removeChild(line);
                line = null;
                lastSignature = "";
                return;
            }

            const signature = users.map(user => user.id).join(",") + "|" + guildId + "|" + users.length;
            if (line && line.isConnected && signature === lastSignature) return;

            const target = findHost();
            if (!target) {
                const now = Date.now();
                if (now - lastWarning > 60_000) {
                    lastWarning = now;
                    ctx.log("typingTweaks: no typing indicator on screen yet");
                }
                return;
            }

            host = target;
            host.classList.add(HOST_CLASS);

            if (!line || !line.isConnected) {
                line = document.createElement("div");
                line.className = LINE_CLASS;
                host.appendChild(line);
            }
            line.textContent = "";

            const showAvatars = !!ctx.option("showAvatars", true);
            const showColors = !!ctx.option("showRoleColors", true);
            const alternative = !!ctx.option("alternativeFormatting", true);

            // Vencord shows two names and a count when more than three type.
            const several = alternative && users.length > 3;
            const shown = several ? users.slice(0, 2) : users;

            const addName = (user, suffix) => {
                const strong = document.createElement("strong");
                strong.textContent = nameOf(user, guildId);
                if (showColors) {
                    const color = colorOf(user, guildId);
                    if (color) strong.style.color = color;
                }
                strong.setAttribute("role", "button");
                strong.title = user.username || "";

                if (showAvatars) {
                    const img = document.createElement("img");
                    img.alt = "";
                    try {
                        img.src = typeof user.getAvatarURL === "function" ? user.getAvatarURL(guildId, 16) : "";
                    } catch {
                        img.src = "";
                    }
                    if (img.src) line.appendChild(img);
                }

                line.appendChild(strong);
                if (suffix) line.appendChild(document.createTextNode(suffix));
            };

            shown.forEach((user, index) => {
                const rest = index === shown.length - 1 ? "" : ", ";
                addName(user, rest);
            });

            if (several) {
                line.appendChild(
                    document.createTextNode(" and " + (users.length - 2) + " others are typing…")
                );
            } else {
                line.appendChild(document.createTextNode(users.length === 1 ? " is typing…" : " are typing…"));
            }

            lastSignature = signature;
        }

        ctx.css("typingTweaks", CSS);

        const observer = new MutationObserver(() => {
            // Discord redraws the typing row on its own; a second look keeps us
            // attached to the new node.
            if (line && !line.isConnected) line = null;
            draw();
        });

        observer.observe(document.body || document.documentElement, {
            childList: true,
            subtree: true
        });

        const timer = setInterval(draw, 1000);
        draw();

        return () => {
            clearInterval(timer);
            observer.disconnect();
            if (line && line.parentNode) line.parentNode.removeChild(line);
            line = null;
            if (host && host.classList) host.classList.remove(HOST_CLASS);
            host = null;
            ctx.removeCss("typingTweaks");
        };
    }
};
