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
 * Extra over Vencord: `applyInMemberList`, `applyInMessages` and `rescanMs`
 * options, and a console helper `RiftCord.editUsers.add(userId, { username,
 * usernameColor, avatarUrl, bannerUrl })`, `.remove(userId)` and `.list()`.
 * Overrides added that way last until the plugin stops, so you can try a name
 * without editing settings.json. The options default to today's behaviour.
 *
 * Not ported, because they need the component patcher: the "Edit User" modal,
 * uploaded local images, nameplates, profile frames, profile effects,
 * decorations, the BOT/SERVER tag override, pronouns, and the per-user flags
 * (keep server avatar, use default avatar, and so on). Overrides are written by
 * hand in settings/settings.json under plugins.editUsers.users.
 */

const AVATAR_ID = /\/(?:avatars|users)\/(\d{15,25})\//;
const MESSAGE_ROW = 'li[id^="chat-messages-"]';
const MEMBER_ROW = '[data-list-item-id^="members-"]';
const OTHER_ROW = '[class*="userPopout"], [class*="profilePanel"]';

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
        // New options. Defaults keep the old behaviour on every row.
        const applyInMemberList = !!ctx.option("applyInMemberList", true);
        const applyInMessages = !!ctx.option("applyInMessages", true);
        const rescanMs = Math.max(1000, Math.trunc(Number(ctx.option("rescanMs", 3000))) || 3000);

        /** userId -> { ...fields }. Session overrides on top of settings. */
        const session = new Map();

        // New behaviour: try an override from the console, no settings edit.
        if (typeof window !== "undefined") {
            window.RiftCord = window.RiftCord || {};
            window.RiftCord.editUsers = {
                add: (userId, fields) => {
                    if (!userId || !fields || typeof fields !== "object") return false;
                    session.set(String(userId), { ...(session.get(String(userId)) || {}), ...fields });
                    schedule();
                    return true;
                },
                remove: userId => {
                    const done = session.delete(String(userId));
                    schedule();
                    return done;
                },
                list: () => {
                    const ids = new Set([...Object.keys(overrides()), ...session.keys()]);
                    const out = {};
                    for (const id of ids) out[id] = { ...(overrides()[id] || {}), ...(session.get(id) || {}) };
                    return out;
                }
            };
        }

        /** userId -> { username, usernameColor, avatarUrl, bannerUrl } */
        function overrides() {
            const all = ctx.option("users", {});
            if (!all || typeof all !== "object") return {};
            if (session.size === 0) return all;
            const merged = { ...all };
            for (const [id, fields] of session) merged[id] = { ...(merged[id] || {}), ...fields };
            return merged;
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

        function rowAllowed(row) {
            if (!applyInMessages && row.matches && row.matches(MESSAGE_ROW)) return false;
            if (!applyInMemberList && row.matches && row.matches(MEMBER_ROW)) return false;
            return true;
        }

        function applyRow(row) {
            try {
                if (!rowAllowed(row)) return;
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
            const rows = document.body.querySelectorAll(`${MESSAGE_ROW}, ${MEMBER_ROW}, ${OTHER_ROW}`);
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
        const tick = setInterval(scan, rescanMs);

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
            if (typeof window !== "undefined" && window.RiftCord) {
                delete window.RiftCord.editUsers;
            }
            session.clear();
            ctx.log("editUsers off");
        };
    }
};
