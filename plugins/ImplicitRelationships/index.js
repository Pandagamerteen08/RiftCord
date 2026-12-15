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

        function render() {
            const column =
                document.querySelector('[class*="peopleColumn"]') ||
                document.querySelector('[class*="friendsTable"]');
            if (!column) return;

            const list = collect();
            let panel = document.getElementById(PANEL_ID);
            if (!list.length) {
                if (panel) panel.remove();
                return;
            }

            if (!panel) {
                panel = document.createElement("div");
                panel.id = PANEL_ID;
                column.prepend(panel);
            }

            panel.textContent = "";
            const title = document.createElement("div");
            title.className = "riftcord-implicit-title";
            title.textContent = "Implicit relationships (" + list.length + ")";
            panel.appendChild(title);

            for (const entry of list.slice(0, 25)) {
                const row = document.createElement("div");
                row.className = "riftcord-implicit-row";
                row.textContent = userName(entry.otherUserId);
                row.title = "Open DM with " + userName(entry.otherUserId);
                row.addEventListener("click", () => openDm(entry.otherUserId));
                panel.appendChild(row);
            }

            if (list.length > 25) {
                const more = document.createElement("div");
                more.className = "riftcord-implicit-row";
                more.textContent = "+" + (list.length - 25) + " more";
                panel.appendChild(more);
            }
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
                ".riftcord-implicit-row{padding:3px 6px;border-radius:4px;cursor:pointer;",
                "color:var(--text-normal);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
                ".riftcord-implicit-row:hover{background:var(--background-modifier-hover)}"
            ].join("")
        );

        timer = setInterval(refresh, 60_000);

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
