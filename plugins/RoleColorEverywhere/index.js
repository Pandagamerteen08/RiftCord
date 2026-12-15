"use strict";
// Port of Vencord's roleColorEverywhere (GPL-3.0-or-later).
// Vencord adds role colours by rewriting Discord's own render functions.
// RiftCord reads the same stores (GuildMemberStore, GuildRoleStore) and paints
// the DOM instead, so nothing in Discord's code changes.
//
// Extras beyond Vencord:
//   * boldNames        - draw role-coloured names in bold
//   * maxNodes         - how many elements one pass may colour
//   * showHexOnHover   - a title tooltip with the role colour hex
//   * scanIntervalMs   - how often the page is re-scanned
//   * RiftCord.roleColorEverywhere.refresh() / .colorOf(userId) console helpers.

const MAX_NODES = 400;

function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
}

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
        const titled = new Map(); // element -> previous title attribute
        let observer = null;
        let timer = null;
        let debounce = null;

        const on = (key, fallback) => !!ctx.option(key, fallback);
        const saturation = Math.max(0, Math.min(100, Number(ctx.option("messageSaturation", 30)) || 0));
        const bold = on("boldNames", false);
        const maxNodes = clamp(Number(ctx.option("maxNodes", MAX_NODES)) || MAX_NODES, 50, 2000);
        const showHex = on("showHexOnHover", false);
        const scanInterval = clamp(Number(ctx.option("scanIntervalMs", 2000)) || 2000, 500, 60000);

        function paint(element, properties, hex) {
            if (!element) return;
            if (!painted.has(element)) painted.set(element, element.getAttribute("style"));
            for (const [name, value] of Object.entries(properties)) {
                element.style.setProperty(name, value);
            }
            if (showHex && hex) {
                if (!titled.has(element)) titled.set(element, element.getAttribute("title"));
                element.setAttribute("title", "Role colour " + hex);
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
            if (!color) return null;
            return bold ? { color, fontWeight: "700" } : { color };
        }

        function paintMembers(guildId) {
            const rows = document.querySelectorAll('[data-list-item-id^="members-"]');
            for (const row of rows.slice(0, maxNodes)) {
                const userId = (row.getAttribute("data-list-item-id") || "").slice("members-".length);
                const label = row.querySelector('[class*="username"]') || row.querySelector('[class*="name"]');
                const style = nameStyle(userId, guildId);
                if (style) paint(label, style, colorOf(userId, guildId));
            }
        }

        function paintMessageAuthors(guildId) {
            const names = document.querySelectorAll('[id^="message-username-"]');
            for (const element of names.slice(0, maxNodes)) {
                const userId = element.id.slice("message-username-".length);
                const style = nameStyle(userId, guildId);
                if (style) paint(element, style, colorOf(userId, guildId));
            }
        }

        function paintMentions(guildId) {
            const mentions = document.querySelectorAll("[data-mention-id]");
            for (const element of mentions.slice(0, maxNodes)) {
                const userId = element.getAttribute("data-mention-id");
                const style = nameStyle(userId, guildId);
                if (style) paint(element, style, colorOf(userId, guildId));
            }
        }

        function paintVoiceUsers(guildId) {
            const rows = document.querySelectorAll('[data-list-item-id^="channels___"] img[src*="/avatars/"]');
            for (const image of rows.slice(0, maxNodes)) {
                const row = image.closest('[data-list-item-id^="channels___"]');
                const userId = idFromAvatar(image.getAttribute("src"));
                const username = row && row.querySelector('[class*="username"]');
                const style = nameStyle(userId, guildId);
                if (style) paint(username, style, colorOf(userId, guildId));
            }
        }

        function paintMessageText(guildId) {
            if (saturation === 0) return;
            const rows = document.querySelectorAll('li[id^="chat-messages-"]');
            for (const row of rows.slice(0, maxNodes)) {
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
                }, color);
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
                timer = setInterval(scan, scanInterval);
                observer = new MutationObserver(() => {
                    if (scanQueued) return;
                    scanQueued = true;
                    debounce = setTimeout(() => {
                        scanQueued = false;
                        debounce = null;
                        scan();
                    }, 300);
                });
                observer.observe(document.body || document.documentElement, { childList: true, subtree: true });
                if (typeof window !== "undefined") {
                    const host = (window.RiftCord = window.RiftCord || {});
                    host.roleColorEverywhere = {
                        refresh: scan,
                        colorOf: userId => colorOf(userId, currentGuildId())
                    };
                }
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
            if (debounce) clearTimeout(debounce);
            if (observer) observer.disconnect();
            for (const [element, previous] of painted) {
                if (previous === null) element.removeAttribute("style");
                else element.setAttribute("style", previous);
            }
            painted.clear();
            for (const [element, previous] of titled) {
                if (previous === null) element.removeAttribute("title");
                else element.setAttribute("title", previous);
            }
            titled.clear();
            if (typeof window !== "undefined" && window.RiftCord) {
                delete window.RiftCord.roleColorEverywhere;
            }
        };
    }
};
