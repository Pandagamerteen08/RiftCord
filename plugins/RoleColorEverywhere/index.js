"use strict";
// Port of Vencord's roleColorEverywhere (GPL-3.0-or-later).
// Vencord adds role colours by rewriting Discord's own render functions.
// RiftCord reads the same stores (GuildMemberStore, GuildRoleStore) and paints
// the DOM instead, so nothing in Discord's code changes.

const MAX_NODES = 400;

function idFromAvatar(src) {
    const match = /\/avatars\/(\d+)\//.exec(src || "");
    return match ? match[1] : null;
}

module.exports = {
    name: "roleColorEverywhere",
    displayName: "RoleColorEverywhere",
    description: "Shows a user's top role colour in the member list, chat, mentions, voice list and message text.",
    authors: ["KingFish", "lewisakura", "AutumnVN", "Kyuuhachi", "jamesbt365", "RiftCord port"],

    start(ctx) {
        const stores = {};
        const painted = new Map(); // element -> previous style attribute
        let observer = null;
        let timer = null;

        const on = (key, fallback) => !!ctx.option(key, fallback);
        const saturation = Math.max(0, Math.min(100, Number(ctx.option("messageSaturation", 30)) || 0));

        function paint(element, properties) {
            if (!element) return;
            if (!painted.has(element)) painted.set(element, element.getAttribute("style"));
            for (const [name, value] of Object.entries(properties)) {
                element.style.setProperty(name, value);
            }
        }

        function currentGuildId() {
            try {
                const selected = stores.selectedGuild;
                if (selected && typeof selected.getLastSelectedGuildId === "function") {
                    return selected.getLastSelectedGuildId() || null;
                }
            } catch {
                // Discord may not have picked a server yet.
            }
            return null;
        }

        function colorOf(userId, guildId) {
            if (!userId || !guildId) return null;
            try {
                const member = stores.members.getMember(guildId, userId);
                if (!member) return null;
                return member.colorString || (member.colorStrings && member.colorStrings.primaryColor) || null;
            } catch {
                return null;
            }
        }

        function gradientOf(userId, guildId) {
            if (!userId || !guildId) return null;
            try {
                const member = stores.members.getMember(guildId, userId);
                const colors = member && member.colorStrings;
                if (!colors || !colors.secondaryColor) return null;
                const guild = stores.guilds.getGuild(guildId);
                const features = (guild && guild.features) || [];
                if (!features.includes("ENHANCED_ROLE_COLORS")) return null;
                return colors;
            } catch {
                return null;
            }
        }

        function nameStyle(userId, guildId) {
            const gradient = gradientOf(userId, guildId);
            if (gradient) {
                const stops = [gradient.primaryColor, gradient.secondaryColor, gradient.tertiaryColor, gradient.primaryColor]
                    .filter(Boolean)
                    .join(",");
                return {
                    backgroundImage: "linear-gradient(to right," + stops + ")",
                    backgroundClip: "text",
                    "-webkit-text-fill-color": "transparent"
                };
            }
            const color = colorOf(userId, guildId);
            return color ? { color } : null;
        }

        function paintMembers(guildId) {
            const rows = document.querySelectorAll('[data-list-item-id^="members-"]');
            for (const row of rows.slice(0, MAX_NODES)) {
                const userId = (row.getAttribute("data-list-item-id") || "").slice("members-".length);
                const label = row.querySelector('[class*="username"]') || row.querySelector('[class*="name"]');
                const style = nameStyle(userId, guildId);
                if (style) paint(label, style);
            }
        }

        function paintMessageAuthors(guildId) {
            const names = document.querySelectorAll('[id^="message-username-"]');
            for (const element of names.slice(0, MAX_NODES)) {
                const userId = element.id.slice("message-username-".length);
                const style = nameStyle(userId, guildId);
                if (style) paint(element, style);
            }
        }

        function paintMentions(guildId) {
            const mentions = document.querySelectorAll("[data-mention-id]");
            for (const element of mentions.slice(0, MAX_NODES)) {
                const style = nameStyle(element.getAttribute("data-mention-id"), guildId);
                if (style) paint(element, style);
            }
        }

        function paintVoiceUsers(guildId) {
            const rows = document.querySelectorAll('[data-list-item-id^="channels___"] img[src*="/avatars/"]');
            for (const image of rows.slice(0, MAX_NODES)) {
                const row = image.closest('[data-list-item-id^="channels___"]');
                const userId = idFromAvatar(image.getAttribute("src"));
                const username = row && row.querySelector('[class*="username"]');
                const style = nameStyle(userId, guildId);
                if (style) paint(username, style);
            }
        }

        function paintMessageText(guildId) {
            if (saturation === 0) return;
            const rows = document.querySelectorAll('li[id^="chat-messages-"]');
            for (const row of rows.slice(0, MAX_NODES)) {
                const author = row.querySelector('[id^="message-username-"]');
                const content = row.querySelector('[id^="message-content-"]');
                if (!author || !content) continue;
                const color = colorOf(author.id.slice("message-username-".length), guildId);
                if (!color) continue;
                const value = "color-mix(in oklab, " + color + " " + saturation + "%, var({DEFAULT}))";
                paint(content, {
                    color: value.replace("{DEFAULT}", "--text-default"),
                    "--text-strong": value.replace("{DEFAULT}", "--text-strong"),
                    "--text-muted": value.replace("{DEFAULT}", "--text-muted")
                });
            }
        }

        function scan() {
            const guildId = currentGuildId();
            if (!guildId) return;
            try {
                if (on("memberList", true)) paintMembers(guildId);
                if (on("chatMentions", true)) {
                    paintMessageAuthors(guildId);
                    paintMentions(guildId);
                }
                if (on("voiceUsers", true)) paintVoiceUsers(guildId);
                if (on("colorChatMessages", false)) paintMessageText(guildId);
            } catch (error) {
                ctx.log("roleColorEverywhere scan failed:", String(error));
            }
        }

        let scanQueued = false;

        const stop = ctx.waitFor(
            () => {
                const members = ctx.webpack.findByProps("getMember", "getMembers");
                const guilds = ctx.webpack.findByProps("getGuild", "getGuilds");
                if (!members || !guilds) return null;
                stores.members = members;
                stores.guilds = guilds;
                stores.selectedGuild = ctx.webpack.findByProps("getLastSelectedGuildId") || null;
                return true;
            },
            () => {
                scan();
                timer = setInterval(scan, 2000);
                observer = new MutationObserver(() => {
                    if (scanQueued) return;
                    scanQueued = true;
                    setTimeout(() => {
                        scanQueued = false;
                        scan();
                    }, 300);
                });
                observer.observe(document.body || document.documentElement, { childList: true, subtree: true });
                ctx.log("roleColorEverywhere ready");
            },
            {
                interval: 500,
                onTimeout: () => ctx.log("roleColorEverywhere: Discord stores not found, plugin stays off")
            }
        );

        return () => {
            stop();
            if (timer) clearInterval(timer);
            if (observer) observer.disconnect();
            for (const [element, previous] of painted) {
                if (previous === null) element.removeAttribute("style");
                else element.setAttribute("style", previous);
            }
            painted.clear();
        };
    }
};
