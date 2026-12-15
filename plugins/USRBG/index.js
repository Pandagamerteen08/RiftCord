"use strict";
/*
 * Port of Vencord's USRBG (GPL-3.0-or-later).
 * Original authors: AutumnVN, katlyn, pylix, TheKodeToad and Vencord contributors.
 *
 * Vencord swaps Discord's banner URL inside its own components. RiftCord cannot
 * do that, so it paints the USRBG banner on the profile popout and on voice
 * tiles after Discord draws them. The list is read from the public USRBG
 * service, cached once, and never written to anything else. A banner you set
 * through Nitro still wins unless you turn that off (option `nitroFirst`).
 *
 * Extra options (not in Vencord): `showOnProfiles` (default true) turns the
 * profile banner on or off on its own, and `bannerPosition` (default "center",
 * or "top" / "bottom") sets where the banner sits. Extra behaviour: double-click
 * a USRBG banner to copy its image link, and `RiftCord.usrbg.bannerUrl(id)` /
 * `.count()` / `.copy(id)` in DevTools. All of it is removed on stop.
 */

const API_URL = "https://usrbg.is-hardly.online/users";
const MARK = "data-riftcord-usrbg";

module.exports = {
    name: "usrbg",
    displayName: "USRBG",
    description: "Shows a USRBG banner from the public USRBG list, on profiles and voice tiles.",
    authors: ["AutumnVN", "katlyn", "pylix", "TheKodeToad", "Vendicated and Vencord contributors", "RiftCord"],

    start(ctx) {
        // Same option keys as Vencord.
        const nitroFirst = !!ctx.option("nitroFirst", true);
        const voiceBackground = !!ctx.option("voiceBackground", true);

        // Extra options. Their defaults keep the old behaviour exactly.
        const showOnProfiles = !!ctx.option("showOnProfiles", true);
        const positionOption = String(ctx.option("bannerPosition", "center"));
        const bannerPosition = ["top", "center", "bottom"].includes(positionOption) ? positionOption : "center";

        const cacheFile = ctx.path.join(ctx.dataDir, "usrbg", "users.json");
        const painted = new Map(); // element -> the style it had before us
        let data = null;
        let stopped = false;

        function readCache() {
            try {
                const parsed = JSON.parse(ctx.fs.readFileSync(cacheFile, "utf8"));
                if (parsed && parsed.users) data = parsed;
            } catch {
                // No cache yet. The fetch below fills it.
            }
        }

        function writeCache(json) {
            try {
                ctx.fs.mkdirSync(ctx.path.dirname(cacheFile), { recursive: true });
                ctx.fs.writeFileSync(cacheFile, JSON.stringify(json));
            } catch (error) {
                ctx.log("usrbg: cannot write the cache:", String(error));
            }
        }

        function imageFor(userId) {
            if (!data || !data.users || !data.users[userId]) return null;
            return data.endpoint + "/" + data.bucket + "/" + data.prefix + userId + "?" + data.users[userId];
        }

        function userIdNear(element) {
            const attr = element.getAttribute && element.getAttribute("data-user-id");
            if (attr && /^\d+$/.test(attr)) return attr;

            const image = element.querySelector('img[src*="/avatars/"], img[src*="/users/"]');
            if (!image || !image.src) return null;
            const match = /\/avatars\/(\d+)\/|\/users\/(\d+)\//.exec(image.src);
            return match ? match[1] || match[2] : null;
        }

        function paint(element, url) {
            if (!element || !url) return;
            if (element.getAttribute(MARK) === "1") return;

            const before = element.style.backgroundImage || "";
            // A banner Discord already drew wins when the option says so.
            if (nitroFirst && before && before !== "none") return;

            painted.set(element, before);
            element.setAttribute(MARK, "1");
            element.style.backgroundImage = "url(" + url + ")";
            element.style.backgroundSize = "cover";
            element.style.backgroundPosition = bannerPosition;
            element.style.backgroundRepeat = "no-repeat";
        }

        function scan() {
            if (stopped || !data) return;
            try {
                // Profile popouts: the banner area of the card.
                if (showOnProfiles) {
                    for (const popout of document.querySelectorAll('[class*="userPopout"], [class*="profilePanel"]')) {
                        const userId = userIdNear(popout);
                        const url = userId && imageFor(userId);
                        if (!url) continue;
                        const banner = popout.querySelector('[class*="banner"]');
                        paint(banner, url);
                    }
                }

                // Voice call tiles, when the option allows it.
                if (voiceBackground) {
                    for (const tile of document.querySelectorAll('[data-selenium-video-tile]')) {
                        const userId = userIdNear(tile);
                        const url = userId && imageFor(userId);
                        paint(tile, url);
                    }
                }
            } catch (error) {
                ctx.log("usrbg: scan failed:", String(error));
            }
        }

        readCache();
        scan();

        // The list is public and read only. Keep the last copy for offline use.
        fetch(API_URL)
            .then(response => (response.ok ? response.json() : null))
            .then(json => {
                if (!json || !json.users) return;
                data = json;
                writeCache(json);
                scan();
            })
            .catch(error => {
                ctx.log("usrbg: cannot read the banner list, using the cache:", String(error));
            });

        const observer = new MutationObserver(() => scan());
        observer.observe(document.body || document.documentElement, {
            childList: true,
            subtree: true
        });

        // Extra, not in Vencord: double-click a painted banner to copy its URL.
        function copyText(text) {
            try {
                if (typeof navigator !== "undefined" && navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(text).catch(() => ctx.log("usrbg: copied url:", text));
                } else {
                    ctx.log("usrbg: copied url:", text);
                }
            } catch (error) {
                ctx.log("usrbg: copy failed:", String(error));
            }
        }

        function onDoubleClick(event) {
            const target = event.target;
            if (!target || typeof target.closest !== "function") return;
            const marked = target.closest("[" + MARK + "]");
            if (!marked) return;
            const match = /url\(["']?(.*?)["']?\)/.exec(marked.style.backgroundImage || "");
            if (match) copyText(match[1]);
        }
        document.addEventListener("dblclick", onDoubleClick, true);

        const root = typeof window !== "undefined" ? window : globalThis;
        const hadRoot = Object.prototype.hasOwnProperty.call(root, "RiftCord");
        root.RiftCord = root.RiftCord || {};
        const helper = {
            bannerUrl: userId => imageFor(String(userId || "")),
            count: () => painted.size,
            copy: userId => {
                const url = imageFor(String(userId || ""));
                if (url) copyText(url);
                return url;
            }
        };
        root.RiftCord.usrbg = helper;

        ctx.log("usrbg ready");

        return () => {
            stopped = true;
            observer.disconnect();
            document.removeEventListener("dblclick", onDoubleClick, true);
            for (const [element, before] of painted) {
                element.style.backgroundImage = before;
                element.removeAttribute(MARK);
            }
            painted.clear();
            if (root.RiftCord) {
                if (root.RiftCord.usrbg === helper) delete root.RiftCord.usrbg;
                if (!hadRoot && Object.keys(root.RiftCord).length === 0) delete root.RiftCord;
            }
        };
    }
};
