"use strict";
/*
 * Port of Vencord's implicitRelationships (GPL-3.0-or-later).
 *
 * Vencord patches the friends list so a new "Implicit" section appears. Those
 * users are people Discord says you have an affinity for, but no relationship
 * with. RiftCord cannot add a section to Discord's own list, so it does two
 * things instead:
 *   1. It marks those users as relationship type 5 in Discord's store, which is
 *      the type Vencord uses for them.
 *   2. It draws a small "Implicit relationships" box at the top of the friends
 *      page, with a click to open the DM.
 *
 * RiftCord extras: `maxShown` caps the list, `showAvatars` puts an avatar next
 * to each name, `refreshSeconds` sets the refresh time, and the box has a
 * filter field to find a name in the list.
 *
 * Nothing is sent to Discord. The list comes from the affinity store that
 * Discord already has on this computer.
 */

const PANEL_ID = "riftcord-implicit";

module.exports = {
    name: "implicitRelationships",
    displayName: "ImplicitRelationships",
    description: "Shows people you share servers with but are not friends with, in the friends page.",
    authors: ["Dolfies", "RiftCord"],

    start(ctx) {
        const sortByAffinity = !!ctx.option("sortByAffinity", true);
        const maxShown = Math.max(1, Number(ctx.option("maxShown", 25)) || 25);
        const showAvatars = !!ctx.option("showAvatars", false);
        const refreshSeconds = Math.max(5, Number(ctx.option("refreshSeconds", 60)) || 60);

        let filter = "";
        let lastList = [];
        let relationships = null;
        let affinities = null;
        let users = null;
        let privateChannel = null;
        let timer = null;
        const marked = new Set();

        ctx.waitFor(
            () => ctx.webpack.findByProps("getMutableRelationships", "getRelationshipType") || null,
            store => {
                relationships = store;
                refresh();
            },
            { timeout: 120_000 }
        );

        ctx.waitFor(
            () => ctx.webpack.findByProps("getUserAffinities") || null,
            store => {
                affinities = store;
                refresh();
            },
            { timeout: 120_000 }
        );

        ctx.waitFor(
            () => ctx.webpack.findByProps("getUser", "getCurrentUser") || null,
            store => {
                users = store;
                render();
            },
            { timeout: 120_000 }
        );

        ctx.waitFor(
            () => ctx.webpack.findByProps("openPrivateChannel") || null,
            module => {
                privateChannel = module;
            },
            { timeout: 120_000 }
        );

        function userName(userId) {
            try {
                const user = users && users.getUser(userId);
                if (user) return user.globalName || user.username || userId;
            } catch {
                // Fall back to the id.
            }
            return userId;
        }

        function collect() {
            if (!relationships || !affinities) return [];
            let list = [];
            try {
                list = affinities.getUserAffinities() || [];
            } catch (error) {
                ctx.log("implicitRelationships: cannot read affinities:", String(error));
                return [];
            }

            const map = relationships.getMutableRelationships();
            const out = [];
            for (const entry of list) {
                const userId = entry.otherUserId;
                if (!userId) continue;
                if (relationships.getRelationshipType(userId)) continue;

                map.set(userId, 5);
                marked.add(userId);
                out.push(entry);
            }
            if (out.length) {
                try {
                    relationships.emitChange();
                } catch {
                    // A read-only store is fine; the panel still works.
                }
            }

            if (sortByAffinity) {
                out.sort((a, b) => (b.communicationRank || 0) - (a.communicationRank || 0));
            }
            return out;
        }

        function openDm(userId) {
            if (privateChannel && typeof privateChannel.openPrivateChannel === "function") {
                try {
                    privateChannel.openPrivateChannel({ recipientIds: [userId] });
                    return;
                } catch (error) {
                    ctx.log("implicitRelationships: openPrivateChannel failed:", String(error));
                }
            }
            ctx.log("implicitRelationships: cannot open a DM for", userId);
        }

        function avatarFor(userId) {
            try {
                const user = users && users.getUser(userId);
                if (!user) return null;
                if (user.avatar) {
                    return "https://cdn.discordapp.com/avatars/" + userId + "/" + user.avatar + ".png?size=32";
                }
                try {
                    const index = Number((BigInt(userId) >> 22n) % 6n);
                    return "https://cdn.discordapp.com/embed/avatars/" + index + ".png";
                } catch {
                    return null;
                }
            } catch {
                return null;
            }
        }

        function drawRows() {
            const panel = document.getElementById(PANEL_ID);
            if (!panel) return;
            const box = panel.querySelector(".riftcord-implicit-list");
            if (!box) return;
            box.textContent = "";

            const list = lastList;
            const shown = filter
                ? list.filter(entry => userName(entry.otherUserId).toLowerCase().includes(filter))
                : list;

            const title = panel.querySelector(".riftcord-implicit-title");
            if (title) {
                title.textContent = filter
                    ? "Implicit relationships (" + shown.length + " of " + list.length + ")"
                    : "Implicit relationships (" + list.length + ")";
            }

            for (const entry of shown.slice(0, maxShown)) {
                const row = document.createElement("div");
                row.className = "riftcord-implicit-row";
                if (showAvatars) {
                    const url = avatarFor(entry.otherUserId);
                    if (url) {
                        const picture = document.createElement("img");
                        picture.className = "riftcord-implicit-avatar";
                        picture.src = url;
                        picture.alt = "";
                        picture.width = 20;
                        picture.height = 20;
                        row.appendChild(picture);
                    }
                }
                const name = document.createElement("span");
                name.textContent = userName(entry.otherUserId);
                row.appendChild(name);
                row.title = "Open DM with " + userName(entry.otherUserId);
                row.addEventListener("click", () => openDm(entry.otherUserId));
                box.appendChild(row);
            }

            if (shown.length > maxShown) {
                const more = document.createElement("div");
                more.className = "riftcord-implicit-row";
                more.textContent = "+" + (shown.length - maxShown) + " more";
                box.appendChild(more);
            }
        }

        function ensurePanel(column) {
            let panel = document.getElementById(PANEL_ID);
            if (panel) return panel;

            panel = document.createElement("div");
            panel.id = PANEL_ID;

            const title = document.createElement("div");
            title.className = "riftcord-implicit-title";
            panel.appendChild(title);

            const input = document.createElement("input");
            input.type = "text";
            input.className = "riftcord-implicit-filter";
            input.placeholder = "Filter by name";
            input.setAttribute("aria-label", "Filter implicit relationships");
            input.addEventListener("input", () => {
                filter = input.value.trim().toLowerCase();
                drawRows();
            });
            panel.appendChild(input);

            const box = document.createElement("div");
            box.className = "riftcord-implicit-list";
            panel.appendChild(box);

            column.prepend(panel);
            return panel;
        }

        function render() {
            const column =
                document.querySelector('[class*="peopleColumn"]') ||
                document.querySelector('[class*="friendsTable"]');
            if (!column) return;

            const list = collect();
            lastList = list;
            const panel = document.getElementById(PANEL_ID);
            if (!list.length) {
                if (panel) panel.remove();
                return;
            }

            ensurePanel(column);
            drawRows();
        }

        function refresh() {
            render();
        }

        ctx.css(
            "implicitRelationships",
            [
                "#" + PANEL_ID + "{margin:12px 0;padding:8px;border:1px solid var(--background-modifier-accent);",
                "border-radius:8px;font-size:13px}",
                ".riftcord-implicit-title{font-weight:600;margin-bottom:6px;color:var(--header-primary)}",
                ".riftcord-implicit-row{display:flex;align-items:center;gap:6px;padding:3px 6px;border-radius:4px;",
                "cursor:pointer;color:var(--text-normal);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
                ".riftcord-implicit-row:hover{background:var(--background-modifier-hover)}",
                ".riftcord-implicit-avatar{width:20px;height:20px;border-radius:50%;flex:0 0 auto}",
                "#" + PANEL_ID + " .riftcord-implicit-filter{width:100%;margin:4px 0 6px;padding:4px 6px;",
                "border-radius:4px;border:1px solid var(--background-modifier-accent);",
                "background:var(--background-secondary);color:var(--text-normal);font-size:12px}"
            ].join("")
        );

        timer = setInterval(refresh, refreshSeconds * 1000);

        // The friends page is built after the plugin starts, so look again when
        // the page changes.
        let settle = null;
        const observer = new MutationObserver(() => {
            if (settle) return;
            settle = setTimeout(() => {
                settle = null;
                render();
            }, 500);
        });
        observer.observe(document.body || document.documentElement, {
            childList: true,
            subtree: true
        });

        return () => {
            observer.disconnect();
            if (settle) clearTimeout(settle);
            if (timer) clearInterval(timer);
            const panel = document.getElementById(PANEL_ID);
            if (panel) panel.remove();

            // Put the store back the way it was.
            if (relationships && marked.size) {
                try {
                    const map = relationships.getMutableRelationships();
                    for (const userId of marked) {
                        if (map.get(userId) === 5) map.delete(userId);
                    }
                    relationships.emitChange();
                } catch {
                    // Nothing to restore.
                }
            }
            marked.clear();
            ctx.removeCss("implicitRelationships");
        };
    }
};
