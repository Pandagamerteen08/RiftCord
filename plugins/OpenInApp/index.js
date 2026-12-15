"use strict";
/*
 * RiftCord port of Vencord's OpenInApp plugin.
 * Original: Vencord (Devs.Ven, Devs.surgedevs), GPL-3.0-or-later.
 * This file is GPL-3.0-or-later.
 *
 * Vencord rewrites Discord's link handler. RiftCord listens on the document
 * instead: a click on a link that one of the rules knows is turned into the
 * app's own address and opened with the operating system.
 *
 * RiftCord extras: `customRules` lets you add your own apps, one per line as
 * `host=scheme://` (for example `figma.com=figma://`; the host is replaced by
 * the scheme and the path is kept); `middleClickOpens` (off) also handles the
 * middle mouse button; `logOpen` (on) keeps the one-line log when a link opens.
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
        const logOpen = () => !!ctx.option("logOpen", true);

        /** Your own rules: lines of `host=scheme://`, comments with #. */
        const customRules = () => {
            const text = String(ctx.option("customRules", "") || "");
            const rules = [];
            for (const raw of text.split(/[\n;]+/)) {
                const line = raw.trim();
                if (!line || line.startsWith("#")) continue;
                const at = line.indexOf("=");
                if (at < 1) continue;
                const host = line.slice(0, at).trim().toLowerCase().replace(/^https?:\/\//, "");
                const scheme = line.slice(at + 1).trim();
                if (!host || !scheme) continue;
                rules.push({ host, scheme });
            }
            return rules;
        };

        /** The app address for a link by your own rules, or null. */
        function customTarget(href) {
            let url;
            try {
                url = new URL(href);
            } catch {
                return null;
            }
            const host = url.hostname.toLowerCase();
            for (const rule of customRules()) {
                if (host !== rule.host && !host.endsWith("." + rule.host)) continue;
                return rule.scheme.replace(/\/*$/, "") + "/" + url.pathname.replace(/^\/+/, "") + url.search;
            }
            return null;
        }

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
                const own = customTarget(href);
                if (own) {
                    event.preventDefault();
                    event.stopPropagation();
                    if (openExternal(own)) {
                        if (logOpen()) ctx.log("openInApp: opened", own);
                    } else {
                        ctx.log("openInApp: could not open", own);
                    }
                    return;
                }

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
                        if (logOpen()) ctx.log("openInApp: opened", appUrl);
                    } else {
                        ctx.log("openInApp: could not open", appUrl);
                        window.open(url, "_blank", "noopener");
                    }
                    return;
                }
            };

            act().catch(error => ctx.log("openInApp: handler failed:", String(error)));
        };

        // The middle button uses the same handler when the option is on.
        const onAuxClick = event => {
            if (event.button !== 1) return;
            if (!ctx.option("middleClickOpens", false)) return;
            onClick(event);
        };

        document.addEventListener("click", onClick, true);
        document.addEventListener("auxclick", onAuxClick, true);

        const keys = Object.keys(RULES).filter(key => enabled(key));
        const own = customRules().length;
        ctx.log("openInApp ready for:", keys.join(", ") || "none", own ? "plus " + own + " custom" : "");

        return () => {
            document.removeEventListener("click", onClick, true);
            document.removeEventListener("auxclick", onAuxClick, true);
        };
    }
};
