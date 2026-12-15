"use strict";
/*
 * RiftCord port of Vencord's OpenInApp plugin.
 * Original: Vencord (Devs.Ven, Devs.surgedevs), GPL-3.0-or-later.
 * This file is GPL-3.0-or-later.
 *
 * Vencord rewrites Discord's link handler. RiftCord listens on the document
 * instead: a click on a link that one of the rules knows is turned into the
 * app's own address and opened with the operating system.
 */

// The same rules Vencord uses. Each one has its own switch.
const RULES = {
    spotify: {
        match: /^https:\/\/open\.spotify\.com\/(?:intl-[a-z]{2}\/)?(track|album|artist|playlist|user|episode|prerelease)\/(.+?)(?:\?.*)?$/,
        replace: (url, type, id) => "spotify://" + type + "/" + id,
        shortlink: /^https:\/\/spotify\.link\/.+$/
    },
    steam: {
        match: /^https:\/\/(steamcommunity\.com|(?:help|store)\.steampowered\.com)\/.+$/,
        replace: url => "steam://openurl/" + url,
        shortlink: /^https:\/\/s\.team\/.+$/
    },
    epic: {
        match: /^https:\/\/store\.epicgames\.com\/(.+)$/,
        replace: (url, id) => "com.epicgames.launcher://store/" + id
    },
    tidal: {
        match: /^https:\/\/(?:listen\.)?tidal\.com\/(?:browse\/)?(track|album|artist|playlist|user|video|mix)\/([a-f0-9-]+).*/,
        replace: (url, type, id) => "tidal://" + type + "/" + id
    },
    itunes: {
        match: /^https:\/\/(?:geo\.)?music\.apple\.com\/([a-z]{2}\/)?(album|artist|playlist|song|curator)\/([^/?#]+)\/?([^/?#]+)?(?:\?.*)?(?:#.*)?$/,
        replace: (url, lang, type, name, id) =>
            id ? "itunes://music.apple.com/us/" + type + "/" + name + "/" + id : "itunes://music.apple.com/us/" + type + "/" + name
    }
};

/** Open a link with the operating system. Returns true when it was sent. */
function openExternal(uri) {
    try {
        const electron = require("electron");
        if (electron && electron.shell && typeof electron.shell.openExternal === "function") {
            electron.shell.openExternal(uri);
            return true;
        }
    } catch {
        // Fall through to the browser window.
    }

    try {
        window.open(uri, "_blank", "noopener");
        return true;
    } catch {
        return false;
    }
}

module.exports = {
    name: "openInApp",
    displayName: "OpenInApp",
    description: "Opens Spotify, Steam, Epic, Tidal and Apple Music links in their own app.",
    authors: ["Vendicated and Vencord contributors", "RiftCord"],

    start(ctx) {
        const enabled = key => !!ctx.option(key, true);

        /** Ask a short link where it goes. Many services refuse, then we stop. */
        async function resolveShortlink(url) {
            try {
                const response = await fetch(url, { method: "HEAD", redirect: "follow" });
                if (response && response.url && response.url !== url) return response.url;
            } catch (error) {
                ctx.log("openInApp: shortlink did not resolve:", String(error));
            }
            return url;
        }

        const onClick = event => {
            if (event.defaultPrevented) return;
            if (event.button !== 0) return;

            const target = event.target;
            if (!target || typeof target.closest !== "function") return;

            const anchor = target.closest("a[href]");
            if (!anchor) return;

            const href = anchor.href;
            if (!href || !href.startsWith("https://")) return;

            const act = async () => {
                let url = href;

                for (const [key, rule] of Object.entries(RULES)) {
                    if (!enabled(key)) continue;

                    if (rule.shortlink && rule.shortlink.test(url)) {
                        url = await resolveShortlink(url);
                    }

                    if (!rule.match.test(url)) continue;

                    const appUrl = url.replace(rule.match, rule.replace);
                    event.preventDefault();
                    event.stopPropagation();

                    if (openExternal(appUrl)) {
                        ctx.log("openInApp: opened", appUrl);
                    } else {
                        ctx.log("openInApp: could not open", appUrl);
                        window.open(url, "_blank", "noopener");
                    }
                    return;
                }
            };

            act().catch(error => ctx.log("openInApp: handler failed:", String(error)));
        };

        document.addEventListener("click", onClick, true);

        const keys = Object.keys(RULES).filter(key => enabled(key));
        ctx.log("openInApp ready for:", keys.join(", ") || "none");

        return () => document.removeEventListener("click", onClick, true);
    }
};
