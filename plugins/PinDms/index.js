"use strict";
/*
 * RiftCord port of Vencord's PinDMs plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord rewrites Discord's private channel list with a source patch, so
 * pinned channels replace normal list rows and get their own sections. RiftCord
 * cannot rewrite that list. This port keeps the same stored data and the same
 * idea, and does the drawing itself:
 *
 *   * a "Pinned" block sits above the DM list, built from Discord's own stores
 *   * the original rows of pinned channels are hidden while they are drawn
 *   * a right-click on a DM row opens a small RiftCord menu: pin, unpin, move
 *   * the pinned list is stored under Vencord's own option key
 *     (userBasedCategoryList), so an imported Vencord settings file keeps its
 *     pins and categories
 *
 * What it does not do: it does not change Discord's own list order permanently
 * and it does not add the category modal. Both need the component patch.
 *
 * RiftCord extras (not in Vencord): middle-click a DM row to pin or unpin it
 * (`middleClickToggle`), a cap on the number of pins (`maxPins`), avatars that
 * can be hidden (`showAvatars`) and a count in the heading (`showCount`).
 */

const LAST_MESSAGE = 0;
const CUSTOM = 1;

const ROW = '[data-list-item-id^="private-channels-"]';
const LIST = '[class*="privateChannels"]';

const CSS = [
    ".riftcord-pins{margin:8px 8px 4px 8px;border-radius:6px;",
    "background:var(--background-secondary,#2b2d31);padding:4px}",
    ".riftcord-pins-head{display:flex;align-items:center;justify-content:space-between;",
    "padding:2px 6px;font:700 11px/1 system-ui,sans-serif;letter-spacing:.4px;",
    "text-transform:uppercase;color:var(--channels-default,#949ba4);cursor:pointer}",
    ".riftcord-pin{display:flex;align-items:center;gap:8px;padding:4px 6px;border-radius:4px;cursor:pointer}",
    ".riftcord-pin:hover{background:var(--background-modifier-hover,rgba(79,84,92,.32))}",
    ".riftcord-pin img{width:24px;height:24px;border-radius:50%;flex:0 0 auto}",
    ".riftcord-pin-name{font:500 14px/18px system-ui,sans-serif;color:var(--channels-default,#dbdee1);",
    "white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
    ".riftcord-pins-empty{font:400 12px/16px system-ui,sans-serif;color:#949ba4;padding:2px 6px 4px}",
    ".riftcord-pin-menu{position:fixed;z-index:2147483000;min-width:160px;padding:4px;border-radius:6px;",
    "background:var(--background-floating,#111214);border:1px solid var(--background-modifier-accent,#2b2d31);",
    "box-shadow:0 8px 16px rgba(0,0,0,.4);font:400 13px/16px system-ui,sans-serif;color:#dbdee1}",
    ".riftcord-pin-menu div{padding:6px 8px;border-radius:4px;cursor:pointer}",
    ".riftcord-pin-menu div:hover{background:#5865f2;color:#fff}"
].join("");

