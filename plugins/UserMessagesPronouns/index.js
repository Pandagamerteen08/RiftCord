"use strict";
/*
 * Port of Vencord's UserMessagesPronouns (GPL-3.0-or-later).
 * Original authors: Tyman, TheKodeToad, Ven, Elvyra and Vencord contributors.
 *
 * Vencord adds its component to the message header by source patch. RiftCord
 * reads the pronouns from Discord's profile store and puts a small span next to
 * the message time instead. Nothing leaves the client.
 *
 * Extra options and behaviour (not in Vencord): separator, maxLength,
 * copyOnClick. Clicking the pronoun span copies the pronouns to the clipboard.
 */

const AUTO_MODERATION_ACTION = 24;

module.exports = {
    name: "userMessagesPronouns",
    displayName: "UserMessagesPronouns",
    description: "Shows the pronouns from a user's Discord profile next to the message time.",
    authors: ["Tyman", "TheKodeToad", "Ven", "Elvyra", "Vendicated and Vencord contributors", "RiftCord"],

    start(ctx) {
        // Same two option keys Vencord uses.
        const lower = String(ctx.option("pronounsFormat", "LOWERCASE")).toUpperCase() !== "CAPITALIZED";
        const showSelf = !!ctx.option("showSelf", true);
        const separator = String(ctx.option("separator", "•"));
        const maxLength = Math.max(1, Math.min(200, Number(ctx.option("maxLength", 40)) || 40));
        const copyOnClick = !!ctx.option("copyOnClick", true);

        function copyText(text) {
            try {
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(text).catch(() => {
                        ctx.log("userMessagesPronouns: copied text is", text);
                    });
                    return;
                }
            } catch {
                // Fall through to the log line.
            }
            ctx.log("userMessagesPronouns: copy failed, text is", text);
        }

        let stores = null;
        let pending = new Set();
        let flushTimer = null;

        function findStores() {
            if (stores) return stores;
            stores = {
                messages: ctx.webpack.findByProps("getMessage", "getMessages") || null,
                profiles: ctx.webpack.findByProps("getUserProfile", "getGuildMemberProfile") || null,
                channels: ctx.webpack.findByProps("getChannel", "getChannels") || null,
                users: ctx.webpack.findByProps("getCurrentUser", "getUser") || null
            };
            return stores;
        }

        function pronounsOf(userId, channelId) {
            const { profiles, channels } = findStores();
            if (!profiles) return "";

            let text = "";
            try {
                const channel = channels && channels.getChannel(channelId);
                const guildId = channel && channel.guild_id;
                if (guildId && typeof profiles.getGuildMemberProfile === "function") {
                    const member = profiles.getGuildMemberProfile(userId, guildId);
                    text = (member && member.pronouns) || "";
                }
                if (!text) {
                    const global = profiles.getUserProfile(userId);
                    text = (global && global.pronouns) || "";
                }
            } catch {
                return "";
            }

            return String(text).trim().replace(/\n+/g, "");
        }

        function decorate(row) {
            if (!row || row.querySelector(".riftcord-pronouns")) return;

            const match = /^chat-messages-(\d+)-(\d+)$/.exec(row.id || "");
            if (!match) return;

            const channelId = match[1];
            const messageId = match[2];
            const { messages, users } = findStores();
            const message = messages && messages.getMessage(channelId, messageId);
            if (!message || !message.author) return;

            // Same skips as Vencord: bots, system messages, automod notices.
            if (message.author.bot || message.author.system) return;
            if (message.type === AUTO_MODERATION_ACTION) return;

            const me = users && users.getCurrentUser();
            if (!showSelf && me && message.author.id === me.id) return;

            const pronouns = pronounsOf(message.author.id, channelId);
            if (!pronouns) return;

            const timestamp = row.querySelector('[class*="timestamp"]');
            if (!timestamp || !timestamp.parentElement) return;

            const shown = pronouns.length > maxLength ? pronouns.slice(0, maxLength - 1) + "…" : pronouns;
            const text = lower ? shown.toLowerCase() : shown;

            const span = document.createElement("span");
            span.className = "riftcord-pronouns";
            span.textContent = (separator ? separator + " " : "") + text;
            if (copyOnClick) {
                span.style.cursor = "copy";
                span.title = "Pronouns. Click to copy.";
                span.addEventListener("click", () => copyText(text));
            } else {
                span.title = "Pronouns";
            }
            timestamp.insertAdjacentElement("afterend", span);
        }

        function flush() {
            flushTimer = null;
            const rows = pending;
            pending = new Set();
            for (const row of rows) {
                try {
                    decorate(row);
                } catch (error) {
                    ctx.log("userMessagesPronouns failed on one message:", String(error));
                }
            }
        }

        function queue(row) {
            pending.add(row);
            if (flushTimer) return;
            flushTimer = setTimeout(flush, 150);
        }

        const observer = new MutationObserver(records => {
            for (const record of records) {
                for (const node of record.addedNodes) {
                    if (node.nodeType !== 1) continue;
                    if (node.matches && node.matches('li[id^="chat-messages-"]')) queue(node);
                    else if (node.querySelectorAll) {
                        for (const row of node.querySelectorAll('li[id^="chat-messages-"]')) queue(row);
                    }
                }
            }
        });

        ctx.css(
            "userMessagesPronouns",
            ".riftcord-pronouns{margin-left:6px;font-size:.6875rem;line-height:1.375rem;" +
                "color:var(--text-muted,#949ba4);white-space:nowrap}"
        );

        observer.observe(document.body || document.documentElement, {
            childList: true,
            subtree: true
        });

        // Messages that are already on screen.
        for (const row of document.querySelectorAll('li[id^="chat-messages-"]')) queue(row);

        ctx.log("userMessagesPronouns ready");

        return () => {
            observer.disconnect();
            if (flushTimer) clearTimeout(flushTimer);
            pending.clear();
            for (const span of document.querySelectorAll(".riftcord-pronouns")) span.remove();
            ctx.removeCss("userMessagesPronouns");
        };
    }
};
