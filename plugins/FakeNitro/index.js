"use strict";
/*
 * RiftCord port of Vencord's FakeNitro plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Two parts:
 *
 * 1. Premium flags. Discord asks a store "can this account do X". Those
 *    answers are replaced, so client themes, app icons, stream quality and
 *    custom stickers behave as if the account had Nitro.
 *
 * 2. Fake emoji and stickers. Discord refuses to send an emoji or a sticker
 *    the account may not use. RiftCord rewrites the message before it is sent
 *    and puts a normal link to the image in its place, with the size and the
 *    name the user chose.
 *
 * What RiftCord adds on top of Vencord:
 *   * a local fallback for a custom emoji picture that fails to load: the
 *     picture is replaced with its text code, so the message still reads;
 *   * four options Vencord does not have: linkOnlyMode, hideNitroUpsell,
 *     clampSizes and stickerFallbackText.
 *
 * Note: nothing here claims the account has Nitro. Other people see links.
 */

const DEFAULT_EMOJI_SIZE = 48;
const DEFAULT_STICKER_SIZE = 160;
const MIN_SIZE = 16;
const MAX_SIZE = 512;
const EMOJI_URL = /^https?:\/\/cdn\.discordapp\.com\/emojis\/(\d+)\.(png|gif|webp)/i;

