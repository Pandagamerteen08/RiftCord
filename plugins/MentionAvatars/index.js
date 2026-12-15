"use strict";
/*
 * RiftCord port of Vencord's MentionAvatars (GPL-3.0-or-later).
 *
 * Vencord replaces Discord's mention component so a user mention draws the
 * avatar and a role mention draws the role icon. RiftCord cannot replace a
 * component, so this port looks at the mentions Discord has drawn and adds the
 * picture in front of the name.
 *
 * Discord data: the mention span carries the user or role id in a data
 * attribute; the name and colour stay Discord's own.
 */

const CDN = "https://cdn.discordapp.com";
const DEFAULT_ROLE_ICON =
    "data:image/svg+xml," +
    encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor">' +
            '<path d="M14 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM2 19c0-3.5 3.3-6 8-6s8 2.5 8 6v1H2v-1Z"/>' +
            "</svg>"
    );

function avatarUrl(user, guildId) {
    try {
        if (typeof user.getAvatarURL === "function") {
            const url = user.getAvatarURL(guildId, 16, false);
            if (url) return url;
        }
        if (user.avatar) return CDN + "/avatars/" + user.id + "/" + user.avatar + ".webp?size=16";
        const index = Number((BigInt(user.id) >> 22n) % 6n);
        return CDN + "/embed/avatars/" + index + ".png";
    } catch {
        return null;
    }
}

module.exports = {
    name: "mentionAvatars",
    displayName: "MentionAvatars",
    description: "Shows the avatar next to a user mention and the role icon next to a role mention.",
    authors: ["Vendicated", "SerStars", "RiftCord"],

    start(ctx) {
        const showAtSymbol = !!ctx.option("showAtSymbol", true);

        const modules = {};
        const seen = new WeakSet();
        let stopped = false;
        let pending = null;

        function find() {
            modules.users = modules.users || ctx.webpack.findByProps("getUser", "getCurrentUser");
            modules.roles = modules.roles || ctx.webpack.findByProps("getRole", "getRoles");
            modules.selectedGuild =
                modules.selectedGuild || ctx.webpack.findByProps("getGuildId", "getLastSelectedGuildId");
            return modules.users;
        }

        function guildIdNow() {
            try {
                return modules.selectedGuild ? modules.selectedGuild.getGuildId() : null;
            } catch {
                return null;
            }
        }

        function idOf(element) {
            const data = element.dataset || {};
            return (
                data.mentionId ||
                element.getAttribute("data-mention-id") ||
                data.roleId ||
                element.getAttribute("data-role-id") ||
                null
            );
        }

        function makeIcon(src, isRole) {
            const img = document.createElement("img");
            img.className = "riftcord-ma-icon" + (isRole ? " riftcord-ma-role" : "");
            img.src = src;
            img.loading = "lazy";
            img.setAttribute("aria-hidden", "true");
            return img;
        }

        function decorate(element) {
            if (!element || element.querySelector(":scope > img.riftcord-ma-icon")) return;

            const id = idOf(element);
            if (!id || !/^\d{5,}$/.test(id)) return;

            const guildId = guildIdNow();

            let user = null;
            try {
                user = modules.users ? modules.users.getUser(id) : null;
            } catch {
                user = null;
            }

            if (user) {
                const src = avatarUrl(user, guildId);
                if (src) element.insertBefore(makeIcon(src, false), element.firstChild);
            } else {
                let role = null;
                try {
                    role = guildId && modules.roles ? modules.roles.getRole(guildId, id) : null;
                } catch {
                    role = null;
                }
                if (!role) return;
                const src = role.icon
                    ? CDN + "/role-icons/" + id + "/" + role.icon + ".webp?size=24&quality=lossless"
                    : DEFAULT_ROLE_ICON;
                element.insertBefore(makeIcon(src, true), element.firstChild);
            }

            if (!showAtSymbol) {
                // Discord draws "@name"; drop the "@" instead of drawing it.
                const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
                const text = walker.nextNode();
                if (text && text.data.trimStart().startsWith("@")) {
                    text.data = text.data.replace(/^(\s*)@/, "$1");
                }
            }
        }

        function scan(root) {
            if (stopped || !root || !find()) return;
            const nodes =
                root.nodeType === 1 && root.matches('span[class*="mention"]')
                    ? [root]
                    : Array.from((root.querySelectorAll ? root.querySelectorAll('span[class*="mention"]') : []));
            for (const node of nodes) {
                if (seen.has(node)) continue;
                seen.add(node);
                try {
                    decorate(node);
                } catch (error) {
                    ctx.log("mentionAvatars: one mention failed:", String(error));
                }
            }
        }

        function schedule(root) {
            if (stopped) return;
            if (pending) {
                pending.push(root);
                return;
            }
            pending = [root];
            setTimeout(() => {
                const roots = pending || [];
                pending = null;
                if (stopped) return;
                for (const item of roots) scan(item);
            }, 150);
        }

        ctx.css(
            "mentionAvatars",
            [
                "img.riftcord-ma-icon{vertical-align:middle;width:1em!important;height:1em;",
                "border-radius:50%;margin:0 4px .2rem 2px;box-sizing:border-box;object-fit:cover}",
                "img.riftcord-ma-role{margin:0 2px .2rem 4px}"
            ].join("")
        );

        const observer = new MutationObserver(records => {
            for (const record of records) {
                for (const node of record.addedNodes) {
                    if (node.nodeType === 1) schedule(node);
                }
            }
        });

        const start = () => {
            observer.observe(document.body || document.documentElement, { childList: true, subtree: true });
            scan(document.body || document.documentElement);
            ctx.log("mentionAvatars ready");
        };

        const stopWaiting = ctx.waitFor(find, start, {
            interval: 250,
            onTimeout: () => ctx.log("mentionAvatars: UserStore not found, plugin stays off")
        });

        return () => {
            stopped = true;
            stopWaiting();
            observer.disconnect();
            pending = null;
            for (const img of document.querySelectorAll("img.riftcord-ma-icon")) img.remove();
            ctx.removeCss("mentionAvatars");
        };
    }
};
