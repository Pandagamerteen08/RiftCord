"use strict";
/*
 * RiftCord port of Vencord's WhoReacted plugin. Original: Vencord,
 * GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord renders a row of reactor avatars next to every reaction.
 * RiftCord draws the same row, but asks Discord for the reactor list the first
 * time you hover a reaction, then keeps the answer. That way a busy channel
 * does not fire one request per reaction on start. The request is the same
 * one Discord's own "who reacted" list makes, through Discord's own client.
 *
 * RiftCord extras: `avatarSize` (14-28 px), `hideBots` (leave bots out of the
 * row), `cacheMinutes` (0 = keep the answer until Discord restarts) and
 * `copyNamesOnClick` (click a row to copy the reactor names; the row title also
 * names them).
 */

const AVATAR_PILL = '[class*="reactionInner"], [class*="reaction_"], [class*="reaction "]';

module.exports = {
    name: "whoReacted",
    displayName: "WhoReacted",
    description: "Shows the avatars of the people who reacted, under the reactions.",
    authors: ["Vendicated and Vencord contributors", "RiftCord"],

    start(ctx) {
        const clickableAvatars = !!ctx.option("clickableAvatars", true);
        const reactionLimit = Number(ctx.option("reactionLimit", 8));
        const reactorLimit = Number(ctx.option("reactorLimit", 0));
        const onlyWritable = !!ctx.option("disableReadOnlyChannels", false);
        // RiftCord extras.
        const avatarSize = (() => {
            const value = Number(ctx.option("avatarSize", 18));
            return Number.isFinite(value) ? Math.min(28, Math.max(14, Math.round(value))) : 18;
        })();
        const hideBots = !!ctx.option("hideBots", false);
        const copyNamesOnClick = !!ctx.option("copyNamesOnClick", true);
        const cacheMinutes = Math.max(0, Number(ctx.option("cacheMinutes", 0)) || 0);

        /** "messageId:emojiKey" -> { users, fetched } */
        const cache = new Map();
        let messageStore = null;
        let rest = null;
        let channels = null;
        let permissions = null;
        let permissionBits = null;
        let busy = false;

        function avatarUrl(user) {
            if (user.avatar) {
                const ext = user.avatar.startsWith("a_") ? "gif" : "png";
                return "https://cdn.discordapp.com/avatars/" + user.id + "/" + user.avatar + "." + ext + "?size=32";
            }
            const index = Number(BigInt(user.id) >> 22n) % 6;
            return "https://cdn.discordapp.com/embed/avatars/" + index + ".png";
        }

        function idsOf(row) {
            const match = /^chat-messages-(\d+)-(\d+)$/.exec(row.id || "");
            return match ? { channelId: match[1], messageId: match[2] } : null;
        }

        /** The emoji part of the reaction, in the form Discord's API wants. */
        function emojiOf(pill) {
            const img = pill.querySelector("img");
            if (img) {
                const id = /\/emojis\/(\d+)\./.exec(img.src || "");
                const name = (img.getAttribute("alt") || "").replace(/:/g, "");
                if (id) return { key: name + ":" + id[1], custom: true };
                if (name) return { key: encodeURIComponent(name), custom: false };
            }
            const text = (pill.textContent || "").trim();
            if (!text) return null;
            // The visible text is the emoji itself, then the count.
            const emoji = Array.from(text)[0];
            return emoji ? { key: encodeURIComponent(emoji), custom: false } : null;
        }

        function canWrite(channelId) {
            if (!onlyWritable) return true;
            if (!channels || !permissions || !permissionBits) return true;
            try {
                const channel = channels.getChannel(channelId);
                if (!channel || channel.isPrivate && channel.isPrivate()) return true;
                return permissions.can(permissionBits.SEND_MESSAGES, channel);
            } catch {
                return true;
            }
        }

        function paint(row, messageKey, users) {
            // RiftCord extra: bots can be left out of the row.
            if (hideBots) users = (users || []).filter(user => !user.bot);
            if (!users || users.length === 0) {
                const old = row.querySelector(".riftcord-whoreacted-row");
                if (old) old.remove();
                return;
            }
            let line = row.querySelector(".riftcord-whoreacted-row");
            if (!line) {
                line = document.createElement("div");
                line.className = "riftcord-whoreacted-row";
                const reactions = row.querySelector('[class*="reactions"]') || row;
                reactions.appendChild(line);
            }
            line.textContent = "";
            line.title = users.slice(0, 25).map(user => user.globalName || user.username || "user").join(", ") +
                (users.length > 25 ? " and " + (users.length - 25) + " more" : "");
            if (copyNamesOnClick) {
                line.style.cursor = "pointer";
                line.onclick = event => {
                    event.stopPropagation();
                    const names = users.map(user => user.globalName || user.username || "user").join(", ");
                    try {
                        if (navigator.clipboard && navigator.clipboard.writeText) {
                            navigator.clipboard.writeText(names)
                                .then(() => ctx.log("whoReacted: names copied"))
                                .catch(() => ctx.log("whoReacted: names", names));
                        } else {
                            ctx.log("whoReacted: names", names);
                        }
                    } catch {
                        ctx.log("whoReacted: names", names);
                    }
                };
            }
            for (const user of users.slice(0, 5)) {
                const picture = document.createElement("img");
                picture.className = "riftcord-whoreacted-avatar";
                picture.src = avatarUrl(user);
                picture.alt = user.username || "user";
                picture.title = (user.globalName || user.username || "user") +
                    (user.bot ? " (bot)" : "");
                if (clickableAvatars) {
                    // Vencord opens the profile here. RiftCord only keeps the
                    // click away from the reaction button.
                    picture.addEventListener("click", event => event.stopPropagation());
                }
                line.appendChild(picture);
            }
            if (users.length > 5) {
                const more = document.createElement("span");
                more.className = "riftcord-whoreacted-more";
                more.textContent = "+" + (users.length - 5);
                line.appendChild(more);
            }
            line.dataset.key = messageKey;
        }

        function load(row, message, pill, emoji, ids) {
            const messageKey = message.id + ":" + emoji.key;
            let entry = cache.get(messageKey);

            if (!entry) {
                entry = { users: [], fetched: false };
                cache.set(messageKey, entry);
            }
            if (entry.fetched) {
                // RiftCord extra: an old answer can be dropped after cacheMinutes.
                const stale = cacheMinutes > 0 && entry.at && Date.now() - entry.at > cacheMinutes * 60_000;
                if (!stale) {
                    paint(row, messageKey, entry.users);
                    return;
                }
                entry.fetched = false;
            }
            if (!rest || busy) return;

            busy = true;
            const url = "/channels/" + ids.channelId + "/messages/" + ids.messageId +
                "/reactions/" + emoji.key;
            let request;
            try {
                request = rest.get({ url, query: { limit: 100, type: 0 }, oldFormErrors: true });
            } catch (error) {
                busy = false;
                ctx.log("whoReacted: request failed:", String(error));
                return;
            }

            Promise.resolve(request)
                .then(answer => {
                    const list = Array.isArray(answer) ? answer : answer && answer.body;
                    entry.users = Array.isArray(list) ? list : [];
                    entry.fetched = true;
                    entry.at = Date.now();
                    paint(row, messageKey, entry.users);
                })
                .catch(error => {
                    // A 403 or a rate limit is not an error the user must see.
                    entry.fetched = true;
                    ctx.log("whoReacted: reactor list refused for", emoji.key, String(error).slice(0, 120));
                })
                .finally(() => {
                    busy = false;
                });
        }

        const onOver = event => {
            const target = event.target;
            if (!target || typeof target.closest !== "function") return;
            const pill = target.closest(AVATAR_PILL);
            if (!pill) return;

            const row = pill.closest('li[id^="chat-messages-"]');
            if (!row || !messageStore) return;

            const ids = idsOf(row);
            if (!ids) return;
            if (!canWrite(ids.channelId)) return;

            const message = messageStore.getMessage(ids.channelId, ids.messageId);
            if (!message || !Array.isArray(message.reactions)) return;
            if (message.reactions.length > reactionLimit) return;

            const emoji = emojiOf(pill);
            if (!emoji) return;

            const reaction = message.reactions.find(item => {
                const id = item.emoji && item.emoji.id ? item.emoji.id : "";
                return emoji.custom ? id && emoji.key.endsWith(id) : item.emoji && item.emoji.name;
            });
            const count = reaction ? Number(reaction.count || 0) : 0;
            if (reactorLimit !== 0 && count > reactorLimit) return;

            load(row, message, pill, emoji, ids);
        };

        ctx.css(
            "whoReacted",
            [
                ".riftcord-whoreacted-row{display:flex;align-items:center;gap:2px;margin:2px 0 0 4px}",
                ".riftcord-whoreacted-avatar{width:" + avatarSize + "px;height:" + avatarSize + "px;border-radius:50%;",
                "object-fit:cover;background:#2b2d31}",
                ".riftcord-whoreacted-more{font:600 11px/1 system-ui,sans-serif;color:#b5bac1;",
                "margin-left:2px}"
            ].join("")
        );

        document.addEventListener("mouseover", onOver);
        ctx.log("whoReacted ready");

        ctx.waitFor(
            () => ctx.webpack.findByProps("getMessage", "getMessages"),
            store => {
                messageStore = store;
                rest = ctx.webpack.findByProps("get", "post", "put", "del") || null;
                channels = ctx.webpack.findByProps("getChannel", "getChannels") || null;
                permissions = ctx.webpack.findByProps("can", "canBasicChannel") || null;
                permissionBits = ctx.webpack.findByProps("SEND_MESSAGES", "VIEW_CHANNEL") || null;
                if (!rest) {
                    ctx.log("whoReacted: Discord's request module not found; avatars stay off");
                }
            },
            { interval: 500 }
        );

        return () => {
            document.removeEventListener("mouseover", onOver);
            for (const line of document.querySelectorAll(".riftcord-whoreacted-row")) {
                line.onclick = null;
                line.remove();
            }
            cache.clear();
            ctx.removeCss("whoReacted");
        };
    }
};
