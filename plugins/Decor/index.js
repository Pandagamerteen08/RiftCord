"use strict";
/*
 * RiftCord port of Vencord's Decor plugin (GPL-3.0-or-later).
 *
 * Decor is a community service at decor.fieryflames.dev that stores avatar
 * decorations. Vencord swaps Discord's own decoration picture for a Decor one.
 * RiftCord cannot replace that React component, so it draws the Decor picture
 * over the avatar in the page, and never touches what Discord sends.
 *
 * Only the public read endpoint is used: it answers "which decoration has this
 * user id". Setting your own decoration needs a Decor account token and the
 * Decor profile page, so that part is not in this port.
 */

const API = "https://decor.fieryflames.dev/api/users";
const CDN = "https://ugc.decor.fieryflames.dev";
const COOLDOWN = 4 * 60 * 60 * 1000;

// Avatar URLs carry the user id: /avatars/<id>/<hash>.png, /users/<id>/..., etc.
const ID_PATTERNS = [
    /\/avatars\/(\d{5,25})\//,
    /\/users\/(\d{5,25})\//,
    /\/guilds\/\d+\/users\/(\d{5,25})\/avatars\//
];

function userIdFrom(url) {
    if (!url) return null;
    for (const pattern of ID_PATTERNS) {
        const match = pattern.exec(url);
        if (match) return match[1];
    }
    return null;
}

/** "a_hash" is animated; plain "hash" is not. Both become one PNG. */
function decorationUrl(asset) {
    if (!asset || typeof asset !== "string") return null;
    const parts = asset.split("_");
    if (parts[0] === "a") parts.shift();
    if (parts.length === 0 || !parts[0]) return null;
    return CDN + "/" + parts.join("_") + ".png";
}

module.exports = {
    name: "decor",
    displayName: "Decor",
    description: "Draws Decor avatar decorations over avatars, from the public Decor service.",
    authors: ["FieryFlames"],

    start(ctx) {
        // userId -> { asset, at }
        const cache = new Map();
        // userIds waiting for one request
        let queue = new Set();
        let requestTimer = null;
        // elements we changed, so a stop puts them back
        const touched = new Set();
        const drawn = new Set();

        ctx.css(
            "decor",
            [
                ".riftcord-decor{position:absolute;left:-14%;top:-14%;width:128%;",
                "height:128%;pointer-events:none;z-index:1;object-fit:contain}"
            ].join("")
        );

        function decorationFor(userId) {
            const entry = cache.get(userId);
            if (!entry) return null;
            if (Date.now() - entry.at > COOLDOWN) return null;
            return entry.asset;
        }

        async function flush() {
            requestTimer = null;
            const ids = [...queue].slice(0, 100);
            queue = new Set([...queue].slice(100));
            if (ids.length === 0) return;
            try {
                const response = await fetch(API + "?ids=" + encodeURIComponent(JSON.stringify(ids)));
                if (!response.ok) {
                    ctx.log("decor: the service answered", response.status);
                    return;
                }
                const body = await response.json();
                for (const id of ids) {
                    cache.set(id, { asset: body[id] || null, at: Date.now() });
                }
                scheduleScan();
            } catch (error) {
                ctx.log("decor: cannot reach the service:", String(error));
            }
        }

        function askFor(userId) {
            if (cache.has(userId) && Date.now() - cache.get(userId).at <= COOLDOWN) return;
            if (queue.has(userId)) return;
            queue.add(userId);
            if (!requestTimer) requestTimer = setTimeout(flush, 500);
        }

        function avatarImage(node) {
            if (!node) return null;
            if (node.tagName === "IMG") return node;
            if (node.nodeType === 1 && node.querySelector) return node.querySelector("img");
            return null;
        }

        function draw(image, asset) {
            const url = decorationUrl(asset);
            const parent = image.parentElement;
            if (!url || !parent) return;
            if (drawn.has(image)) return;

            if (getComputedStyle(parent).position === "static") {
                parent.dataset.riftcordDecorPosition = parent.style.position || "";
                parent.style.position = "relative";
                touched.add(parent);
            }

            const decoration = document.createElement("img");
            decoration.className = "riftcord-decor";
            decoration.src = url;
            decoration.alt = "";
            parent.appendChild(decoration);
            drawn.add(image);
            image.dataset.riftcordDecor = asset;
        }

        function inspect(node) {
            const image = avatarImage(node);
            if (!image || drawn.has(image)) return;
            const userId = userIdFrom(image.src || image.getAttribute("src") || "");
            if (!userId) return;

            const asset = decorationFor(userId);
            if (asset) {
                draw(image, asset);
                return;
            }
            askFor(userId);
        }

        function scan(root) {
            if (!root || root.nodeType !== 1) return;
            if (root.matches && root.matches("img")) inspect(root);
            if (!root.querySelectorAll) return;
            for (const image of root.querySelectorAll("img")) inspect(image);
        }

        let scanTimer = null;
        function scheduleScan() {
            if (scanTimer) return;
            scanTimer = setTimeout(() => {
                scanTimer = null;
                scan(document.documentElement);
            }, 300);
        }

        const observer = new MutationObserver(records => {
            for (const record of records) {
                for (const node of record.addedNodes) scan(node);
            }
        });
        observer.observe(document.documentElement, { childList: true, subtree: true });
        scheduleScan();

        return () => {
            observer.disconnect();
            if (scanTimer) clearTimeout(scanTimer);
            if (requestTimer) clearTimeout(requestTimer);
            for (const node of document.querySelectorAll(".riftcord-decor")) node.remove();
            for (const parent of touched) {
                parent.style.position = parent.dataset.riftcordDecorPosition || "";
                delete parent.dataset.riftcordDecorPosition;
            }
            for (const image of drawn) delete image.dataset.riftcordDecor;
            touched.clear();
            drawn.clear();
            queue.clear();
            ctx.removeCss("decor");
        };
    }
};
