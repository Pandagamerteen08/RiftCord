"use strict";
// Port of Vencord's showConnections (GPL-3.0-or-later).
//
// Vencord adds a React row to the user profile popout. RiftCord reads the same
// data from Discord's profile store and adds a small row of platform icons to
// the open popout from the DOM. The icons are Discord's own, taken from the
// platform module Vencord uses.
//
// RiftCord extras: `showLabels` shows each account name beside its icon,
// `maxIcons` caps how many show, and the new behaviour is `copyAllModifier`
// (default Shift): click an icon while holding it to copy every connection
// name and link as a plain text list.

const STYLE_ID = "showConnections";
const INJECTED = "riftcord-sc-connections";
const AVATAR = 'img[src*="/avatars/"]';

module.exports = {
    name: "showConnections",
    displayName: "ShowConnections",
    description: "Shows connected accounts in user profile popouts.",
    authors: ["TheKodeToad"],

    start(ctx) {
        const iconSize = Math.max(1, Number(ctx.option("iconSize", 32)) || 32);
        const spacing = Number(ctx.option("iconSpacing", 1));
        const gap = (Number.isFinite(spacing) ? spacing : 1) * 2 + 4;
        const showLabels = !!ctx.option("showLabels", false);
        const maxIcons = Math.max(0, Number(ctx.option("maxIcons", 0)) || 0);
        const copyAllModifier = String(ctx.option("copyAllModifier", "shift") || "shift").toLowerCase();

        function copyModifierHeld(event) {
            if (copyAllModifier === "ctrl") return !!event.ctrlKey;
            if (copyAllModifier === "alt") return !!event.altKey;
            if (copyAllModifier === "meta") return !!event.metaKey;
            return !!event.shiftKey;
        }

        ctx.css(
            STYLE_ID,
            [
                `.${INJECTED}{display:flex;flex-wrap:wrap;align-items:center;`,
                `gap:${gap}px;margin:8px 0 2px 0}`,
                `.${INJECTED} a,.${INJECTED} button{all:unset;display:inline-flex;align-items:center;`,
                "cursor:pointer;border-radius:4px}",
                `.${INJECTED} a:hover,.${INJECTED} button:hover{outline:2px solid rgba(255,255,255,.25)}`,
                `.${INJECTED} img{display:block;width:${iconSize}px;height:${iconSize}px}`,
                `.${INJECTED} .riftcord-sc-label{font-size:11px;line-height:14px;color:var(--text-muted);`,
                "margin-left:4px;max-width:120px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}"
            ].join("")
        );

        let platforms = null;
        let legacyType = null;
        let profileStore = null;

        const stopWaiter = ctx.waitFor(
            () => {
                const found = ctx.webpack.findByProps("isSupported", "getByUrl");
                const store = ctx.webpack.findByProps("getUserProfile", "getUserProfiles");
                if (!found || !store) return null;
                return { found, store };
            },
            result => {
                platforms = result.found;
                profileStore = result.store;
                legacyType = ctx.webpack.findByCode(".TWITTER_LEGACY:") || null;
                ctx.log("showConnections ready, icon size", iconSize);
            },
            { interval: 250 }
        );

        function userIdOf(dialog) {
            const image = dialog.querySelector(AVATAR);
            const src = (image && image.getAttribute("src")) || "";
            const match = /\/avatars\/(\d+)\//.exec(src);
            return match ? match[1] : null;
        }

        /** The scrollable column of a popout, where a new row belongs. */
        function bodyOf(dialog) {
            for (const node of dialog.querySelectorAll("div")) {
                const cls = (node.getAttribute("class") || "").toLowerCase();
                if (cls.includes("scroller") || cls.includes("body")) return node;
            }
            return dialog.firstElementChild || dialog;
        }

        function platformFor(connection) {
            if (!platforms) return null;
            let type = connection.type;
            try {
                if (legacyType) type = legacyType(connection.type) || type;
            } catch {
                // A connection type Discord no longer knows is skipped below.
            }
            try {
                return platforms.get(type) || null;
            } catch {
                return null;
            }
        }

        function addTo(dialog) {
            if (dialog.querySelector("." + INJECTED)) return;
            if (!profileStore) return;

            const userId = userIdOf(dialog);
            if (!userId) return;

            let profile = null;
            try {
                profile = profileStore.getUserProfile(userId);
            } catch {
                profile = null;
            }
            const connections = (profile && profile.connectedAccounts) || [];
            if (!connections.length) return;

            const row = document.createElement("div");
            row.className = INJECTED;
            const listed = [];
            let drawn = 0;

            for (const connection of connections) {
                if (maxIcons > 0 && drawn >= maxIcons) break;
                const platform = platformFor(connection);
                if (!platform || !platform.icon) continue;

                const light =
                    document.documentElement.classList.contains("theme-light") ||
                    (document.body && document.body.className.includes("theme-light"));
                const src = light ? platform.icon.lightSVG : platform.icon.darkSVG;
                if (!src) continue;

                const image = document.createElement("img");
                image.src = src;
                image.alt = connection.name || connection.type;
                image.title = connection.name || connection.type;

                let url = "";
                try {
                    url = platform.getPlatformUserUrl ? platform.getPlatformUserUrl(connection) : "";
                } catch {
                    url = "";
                }

                let holder;
                if (url) {
                    holder = document.createElement("a");
                    holder.href = url;
                    holder.target = "_blank";
                    holder.rel = "noreferrer";
                } else {
                    // No profile URL: a click copies the account name.
                    holder = document.createElement("button");
                    holder.type = "button";
                    holder.title = (connection.name || connection.type) + " (click to copy)";
                    holder.addEventListener("click", () => {
                        try {
                            navigator.clipboard.writeText(connection.name || connection.type);
                        } catch {
                            ctx.log("showConnections: cannot copy the name");
                        }
                    });
                }
                if (connection.name || connection.type) {
                    listed.push(
                        (connection.name || connection.type) + (url ? " — " + url : "")
                    );
                }

                holder.appendChild(image);
                if (showLabels) {
                    const label = document.createElement("span");
                    label.className = "riftcord-sc-label";
                    label.textContent = connection.name || connection.type || "";
                    holder.appendChild(label);
                }
                row.appendChild(holder);
                drawn++;
            }

            if (!row.childElementCount) return;

            // New behaviour: hold the modifier and click an icon to copy the
            // whole list of connections as plain text.
            if (listed.length > 0) {
                row.addEventListener(
                    "click",
                    event => {
                        if (!copyModifierHeld(event)) return;
                        event.preventDefault();
                        event.stopPropagation();
                        try {
                            navigator.clipboard.writeText(listed.join("\n"));
                            ctx.log("showConnections: copied", listed.length, "connections");
                        } catch {
                            ctx.log("showConnections: cannot copy the list");
                        }
                    },
                    true
                );
            }

            const body = bodyOf(dialog);
            // Keep the row above the note field if there is one.
            const note = body.querySelector('textarea, [class*="note"]');
            if (note && note.parentElement) note.parentElement.insertBefore(row, note);
            else body.appendChild(row);
        }

        function scanAll() {
            for (const dialog of document.querySelectorAll('[role="dialog"]')) addTo(dialog);
        }

        const observer = new MutationObserver(records => {
            for (const record of records) {
                for (const node of record.addedNodes) {
                    if (node.nodeType !== 1) continue;
                    if (node.matches && node.matches('[role="dialog"]')) addTo(node);
                    else if (node.querySelectorAll) {
                        for (const dialog of node.querySelectorAll('[role="dialog"]')) addTo(dialog);
                    }
                }
            }
        });

        const stopObserver = ctx.waitFor(
            () => document.body || document.documentElement,
            target => observer.observe(target, { childList: true, subtree: true }),
            { interval: 100 }
        );

        scanAll();

        return () => {
            stopWaiter();
            stopObserver();
            observer.disconnect();
            for (const row of document.querySelectorAll("." + INJECTED)) row.remove();
            ctx.removeCss(STYLE_ID);
        };
    }
};
