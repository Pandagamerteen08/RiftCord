"use strict";
// Ported from Vencord's MessageLinkEmbeds plugin (GPL-3.0-or-later).
//
// Vencord adds a React accessory to a message that holds a Discord message
// link. RiftCord cannot add React accessories, so it draws a small card under
// the message instead: the author, the time, the text and a link to jump there.
//
// RiftCord extras: options maxTextLength, showTime, showJumpLink,
// showCopyButton and cacheSize, and a "Copy link" button on each card.

const LINK = /(?<!<)https?:\/\/(?:[\w-]+\.)?discord(?:app)?\.com\/channels\/(\d{17,20}|@me)\/(\d{17,20})\/(\d{17,20})/;
const MAX_CACHE = 200;
const MAX_TEXT = 900;

module.exports = {
    name: "messageLinkEmbeds",
    displayName: "MessageLinkPreview",
    description: "Shows a preview of Discord message links.",
    authors: ["Vencord contributors", "RiftCord port"],

    start(ctx) {
        const cache = new Map(); // "channelId:messageId" -> message | null
        const wanted = new Map(); // element -> true, work in flight
        const options = () => ctx.getOptions();
        const text = key => String(ctx.option(key, "") || "");
        const ids = key => text(key).split(/[\s,]+/).filter(Boolean);

        let api = null;
        let stores = null;
        let queue = [];
        let timer = null;

        function discord() {
            if (stores) return stores;
            stores = {
                channels: ctx.webpack.findByProps("getChannel", "getChannels") || null
            };
            return stores;
        }

        /** Same idea as Vencord's listMode and idList options. */
        function allowed(guildId, channelId, userId) {
            const list = ids("idList");
            if (list.length === 0) return true;
            const listed =
                (guildId && list.includes(guildId)) ||
                (channelId && list.includes(channelId)) ||
                (userId && list.includes(userId));
            return text("listMode") === "whitelist" ? listed : !listed;
        }

        function cacheSet(key, value) {
            cache.set(key, value);
            const limit = Math.min(2000, Math.max(10, Number(ctx.option("cacheSize", MAX_CACHE)) || MAX_CACHE));
            while (cache.size > limit) cache.delete(cache.keys().next().value);
        }

        async function fetchMessage(channelId, messageId) {
            const key = channelId + ":" + messageId;
            if (cache.has(key)) return cache.get(key);

            const found = ctx.webpack.findByProps("getMessage", "getMessages");
            try {
                const local = found && found.getMessage ? found.getMessage(channelId, messageId) : null;
                if (local) {
                    cacheSet(key, local);
                    return local;
                }
            } catch {
                // Not in the cache yet; ask Discord.
            }

            cacheSet(key, null); // a placeholder, so one link is fetched once
            try {
                const response = await api.get({
                    url: "/channels/" + channelId + "/messages",
                    query: { limit: 1, around: messageId },
                    retries: 1
                });
                const body = response && response.body;
                const message = Array.isArray(body) ? body[0] : body;
                if (!message || message.id !== messageId) {
                    return null;
                }
                cacheSet(key, message);
                return message;
            } catch (error) {
                ctx.log("messageLinkEmbeds: fetch failed:", String(error));
                return null;
            }
        }

        function cardFor(anchor, link, message) {
            const card = document.createElement("div");
            card.className = "riftcord-mlp";

            if (options().messageBackgroundColor) card.classList.add("riftcord-mlp-solid");

            const head = document.createElement("div");
            head.className = "riftcord-mlp-head";

            const name = document.createElement("span");
            name.className = "riftcord-mlp-name";
            name.textContent = (message.author && (message.author.global_name || message.author.username)) || "Unknown";
            head.appendChild(name);

            if (ctx.option("showTime", true)) {
                const time = document.createElement("span");
                time.className = "riftcord-mlp-time";
                const stamp = message.timestamp ? new Date(message.timestamp) : null;
                time.textContent = stamp ? stamp.toLocaleString() : "";
                head.appendChild(time);
            }

            if (ctx.option("showJumpLink", true)) {
                const jump = document.createElement("a");
                jump.className = "riftcord-mlp-jump";
                jump.href = link[0];
                jump.textContent = "Jump";
                head.appendChild(jump);
            }

            // RiftCord extra: copy the message link without opening it.
            if (ctx.option("showCopyButton", true)) {
                const copy = document.createElement("button");
                copy.type = "button";
                copy.className = "riftcord-mlp-copy";
                copy.textContent = "Copy link";
                copy.addEventListener("click", event => {
                    event.preventDefault();
                    event.stopPropagation();
                    let copied = false;
                    try {
                        if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
                            navigator.clipboard.writeText(link[0]);
                            copied = true;
                        }
                    } catch {
                        copied = false;
                    }
                    copy.textContent = copied ? "Copied" : "Copy failed";
                    ctx.log(copied ? "messageLinkEmbeds copied:" : "messageLinkEmbeds link:", link[0]);
                });
                head.appendChild(copy);
            }

            const body = document.createElement("div");
            body.className = "riftcord-mlp-body";
            const content = (message.content || "").trim();
            const limit = Math.min(4000, Math.max(100, Number(ctx.option("maxTextLength", MAX_TEXT)) || MAX_TEXT));
            body.textContent = content.length > limit ? content.slice(0, limit) + "..." : content || "(no text)";

            card.append(head, body);

            const attachments = (message.attachments || []).length;
            if (attachments > 0) {
                const extra = document.createElement("div");
                extra.className = "riftcord-mlp-foot";
                extra.textContent = attachments === 1 ? "1 attachment" : attachments + " attachments";
                card.appendChild(extra);
            }

            anchor.appendChild(card);
        }

        async function handle(anchor, link) {
            const channelId = link[2];
            const messageId = link[3];
            const guildId = link[1] === "@me" ? null : link[1];

            const channel = (() => {
                const store = discord().channels;
                try {
                    return store ? store.getChannel(channelId) : null;
                } catch {
                    return null;
                }
            })();

            if (!allowed(guildId, channelId, null)) return;

            const message = await fetchMessage(channelId, messageId);
            if (!message) return;
            if (message.author && !allowed(guildId, channelId, message.author.id)) return;

            // A deleted message is still worth a card, but say so.
            if (message.deleted) {
                const card = document.createElement("div");
                card.className = "riftcord-mlp riftcord-mlp-deleted";
                card.textContent = "This message was deleted.";
                anchor.appendChild(card);
                return;
            }

            if (channel && message.guild_id && !allowed(message.guild_id, channelId, null)) return;

            cardFor(anchor, link, message);
        }

        function scan(root) {
            const nodes = [];
            if (root.nodeType === 1 && root.matches && root.matches("a[href]")) nodes.push(root);
            if (root.querySelectorAll) {
                for (const anchor of root.querySelectorAll('a[href*="/channels/"]')) nodes.push(anchor);
            }

            for (const anchor of nodes) {
                if (anchor.closest && anchor.closest(".riftcord-mlp")) continue;
                const link = LINK.exec(anchor.getAttribute("href") || "");
                if (!link) continue;
                if (!anchor.closest('li[id^="chat-messages-"]')) continue;
                if (anchor.dataset.riftcordMlp === "1") continue;
                anchor.dataset.riftcordMlp = "1";
                if (wanted.has(anchor)) continue;
                wanted.set(anchor, true);
                queue.push({ anchor, link });
            }
        }

        function pump() {
            if (timer || queue.length === 0) return;
            timer = setTimeout(async () => {
                timer = null;
                const item = queue.shift();
                if (item) {
                    try {
                        await handle(item.anchor, item.link);
                    } catch (error) {
                        ctx.log("messageLinkEmbeds: card failed:", String(error));
                    }
                }
                pump();
            }, 120);
        }

        ctx.css(
            "messageLinkEmbeds",
            [
                ".riftcord-mlp{margin-top:4px;max-width:520px;border-left:4px solid #5865f2;border-radius:4px;",
                "background:rgba(88,101,242,.08);padding:6px 10px;font:400 13px/18px system-ui,sans-serif;",
                "color:#dbdee1;white-space:pre-wrap;word-break:break-word}",
                ".riftcord-mlp.riftcord-mlp-solid{background:#2b2d31}",
                ".riftcord-mlp-head{display:flex;gap:8px;align-items:baseline;margin-bottom:2px}",
                ".riftcord-mlp-name{font-weight:600;color:#f2f3f5}",
                ".riftcord-mlp-time{font-size:11px;color:#949ba4}",
                ".riftcord-mlp-jump{margin-left:auto;font-size:11px;color:#00a8fc;text-decoration:none}",
                ".riftcord-mlp-body{color:#dbdee1}",
                ".riftcord-mlp-foot{margin-top:2px;font-size:11px;color:#949ba4}",
                ".riftcord-mlp-deleted{color:#f23f43;border-left-color:#f23f43;background:rgba(242,63,67,.08)}",
                ".riftcord-mlp-copy{margin-left:8px;font:inherit;font-size:11px;color:#dbdee1;background:transparent;",
                "border:1px solid #4e5058;border-radius:4px;padding:0 6px;cursor:pointer}",
                ".riftcord-mlp-copy:hover{border-color:#5865f2}"
            ].join("")
        );

        const observer = new MutationObserver(records => {
            for (const record of records) {
                for (const node of record.addedNodes) {
                    if (node.nodeType !== 1) continue;
                    scan(node);
                }
            }
            pump();
        });

        // Fetching needs Discord's web request function.
        const stopApi = ctx.waitFor(
            () => {
                const found = ctx.webpack.findByProps("getAPIBaseUrl");
                return found && typeof found.get === "function" ? found : null;
            },
            found => {
                api = found;
                observer.observe(document.body || document.documentElement, {
                    childList: true,
                    subtree: true
                });
                ctx.log("messageLinkEmbeds ready");
            },
            { interval: 250 }
        );

        return () => {
            stopApi();
            observer.disconnect();
            if (timer) clearTimeout(timer);
            queue = [];
            wanted.clear();
            ctx.removeCss("messageLinkEmbeds");
        };
    }
};
