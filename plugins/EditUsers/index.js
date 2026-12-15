"use strict";
/*
 * RiftCord port of Vencord's EditUsers.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord rewrites fifteen places in Discord's profile and message code. That
 * needs a component patcher, which RiftCord does not have yet. This port does
 * the part that works from outside: it reads the same overrides from the same
 * settings key (`users`) and applies the name, the name colour, the avatar and
 * the banner to what Discord already drew.
 *
 * Not ported, because they need the component patcher: the "Edit User" modal,
 * uploaded local images, nameplates, profile frames, profile effects,
 * decorations, the BOT/SERVER tag override, pronouns, and the per-user flags
 * (keep server avatar, use default avatar, and so on). Overrides are written by
 * hand in settings/settings.json under plugins.editUsers.users.
 */

const AVATAR_ID = /\/(?:avatars|users)\/(\d{15,25})\//;
const ROW = 'li[id^="chat-messages-"], [data-list-item-id^="members-"], [class*="userPopout"], [class*="profilePanel"]';

function userIdFrom(src) {
    const match = AVATAR_ID.exec(src || "");
    return match ? match[1] : null;
}

function nameElement(row) {
    return (
        row.querySelector('h3 [class*="username"]') ||
        row.querySelector('[class*="username"]') ||
        row.querySelector('[class*="nickname"]')
    );
}

module.exports = {
    name: "editUsers",
    displayName: "EditUsers",
    description: "Changes how chosen users look in your client: name, name colour, avatar and banner.",
    authors: ["Vendicated and Vencord contributors", "RiftCord"],

    start(ctx) {
        /** userId -> { username, usernameColor, avatarUrl, bannerUrl } */
        function overrides() {
            const all = ctx.option("users", {});
            return all && typeof all === "object" ? all : {};
        }

        function applyAvatar(row, override) {
            if (!override.avatarUrl) return;
            for (const img of row.querySelectorAll('img[src*="/avatars/"], img[src*="/users/"]')) {
                if (img.src === override.avatarUrl) continue;
                img.src = override.avatarUrl;
                img.dataset.riftcordAvatar = "1";
            }
        }

        function applyName(row, override) {
            const name = nameElement(row);
            if (!name) return;

            if (override.username && name.dataset.riftcordName !== override.username) {
                name.textContent = override.username;
                name.dataset.riftcordName = override.username;
            }
            if (override.usernameColor && name.dataset.riftcordColor !== override.usernameColor) {
                name.style.setProperty("color", override.usernameColor, "important");
                name.dataset.riftcordColor = override.usernameColor;
            }
        }

        function applyBanner(row, override) {
            if (!override.bannerUrl) return;
            for (const img of row.querySelectorAll('[class*="banner"] img, img[class*="banner"]')) {
                if (img.src === override.bannerUrl) continue;
                img.src = override.bannerUrl;
            }
        }

        function applyRow(row) {
            try {
                const overridesNow = overrides();
                let userId = null;

                const square = row.querySelector('img[src*="/avatars/"], img[src*="/users/"]');
                if (square) userId = userIdFrom(square.src);
                if (!userId && row.dataset && row.dataset.riftcordUserId) userId = row.dataset.riftcordUserId;
                if (!userId) return;

                const override = overridesNow[userId];
                if (!override) return;

                applyAvatar(row, override);
                applyName(row, override);
                applyBanner(row, override);
            } catch (error) {
                ctx.log("editUsers: cannot apply a row:", String(error));
            }
        }

        function scan() {
            if (!document.body) return;
            const rows = document.body.querySelectorAll(ROW);
            const limit = Math.min(rows.length, 400);
            for (let i = 0; i < limit; i++) applyRow(rows[i]);
        }

        let timer = null;
        function schedule() {
            if (timer) return;
            timer = setTimeout(() => {
                timer = null;
                scan();
            }, 250);
        }

        const observer = new MutationObserver(() => schedule());
        const target = document.body || document.documentElement;
        observer.observe(target, { childList: true, subtree: true });

        // Discord draws a row again after a scroll or an edit, so a slow pass
        // keeps the names right without watching every change.
        const tick = setInterval(scan, 3000);

        schedule();

        return () => {
            observer.disconnect();
            clearInterval(tick);
            if (timer) clearTimeout(timer);

            // Put the original name and colour back on everything touched.
            for (const el of document.querySelectorAll("[data-riftcord-name], [data-riftcord-color]")) {
                if (el.dataset.riftcordColor) el.style.removeProperty("color");
                delete el.dataset.riftcordName;
                delete el.dataset.riftcordColor;
            }
            ctx.log("editUsers off");
        };
    }
};
