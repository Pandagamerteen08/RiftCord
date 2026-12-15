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
            element.style.backgroundPosition = "center";
            element.style.backgroundRepeat = "no-repeat";
        }

        function scan() {
            if (stopped || !data) return;
            try {
                // Profile popouts: the banner area of the card.
                for (const popout of document.querySelectorAll('[class*="userPopout"], [class*="profilePanel"]')) {
                    const userId = userIdNear(popout);
                    const url = userId && imageFor(userId);
                    if (!url) continue;
                    const banner = popout.querySelector('[class*="banner"]');
                    paint(banner, url);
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

        ctx.log("usrbg ready");

        return () => {
            stopped = true;
            observer.disconnect();
            for (const [element, before] of painted) {
                element.style.backgroundImage = before;
                element.removeAttribute(MARK);
            }
            painted.clear();
        };
    }
};
