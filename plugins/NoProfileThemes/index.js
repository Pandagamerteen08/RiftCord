"use strict";
/*
 * RiftCord port of Vencord's NoProfileThemes (GPL-3.0-or-later).
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord patches one store getter, `canEditThemes`, so Discord does not draw a
 * Nitro profile theme for anyone but you.
 *
 * RiftCord cannot change that getter, so it takes the theme off the drawn
 * profile instead: every profile element that belongs to another user gets a
 * class that clears the profile gradient and puts the normal background back.
 * Your own profile keeps its theme. Nothing is sent to Discord, and the class
 * is removed from every element when the plugin stops.
 */

const PROFILE = [
    '[class*="userProfileModal"]',
    '[class*="userPopout"]',
    '[class*="profilePanel"]',
    '[class*="themeColors"]',
    '[class*="profileTheme"]'
].join(",");

const CSS = [
    ".riftcord-no-profile-theme{",
    "--profile-gradient-primary-color:var(--background-floating)!important;",
    "--profile-gradient-secondary-color:var(--background-floating)!important;",
    "--profile-gradient-overlay-color:transparent!important;",
    "--profile-gradient-button-color:var(--background-secondary)!important;",
    "--profile-theme-primary-color:var(--background-floating)!important;",
    "--profile-theme-secondary-color:var(--background-floating)!important;",
    "--profile-body-background-color:var(--background-floating)!important;",
    "background-image:none!important;background-color:var(--background-floating)!important}",

    ".riftcord-no-profile-theme [class*=\"themeColors\"],",
    ".riftcord-no-profile-theme [class*=\"profileTheme\"],",
    ".riftcord-no-profile-theme [style*=\"gradient\"]{",
    "background-image:none!important;background-color:var(--background-floating)!important}",

    ".riftcord-no-profile-theme [class*=\"profileBanner\"]{background-image:none!important}"
].join("");

/** The user id in a profile, read from the avatar URL Discord draws. */
function userIdOf(element) {
    const image = element.querySelector('img[src*="/avatars/"], img[src*="/banners/"]');
    if (!image) return null;
    const match = /\/(?:avatars|banners)\/(\d+)\//.exec(image.src || "");
    return match ? match[1] : null;
}

module.exports = {
    name: "noProfileThemes",
    displayName: "NoProfileThemes",
    description: "Removes the Nitro profile theme of other people, and keeps your own.",
    authors: ["TheKodeToad", "RiftCord"],

    start(ctx) {
        let users = null;
        let queued = false;

        const myId = () => {
            try {
                return (users && users.getCurrentUser() && users.getCurrentUser().id) || null;
            } catch {
                return null;
            }
        };

        const sweep = () => {
            queued = false;
            const me = myId();
            let marked = 0;

            let elements = [];
            try {
                elements = document.querySelectorAll(PROFILE);
            } catch {
                return;
            }

            for (const element of elements) {
                const id = userIdOf(element);
                if (!id) continue;
                const isOther = !me || id !== me;
                if (isOther && !element.classList.contains("riftcord-no-profile-theme")) {
                    element.classList.add("riftcord-no-profile-theme");
                    marked++;
                } else if (!isOther) {
                    element.classList.remove("riftcord-no-profile-theme");
                }
            }

            if (marked > 0) ctx.log("noProfileThemes: removed", marked, "profile theme(s)");
        };

        const schedule = () => {
            if (queued) return;
            queued = true;
            setTimeout(sweep, 150);
        };

        ctx.css("noProfileThemes", CSS);

        const observer = new MutationObserver(schedule);
        observer.observe(document.body || document.documentElement, {
            childList: true,
            subtree: true
        });

        // The user store tells us which profile is ours.
        ctx.waitFor(
            () => ctx.webpack.findByProps("getCurrentUser", "getUser"),
            store => {
                users = store;
                schedule();
            },
            { interval: 500, timeout: 30_000 }
        );

        return () => {
            observer.disconnect();
            ctx.removeCss("noProfileThemes");
            for (const element of document.querySelectorAll(".riftcord-no-profile-theme")) {
                element.classList.remove("riftcord-no-profile-theme");
            }
        };
    }
};