module.exports = {
    name: "fakeNitro",
    displayName: "FakeNitro",
    description: "Sends fake emoji and stickers, unlocks client themes, app icons and stream quality, and falls back to text when an emoji picture fails.",
    authors: ["Arjix", "D3SOX", "Vendicated", "fawn", "captain", "Nuckyz", "AutumnVN", "sadan"],

    start(ctx) {
        const webpack = ctx.webpack;
        const on = (key, fallback) => !!ctx.option(key, fallback);

        /** A size that Discord accepts. Out of range values are pulled back in. */
        const size = (key, fallback) => {
            const raw = Number(ctx.option(key, fallback));
            const value = Number.isFinite(raw) && raw > 0 ? Math.round(raw) : fallback;
            if (!on("clampSizes", true)) return value;
            return Math.max(MIN_SIZE, Math.min(MAX_SIZE, value));
        };

        // --- 1. Premium flags ------------------------------------------

        const flags = [
            ["canUseCustomStickersEverywhere", () => on("enableStickerBypass", true)],
            ["canStreamQuality", () => on("enableStreamQualityBypass", true)],
            ["canUseHighVideoUploadQuality", () => on("enableStreamQualityBypass", true)],
            ["canUseClientThemes", () => true],
            ["canUsePremiumAppIcons", () => true]
        ];

        const cancelFlags = ctx.waitFor(
            () => webpack.findByProps("canUseCustomStickersEverywhere", "canStreamQuality"),
            premium => {
                for (const [key, allowed] of flags) {
                    try {
                        ctx.patch(premium, key, { instead: () => allowed() });
                    } catch (error) {
                        ctx.log("cannot patch", key, String(error));
                    }
                }
                ctx.log("premium flags replaced");
            },
            { onTimeout: () => ctx.log("premium flag store not found; premium bypass is off") }
        );

        // --- 2. Message rewrite ----------------------------------------

        const me = () => {
            const UserStore = webpack.findByProps("getUser", "getCurrentUser");
            try {
                return (UserStore && UserStore.getCurrentUser()) || null;
            } catch {
                return null;
            }
        };

        const premiumType = () => {
            const user = me();
            return user && typeof user.premiumType === "number" ? user.premiumType : 0;
        };

        const currentGuildId = () => {
            const GuildStore = webpack.findByProps("getGuildId", "getLastSelectedGuildId");
            try {
                return (GuildStore && GuildStore.getGuildId()) || null;
            } catch {
                return null;
            }
        };

        const linkText = name => {
            const template = String(ctx.option("hyperLinkText", "{{NAME}}"));
            return template.split("{{NAME}}").join(name);
        };

        const wrapLink = (url, name) => {
            if (on("linkOnlyMode", false)) return url;
            return on("useHyperLinks", true) ? "[" + linkText(name) + "](" + url + ")" : url;
        };

        /** True when the account cannot use this emoji without Nitro. */
        const emojiNeedsNitro = (id, animated) => {
            const EmojiStore = webpack.findByProps("getCustomEmojiById", "getGuilds");
            let emoji = null;
            try {
                emoji = EmojiStore ? EmojiStore.getCustomEmojiById(id) : null;
            } catch {
                emoji = null;
            }

            const type = premiumType();
            const animatedEmoji = animated === "a" || !!(emoji && emoji.animated);

            if (type >= 2) return false; // Nitro: Discord allows it.
            if (animatedEmoji) return true; // Animated emoji needs Nitro.
            if (!emoji || !emoji.guildId) return false;
            return emoji.guildId !== currentGuildId();
        };

        const rewriteEmoji = content => {
            if (!on("enableEmojiBypass", true)) return content;
            const emojiSize = size("emojiSize", DEFAULT_EMOJI_SIZE);

            return content.replace(/<(a?):(\w+):(\d+)>/g, (match, animated, name, id) => {
                try {
                    if (!emojiNeedsNitro(id, animated)) return match;
                    const ext = animated === "a" ? "gif" : "png";
                    const url =
                        "https://cdn.discordapp.com/emojis/" + id + "." + ext +
                        "?size=" + emojiSize + "&name=" + encodeURIComponent(name) + "&lossless=true";
                    return wrapLink(url, name);
                } catch (error) {
                    ctx.log("emoji rewrite failed:", String(error));
                    return match;
                }
            });
        };

        const rewriteSticker = payload => {
            if (!on("enableStickerBypass", true)) return;
            const ids = Array.isArray(payload.stickerIds) ? payload.stickerIds : null;
            if (!ids || !ids.length) return;

            const StickersStore = webpack.findByProps("getStickerById", "getPremiumPacks");
            const id = ids[0];
            let sticker = null;
            try {
                sticker = StickersStore ? StickersStore.getStickerById(id) : null;
            } catch {
                sticker = null;
            }

            const name = (sticker && sticker.name) || "Sticker";

            // A sticker the store cannot name may not load either. In that case
            // a short text is better than a broken picture.
            if (!sticker && on("stickerFallbackText", true)) {
                const fallback = "[sticker]";
                payload.content = payload.content ? payload.content + " " + fallback : fallback;
                ids.length = 0;
                return;
            }

            const stickerSize = size("stickerSize", DEFAULT_STICKER_SIZE);
            const url =
                "https://media.discordapp.net/stickers/" + id + ".png" +
                "?size=" + stickerSize + "&name=" + encodeURIComponent(name) + "&lossless=true";

            const text = wrapLink(url, name);
            payload.content = payload.content ? payload.content + " " + text : text;
            ids.length = 0;
        };

        /** Rewrite every object argument that carries message content. */
        const rewriteArgs = args => {
            if (!on("transformEmojis", true) && !on("transformStickers", true)) return;
            for (const arg of args) {
                if (!arg || typeof arg !== "object") continue;

                if (typeof arg.content === "string" && on("transformEmojis", true)) {
                    const next = rewriteEmoji(arg.content);
                    if (next !== arg.content) {
                        arg.content = next;
                        ctx.log("rewrote a message for FakeNitro");
                    }
                }

                rewriteSticker(arg);
            }
        };

        const cancelSend = ctx.waitFor(
            () => webpack.findByProps("sendMessage", "editMessage"),
            actions => {
                for (const name of ["sendMessage", "editMessage"]) {
                    try {
                        ctx.patch(actions, name, { before: args => rewriteArgs(args) });
                    } catch (error) {
                        ctx.log("cannot patch", name, String(error));
                    }
                }
                ctx.log("send and edit hooks ready");
            },
            { onTimeout: () => ctx.log("message actions not found; sending bypass is off") }
        );

        // --- 3. Local emoji picture fallback ----------------------------

        const emojiName = url => {
            try {
                return new URL(url).searchParams.get("name");
            } catch {
                return null;
            }
        };

        /** A custom emoji picture that did not load becomes its text code. */
        function onImageError(event) {
            try {
                const image = event.target;
                if (!image || image.tagName !== "IMG") return;
                const source = image.currentSrc || image.src || "";
                if (!EMOJI_URL.test(source)) return;

                const code = ":" + (emojiName(source) || "emoji") + ":";
                const span = document.createElement("span");
                span.className = "riftcord-fakenitro-emoji";
                span.textContent = code;
                span.title = "The emoji picture did not load. RiftCord shows its code instead.";
                image.replaceWith(span);
            } catch (error) {
                ctx.log("emoji fallback failed:", String(error));
            }
        }

        document.addEventListener("error", onImageError, true);

        ctx.css(
            "fakenitro",
            [
                ".riftcord-fakenitro-emoji{color:inherit;font-style:italic;opacity:.8}",
                "html.riftcord-hide-nitro-upsell [class*=\"premiumPromotion\"],",
                "html.riftcord-hide-nitro-upsell [class*=\"nitroUpsell\"],",
                "html.riftcord-hide-nitro-upsell [aria-label=\"Nitro\"][class*=\"upsell\"]{display:none!important}",
                "html.riftcord-hide-nitro-upsell [class*=\"sidebar\"][class*=\"premium\"]{display:none!important}"
            ].join("")
        );

        const hideUpsell = on("hideNitroUpsell", false);
        if (hideUpsell) document.documentElement.classList.add("riftcord-hide-nitro-upsell");

        return () => {
            cancelFlags();
            cancelSend();
            document.removeEventListener("error", onImageError, true);
            document.documentElement.classList.remove("riftcord-hide-nitro-upsell");
            for (const span of document.querySelectorAll(".riftcord-fakenitro-emoji")) span.remove();
            ctx.removeCss("fakenitro");
        };
    }
};
