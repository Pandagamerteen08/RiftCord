"use strict";
/*
 * Port of Vencord's UnsuppressEmbeds (GPL-3.0-or-later).
 * Original authors: rad, HypedDomi and Vencord contributors.
 *
 * Vencord adds an item to Discord's message menu, then sends a PATCH with the
 * message flags. RiftCord has no menu API, so a right-click waits for Discord's
 * menu to open and adds one item to it. The item sends Discord's own PATCH,
 * through Discord's own request module, so no token is handled here.
 *
 * Extra options and behaviour (not in Vencord): copyLinkItem, logActions,
 * askBeforeSuppress. copyLinkItem adds a "Copy message link" row to the menu.
 */

const EMBED_SUPPRESSED = 1 << 2;
const EMBED_LINKS = 1 << 14;
const ITEM_ID = "riftcord-unsuppress-embeds";

module.exports = {
    name: "unsuppressEmbeds",
    displayName: "UnsuppressEmbeds",
    description: "Right-click a message to show or hide its embeds, when you have the right.",
    authors: ["rad", "HypedDomi", "Vendicated and Vencord contributors", "RiftCord"],

    start(ctx) {
        const copyLinkItem = !!ctx.option("copyLinkItem", false);
        const logActions = !!ctx.option("logActions", true);
        const askBeforeSuppress = !!ctx.option("askBeforeSuppress", false);

        let stores = null;
        let api = null;
        let timer = null;

        async function copyLink(link) {
            try {
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    await navigator.clipboard.writeText(link);
                    ctx.log("unsuppressEmbeds: copied", link);
                    return;
                }
            } catch {
                // Fall through to the log line.
            }
            ctx.log("unsuppressEmbeds: copy failed, link is", link);
        }

        function findStores() {
            if (stores) return stores;
            stores = {
                messages: ctx.webpack.findByProps("getMessage", "getMessages") || null,
                channels: ctx.webpack.findByProps("getChannel", "getChannels") || null,
                permissions: ctx.webpack.findByProps("getChannelPermissions") || null,
                users: ctx.webpack.findByProps("getCurrentUser", "getUser") || null
            };
            return stores;
        }

        function requestModule() {
            if (api) return api;
            api =
                ctx.webpack.findByProps("patch", "del") ||
                ctx.webpack.findByProps("patch", "post") ||
                ctx.webpack.findByProps("getAPIBaseUrl");
            return api;
        }

        function messageAt(target) {
            if (!target || typeof target.closest !== "function") return null;
            const row = target.closest('li[id^="chat-messages-"]');
            if (!row) return null;

            const match = /^chat-messages-(\d+)-(\d+)$/.exec(row.id || "");
            if (!match) return null;

            const channelId = match[1];
            const messageId = match[2];
            const store = findStores().messages;
            const message = store && store.getMessage(channelId, messageId);
            if (!message) return null;
            return { channelId, messageId, message };
        }

        function hasEmbedPermission(channelId, channel) {
            if (channel && typeof channel.isPrivate === "function" && channel.isPrivate()) return true;
            const permissions = findStores().permissions;
            if (!permissions) return true;
            try {
                const perms = permissions.getChannelPermissions({ id: channelId });
                if (typeof perms === "bigint") return (perms & BigInt(EMBED_LINKS)) === BigInt(EMBED_LINKS);
                return (Number(perms) & EMBED_LINKS) === EMBED_LINKS;
            } catch {
                return false;
            }
        }

        function canOffer(info) {
            if (!info) return false;
            const { message, channelId } = info;
            const suppressed = (Number(message.flags) & EMBED_SUPPRESSED) !== 0;
            if (!suppressed && !(message.embeds && message.embeds.length)) return false;

            const channels = findStores().channels;
            const channel = channels && channels.getChannel(channelId);
            const me = findStores().users && findStores().users.getCurrentUser();
            if (me && message.author && message.author.id === me.id) {
                return hasEmbedPermission(channelId, channel);
            }
            return true;
        }

        async function toggle(info) {
            const client = requestModule();
            if (!client || typeof client.patch !== "function") {
                ctx.log("unsuppressEmbeds: Discord's request module was not found");
                return;
            }

            const flags = Number(info.message.flags) || 0;
            const suppressed = (flags & EMBED_SUPPRESSED) !== 0;
            const next = suppressed ? flags & ~EMBED_SUPPRESSED : flags | EMBED_SUPPRESSED;

            if (askBeforeSuppress && !suppressed && typeof window.confirm === "function") {
                if (!window.confirm("Suppress embeds on this message?")) return;
            }

            try {
                await client.patch({
                    url: `/channels/${info.channelId}/messages/${info.messageId}`,
                    body: { flags: next }
                });
                if (logActions) ctx.log("unsuppressEmbeds: message flags are now", next);
            } catch (error) {
                ctx.log("unsuppressEmbeds: request failed:", String(error));
            }
        }

        function addToMenu(info) {
            const menu = document.querySelector('[role="menu"]');
            if (!menu || menu.querySelector("#" + ITEM_ID)) return;

            const suppressed = (Number(info.message.flags) & EMBED_SUPPRESSED) !== 0;
            const item = document.createElement("div");
            item.id = ITEM_ID;
            item.setAttribute("role", "menuitem");
            item.className = "riftcord-unsuppress-item";
            item.textContent = suppressed ? "Unsuppress embeds" : "Suppress embeds";
            item.addEventListener("click", event => {
                event.preventDefault();
                event.stopPropagation();
                item.remove();
                toggle(info);
            });
            menu.appendChild(item);

            if (copyLinkItem) {
                const guildId = info.message.guild_id || "@me";
                const link = "https://discord.com/channels/" + guildId + "/" +
                    info.channelId + "/" + info.messageId;
                const copy = document.createElement("div");
                copy.className = "riftcord-unsuppress-item";
                copy.setAttribute("role", "menuitem");
                copy.textContent = "Copy message link";
                copy.addEventListener("click", event => {
                    event.preventDefault();
                    event.stopPropagation();
                    copy.remove();
                    copyLink(link);
                });
                menu.appendChild(copy);
            }
        }

        const onContextMenu = event => {
            const info = messageAt(event.target);
            if (!canOffer(info)) return;

            // Discord draws its own menu just after this event, so wait a moment
            // and then add one row to that menu.
            if (timer) clearTimeout(timer);
            timer = setTimeout(() => {
                timer = null;
                try {
                    addToMenu(info);
                } catch (error) {
                    ctx.log("unsuppressEmbeds: cannot add the menu item:", String(error));
                }
            }, 60);
        };

        ctx.css(
            "unsuppressEmbeds",
            [
                ".riftcord-unsuppress-item{padding:6px 8px;margin:2px 4px;border-radius:3px;",
                "cursor:pointer;font-size:14px;line-height:18px;color:var(--text-normal,#dbdee1)}",
                ".riftcord-unsuppress-item:hover{background:var(--brand-experiment,#5865f2);color:#fff}"
            ].join("")
        );

        document.addEventListener("contextmenu", onContextMenu, true);
        ctx.log("unsuppressEmbeds ready");

        return () => {
            document.removeEventListener("contextmenu", onContextMenu, true);
            if (timer) clearTimeout(timer);
            const item = document.getElementById(ITEM_ID);
            if (item) item.remove();
            for (const node of document.querySelectorAll(".riftcord-unsuppress-item")) node.remove();
            ctx.removeCss("unsuppressEmbeds");
        };
    }
};