module.exports = {
    name: "pinDms",
    displayName: "PinDms",
    description: "Pins private channels above the DM list. Right-click a DM to pin, unpin or move it.",
    authors: ["Vendicated", "Aria", "RiftCord"],

    start(ctx) {
        // Declared before the waitFor callback below, which can run at once.
        let timer = null;
        let userId = null;
        let categories = [];
        let channels = null;
        let users = null;
        let navigation = null;
        let menu = null;
        let block = null;
        let collapsed = !!ctx.option("dmSectionCollapsed", false);
        const middleClickToggle = !!ctx.option("middleClickToggle", true);
        const maxPins = Math.max(0, Number(ctx.option("maxPins", 0)) || 0);
        const showAvatars = !!ctx.option("showAvatars", true);
        const showCount = !!ctx.option("showCount", true);

        const settingsFile = ctx.path.join(ctx.dataDir, "settings", "settings.json");

        // --- stored pins -----------------------------------------------------

        function loadPins() {
            const all = ctx.getOptions().userBasedCategoryList;
            const forUser = all && typeof all === "object" ? all[userId] : null;
            if (Array.isArray(forUser)) {
                return forUser
                    .filter(category => category && Array.isArray(category.channels))
                    .map(category => ({
                        id: String(category.id || "pinned"),
                        name: String(category.name || "Pinned"),
                        color: Number(category.color) || 0,
                        collapsed: !!category.collapsed,
                        channels: category.channels.map(String)
                    }));
            }
            return [];
        }

        function savePins() {
            try {
                let store = {};
                try {
                    store = JSON.parse(ctx.fs.readFileSync(settingsFile, "utf8")) || {};
                } catch {
                    store = { plugins: {} };
                }
                store.plugins = store.plugins && typeof store.plugins === "object" ? store.plugins : {};
                const entry = (store.plugins.pinDms = store.plugins.pinDms || { enabled: true });
                const all = (entry.userBasedCategoryList = entry.userBasedCategoryList || {});
                all[userId] = categories;
                ctx.fs.mkdirSync(ctx.path.dirname(settingsFile), { recursive: true });
                ctx.fs.writeFileSync(settingsFile, JSON.stringify(store, null, 2) + "\n");
                return true;
            } catch (error) {
                ctx.log("pinDms: cannot save the pinned list:", String(error));
                return false;
            }
        }

        function pinnedIds() {
            const out = [];
            for (const category of categories) {
                for (const id of category.channels) if (!out.includes(id)) out.push(id);
            }
            return out;
        }

        function isPinned(channelId) {
            return pinnedIds().includes(channelId);
        }

        /** Vencord keeps one category list per user; pins go into the first. */
        function categoryForPins() {
            if (categories.length === 0) {
                categories.push({ id: "pinned", name: "Pinned", color: 0, collapsed: false, channels: [] });
            }
            return categories[0];
        }

        function pin(channelId) {
            if (isPinned(channelId)) return;
            if (maxPins > 0 && pinnedIds().length >= maxPins) {
                ctx.log("pinDms: the pinned list is full (" + maxPins + "), unpin one first");
                return;
            }
            categoryForPins().channels.push(channelId);
            savePins();
            render();
        }

        function unpin(channelId) {
            for (const category of categories) {
                category.channels = category.channels.filter(id => id !== channelId);
            }
            savePins();
            render();
        }

        function move(channelId, direction) {
            const list = categoryForPins().channels;
            const from = list.indexOf(channelId);
            const to = from + direction;
            if (from < 0 || to < 0 || to >= list.length) return;
            [list[from], list[to]] = [list[to], list[from]];
            savePins();
            render();
        }

        // --- drawing ---------------------------------------------------------

        function order(ids) {
            if (Number(ctx.option("pinOrder", LAST_MESSAGE)) !== LAST_MESSAGE) return ids;
            const sorter = ctx.webpack.findByProps("getPrivateChannelIds");
            if (!sorter) return ids;
            try {
                const sorted = sorter.getPrivateChannelIds();
                return ids.slice().sort((a, b) => {
                    const ia = sorted.indexOf(a);
                    const ib = sorted.indexOf(b);
                    return (ia < 0 ? 1e9 : ia) - (ib < 0 ? 1e9 : ib);
                });
            } catch {
                return ids;
            }
        }

        function avatarFor(channel) {
            const recipientId = channel && channel.recipients && channel.recipients[0];
            if (!recipientId || !users) return null;
            try {
                const user = users.getUser(recipientId);
                if (user && user.avatar) {
                    return "https://cdn.discordapp.com/avatars/" + user.id + "/" + user.avatar + ".png?size=32";
                }
                const index = Number((BigInt(recipientId) >> 22n) % 6n);
                return "https://cdn.discordapp.com/embed/avatars/" + index + ".png";
            } catch {
                return null;
            }
        }

        function nameFor(channel) {
            if (!channel) return "unknown channel";
            if (channel.name) return channel.name;
            const out = [];
            for (const id of channel.recipients || []) {
                try {
                    const user = users && users.getUser(id);
                    if (user) out.push(user.globalName || user.username);
                } catch {
                    // A user that is not cached yet is skipped.
                }
            }
            return out.join(", ") || "direct message";
        }

        function openChannel(channelId) {
            if (navigation) {
                try {
                    navigation.selectChannel(channelId);
                    return true;
                } catch {
                    // Fall through to the DOM click.
                }
            }
            const row = document.querySelector('[data-list-item-id$="___' + channelId + '"]');
            if (row) {
                row.click();
                return true;
            }
            ctx.log("pinDms: cannot open channel", channelId);
            return false;
        }

        function hideOriginals() {
            const pinned = pinnedIds();
            for (const row of document.querySelectorAll(ROW)) {
                const id = (row.getAttribute("data-list-item-id") || "").split("___").pop();
                if (pinned.includes(id)) row.style.display = "none";
                else if (row.style.display === "none") row.style.display = "";
            }
        }

        function render() {
            const list = document.querySelector(LIST);
            if (!list || !list.parentElement) return;

            if (!block) {
                block = document.createElement("div");
                block.className = "riftcord-pins";
            }
            if (block.parentElement !== list.parentElement) {
                list.parentElement.insertBefore(block, list);
            }

            block.textContent = "";

            const head = document.createElement("div");
            head.className = "riftcord-pins-head";
            const title = document.createElement("span");
            title.textContent = showCount ? "Pinned (" + pinnedIds().length + ")" : "Pinned";
            head.appendChild(title);
            if (Boolean(ctx.option("canCollapseDmSection", false))) {
                const caret = document.createElement("span");
                caret.textContent = collapsed ? "+" : "-";
                head.appendChild(caret);
                head.addEventListener("click", () => {
                    collapsed = !collapsed;
                    render();
                });
            }
            block.appendChild(head);

            if (!collapsed) {
                const ids = order(pinnedIds());
                if (ids.length === 0) {
                    const empty = document.createElement("div");
                    empty.className = "riftcord-pins-empty";
                    empty.textContent = "Right-click a DM to pin it here.";
                    block.appendChild(empty);
                }
                for (const id of ids) {
                    const channel = channels ? channels.getChannel(id) : null;
                    const row = document.createElement("div");
                    row.className = "riftcord-pin";

                    const picture = showAvatars ? avatarFor(channel) : null;
                    if (picture) {
                        const img = document.createElement("img");
                        img.src = picture;
                        img.alt = "";
                        row.appendChild(img);
                    }

                    const label = document.createElement("span");
                    label.className = "riftcord-pin-name";
                    label.textContent = nameFor(channel);
                    row.appendChild(label);

                    row.addEventListener("click", () => openChannel(id));
                    row.addEventListener("auxclick", event => {
                        if (!middleClickToggle || event.button !== 1) return;
                        event.preventDefault();
                        unpin(id);
                    });
                    row.addEventListener("contextmenu", event => {
                        event.preventDefault();
                        showMenu(event.clientX, event.clientY, id);
                    });
                    block.appendChild(row);
                }
            }

            hideOriginals();
        }

        // --- menu ------------------------------------------------------------

        function closeMenu() {
            if (menu) menu.remove();
            menu = null;
        }

        function showMenu(x, y, channelId) {
            closeMenu();
            menu = document.createElement("div");
            menu.className = "riftcord-pin-menu";

            const item = (label, action) => {
                const row = document.createElement("div");
                row.textContent = label;
                row.addEventListener("click", () => {
                    closeMenu();
                    action();
                });
                menu.appendChild(row);
            };

            if (isPinned(channelId)) {
                item("Unpin", () => unpin(channelId));
                item("Move up", () => move(channelId, -1));
                item("Move down", () => move(channelId, 1));
            } else {
                item("Pin to top", () => pin(channelId));
            }

            menu.style.left = Math.min(x, window.innerWidth - 180) + "px";
            menu.style.top = Math.min(y, window.innerHeight - 120) + "px";
            document.body.appendChild(menu);
        }

        function onContextMenu(event) {
            const row = event.target && event.target.closest ? event.target.closest(ROW) : null;
            if (!row) return;
            const id = (row.getAttribute("data-list-item-id") || "").split("___").pop();
            if (!id) return;
            event.preventDefault();
            showMenu(event.clientX, event.clientY, id);
        }

        const onDocumentClick = event => {
            if (menu && !menu.contains(event.target)) closeMenu();
        };

        /** Middle-click a DM row in Discord's list to pin or unpin it. */
        function onAuxClick(event) {
            if (!middleClickToggle || event.button !== 1) return;
            const row = event.target && event.target.closest ? event.target.closest(ROW) : null;
            if (!row) return;
            const id = (row.getAttribute("data-list-item-id") || "").split("___").pop();
            if (!id) return;
            event.preventDefault();
            if (isPinned(id)) unpin(id);
            else pin(id);
        }

        // --- start -----------------------------------------------------------

        ctx.css("pinDms", CSS);

        const stopWaiting = ctx.waitFor(
            () =>
                ctx.webpack.findByProps("getChannel", "getDMFromUserId") &&
                ctx.webpack.findByProps("getCurrentUser", "getUser"),
            () => {
                channels = ctx.webpack.findByProps("getChannel", "getDMFromUserId");
                users = ctx.webpack.findByProps("getCurrentUser", "getUser");
                try {
                    userId = users.getCurrentUser() && users.getCurrentUser().id;
                } catch {
                    userId = null;
                }
                if (!userId) {
                    ctx.log("pinDms: no signed-in user yet, plugin stays idle");
                    return;
                }
                categories = loadPins();

                navigation = ctx.webpack.findByProps("selectChannel", "selectGuild") || null;

                document.addEventListener("contextmenu", onContextMenu, true);
                document.addEventListener("click", onDocumentClick, true);
                document.addEventListener("auxclick", onAuxClick, true);

                render();
                timer = setInterval(render, 1000);
                ctx.log("pinDms ready with", pinnedIds().length, "pins");
            },
            { interval: 500, timeout: 60_000 }
        );

        return () => {
            stopWaiting();
            if (timer) clearInterval(timer);
            document.removeEventListener("contextmenu", onContextMenu, true);
            document.removeEventListener("click", onDocumentClick, true);
            document.removeEventListener("auxclick", onAuxClick, true);
            closeMenu();
            if (block) block.remove();
            for (const row of document.querySelectorAll(ROW)) {
                if (row.style.display === "none") row.style.display = "";
            }
            ctx.removeCss("pinDms");
        };
    }
};
