"use strict";
/*
 * RiftCord original plugin: QuickSwitcherPlus. GPL-3.0-or-later.
 *
 * Not a port. A faster channel and server switcher. Press the shortcut
 * (Ctrl+Shift+K by default) and type: Enter opens the top result, Escape
 * closes. Prefix `#` shows channels only, `@` shows direct messages only.
 * Channels you opened last are listed first. Nothing leaves the computer.
 */

const RECENTS_FILE = "quickSwitcherPlus-recents.json";
const MAX_RECENTS = 30;

module.exports = {
    name: "quickSwitcherPlus",
    displayName: "QuickSwitcherPlus",
    description: "A faster switcher: press Ctrl+Shift+K, type a name, press Enter. Recent channels first.",
    authors: ["RiftCord"],

    start(ctx) {
        const shortcut = String(ctx.option("shortcut", "Ctrl+Shift+K") || "Ctrl+Shift+K");
        const includeServers = !!ctx.option("includeServers", true);
        const includeDMs = !!ctx.option("includeDMs", true);
        const recentFirst = !!ctx.option("recentFirst", true);
        const maxResults = Math.max(3, Number(ctx.option("maxResults", 25)) || 25);
        const recentsFile = ctx.path.join(ctx.dataDir, RECENTS_FILE);

        let recents = loadRecents();
        let overlay = null;
        let input = null;
        let listNode = null;
        let results = [];
        let selected = 0;

        function loadRecents() {
            try {
                const raw = JSON.parse(ctx.fs.readFileSync(recentsFile, "utf8"));
                return Array.isArray(raw) ? raw.filter(item => item && typeof item.id === "string") : [];
            } catch {
                return [];
            }
        }

        function saveRecents() {
            try {
                ctx.fs.mkdirSync(ctx.path.dirname(recentsFile), { recursive: true });
                ctx.fs.writeFileSync(recentsFile, JSON.stringify(recents.slice(0, MAX_RECENTS), null, 2) + "\n");
            } catch (error) {
                ctx.log("quickSwitcherPlus: cannot save recents:", String(error));
            }
        }

        function remember(kind, id) {
            recents = [{ kind, id }, ...recents.filter(item => !(item.kind === kind && item.id === id))];
            recents = recents.slice(0, MAX_RECENTS);
            saveRecents();
        }

        // --- Discord lookups -------------------------------------------------

        let channelStore = null;
        let guildStore = null;
        let channelActions = null;

        function stores() {
            if (!channelStore) channelStore = ctx.webpack.findByProps("getChannel", "getChannels") || null;
            if (!guildStore) guildStore = ctx.webpack.findByProps("getGuilds", "getGuild") || null;
            if (!channelActions) channelActions = ctx.webpack.findByProps("selectChannel", "selectGuild") || null;
            return { channelStore, guildStore, channelActions };
        }

        function collect() {
            const { channelStore: channels, guildStore: guilds } = stores();
            const items = [];

            if (channels && typeof channels.getAllChannels === "function") {
                let all = [];
                try {
                    all = channels.getAllChannels() || [];
                } catch {
                    all = [];
                }
                for (const channel of all) {
                    if (!channel || !channel.id || !channel.name) continue;
                    const type = Number(channel.type);
                    const isDm = type === 1;
                    if (isDm && !includeDMs) continue;
                    items.push({
                        kind: "channel",
                        id: String(channel.id),
                        guildId: channel.guild_id ? String(channel.guild_id) : "@me",
                        name: String(channel.name),
                        dm: isDm
                    });
                }
            }

            if (includeServers && guilds && typeof guilds.getGuilds === "function") {
                let map = {};
                try {
                    map = guilds.getGuilds() || {};
                } catch {
                    map = {};
                }
                for (const guild of Object.values(map)) {
                    if (!guild || !guild.id) continue;
                    items.push({ kind: "guild", id: String(guild.id), name: String(guild.name || guild.id) });
                }
            }
            return items;
        }

        function matches(query, item) {
            if (!query) return true;
            const name = item.name.toLowerCase();
            return query
                .toLowerCase()
                .split(/\s+/)
                .filter(Boolean)
                .every(word => name.includes(word));
        }

        function search(raw) {
            const text = String(raw || "").trim();
            let only = null;
            let query = text;
            if (text.startsWith("#")) {
                only = "channel";
                query = text.slice(1).trim();
            } else if (text.startsWith("@")) {
                only = "dm";
                query = text.slice(1).trim();
            }

            const recentRank = new Map(recents.map((item, index) => [item.kind + ":" + item.id, index]));
            const ranked = collect()
                .filter(item => {
                    if (only === "channel" && item.kind !== "channel") return false;
                    if (only === "dm" && !(item.kind === "channel" && item.dm)) return false;
                    if (item.kind === "channel" && item.dm && !includeDMs) return false;
                    return matches(query, item);
                })
                .map(item => ({ item, recent: recentRank.has(item.kind + ":" + item.id) }));

            ranked.sort((a, b) => {
                if (recentFirst && a.recent !== b.recent) return a.recent ? -1 : 1;
                if (recentFirst && a.recent) {
                    return recentRank.get(a.item.kind + ":" + a.item.id) - recentRank.get(b.item.kind + ":" + b.item.id);
                }
                return a.item.name.localeCompare(b.item.name);
            });

            return ranked.slice(0, maxResults).map(entry => entry.item);
        }

        // --- Overlay ---------------------------------------------------------

        function drawList() {
            if (!listNode) return;
            listNode.textContent = "";
            if (results.length === 0) {
                const empty = document.createElement("li");
                empty.className = "riftcord-qs-empty";
                empty.textContent = "No match";
                listNode.appendChild(empty);
                return;
            }
            results.forEach((item, index) => {
                const row = document.createElement("li");
                row.className = "riftcord-qs-row" + (index === selected ? " riftcord-qs-selected" : "");
                const kind = document.createElement("span");
                kind.className = "riftcord-qs-kind";
                kind.textContent = item.kind === "guild" ? "server" : item.dm ? "dm" : "#";
                const name = document.createElement("span");
                name.textContent = item.name;
                row.append(kind, name);
                row.addEventListener("mousedown", event => {
                    event.preventDefault();
                    open(item);
                });
                listNode.appendChild(row);
            });
        }

        function refresh() {
            results = search(input ? input.value : "");
            selected = 0;
            drawList();
        }

        function open(item) {
            if (!item) return;
            const { channelActions: actions } = stores();
            if (item.kind === "channel") {
                try {
                    if (actions && typeof actions.selectChannel === "function") {
                        actions.selectChannel(item.guildId === "@me" ? null : item.guildId, item.id, false);
                    } else {
                        const dispatcher = ctx.webpack.findByProps("dispatch", "subscribe", "register");
                        if (dispatcher) {
                            dispatcher.dispatch({
                                type: "CHANNEL_SELECT",
                                guildId: item.guildId === "@me" ? null : item.guildId,
                                channelId: item.id,
                                messageId: null,
                                jump: undefined
                            });
                        } else {
                            ctx.log("quickSwitcherPlus: cannot open a channel, store not found");
                            return;
                        }
                    }
                } catch (error) {
                    ctx.log("quickSwitcherPlus: open failed:", String(error));
                    return;
                }
            } else {
                try {
                    if (actions && typeof actions.selectGuild === "function") {
                        actions.selectGuild(item.id);
                    } else {
                        const dispatcher = ctx.webpack.findByProps("dispatch", "subscribe", "register");
                        if (dispatcher) dispatcher.dispatch({ type: "SELECT_GUILD", guildId: item.id });
                    }
                } catch (error) {
                    ctx.log("quickSwitcherPlus: open server failed:", String(error));
                    return;
                }
            }
            remember(item.kind, item.id);
            close();
        }

        function close() {
            if (overlay) overlay.remove();
            overlay = null;
            input = null;
            listNode = null;
            results = [];
        }

        function openOverlay() {
            if (overlay) {
                try {
                    input.focus();
                } catch {
                    // Ignore.
                }
                return;
            }
            const wrap = document.createElement("div");
            wrap.className = "riftcord-qs-backdrop";
            wrap.addEventListener("mousedown", event => {
                if (event.target === wrap) close();
            });

            const box = document.createElement("div");
            box.className = "riftcord-qs-box";
            box.setAttribute("role", "dialog");
            box.setAttribute("aria-label", "Quick switcher");

            const field = document.createElement("input");
            field.className = "riftcord-qs-input";
            field.type = "text";
            field.placeholder = "Jump to a channel or server... (# channels, @ dms)";
            field.spellcheck = false;
            field.addEventListener("input", refresh);
            field.addEventListener("keydown", event => {
                if (event.key === "Escape") {
                    event.preventDefault();
                    close();
                } else if (event.key === "ArrowDown") {
                    event.preventDefault();
                    selected = results.length ? (selected + 1) % results.length : 0;
                    drawList();
                } else if (event.key === "ArrowUp") {
                    event.preventDefault();
                    selected = results.length ? (selected - 1 + results.length) % results.length : 0;
                    drawList();
                } else if (event.key === "Enter") {
                    event.preventDefault();
                    open(results[selected]);
                }
            });

            const rows = document.createElement("ul");
            rows.className = "riftcord-qs-list";

            box.append(field, rows);
            wrap.appendChild(box);
            document.body.appendChild(wrap);

            overlay = wrap;
            input = field;
            listNode = rows;
            refresh();
            try {
                field.focus();
            } catch {
                // Ignore.
            }
        }

        // --- Shortcut --------------------------------------------------------

        function shortcutMatches(event) {
            const parts = shortcut.toLowerCase().split("+").map(part => part.trim()).filter(Boolean);
            const mods = new Set(["ctrl", "control", "shift", "alt", "meta", "cmd"]);
            const key = parts.find(part => !mods.has(part));
            if (!key) return false;
            const wantCtrl = parts.includes("ctrl") || parts.includes("control");
            const wantShift = parts.includes("shift");
            const wantAlt = parts.includes("alt");
            const wantMeta = parts.includes("meta") || parts.includes("cmd");
            if (!!event.ctrlKey !== wantCtrl) return false;
            if (!!event.shiftKey !== wantShift) return false;
            if (!!event.altKey !== wantAlt) return false;
            if (!!event.metaKey !== wantMeta) return false;
            return String(event.key).toLowerCase() === key;
        }

        const onKeyDown = event => {
            if (event.repeat) return;
            if (overlay) return; // The overlay has its own key handler.
            if (!shortcutMatches(event)) return;
            event.preventDefault();
            event.stopPropagation();
            openOverlay();
        };

        document.addEventListener("keydown", onKeyDown, true);

        ctx.css(
            "quickSwitcherPlus",
            ".riftcord-qs-backdrop{position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,.5);" +
                "display:flex;justify-content:center;align-items:flex-start;padding-top:12vh}" +
                ".riftcord-qs-box{width:min(560px,92vw);background:#23252b;color:#e6e7ea;border:1px solid #33363d;" +
                "border-radius:8px;overflow:hidden;font:14px/1.4 system-ui,sans-serif;box-shadow:0 12px 32px rgba(0,0,0,.5)}" +
                ".riftcord-qs-input{width:100%;box-sizing:border-box;padding:12px 14px;border:0;border-bottom:1px solid #33363d;" +
                "background:#1b1c20;color:#e6e7ea;font:inherit;outline:none}" +
                ".riftcord-qs-list{list-style:none;margin:0;padding:6px;max-height:50vh;overflow:auto}" +
                ".riftcord-qs-row{display:flex;gap:8px;align-items:center;padding:7px 10px;border-radius:5px;cursor:pointer}" +
                ".riftcord-qs-row.riftcord-qs-selected,.riftcord-qs-row:hover{background:#3b3d45}" +
                ".riftcord-qs-kind{color:#9a9da6;font-size:11px;min-width:42px}" +
                ".riftcord-qs-empty{padding:10px;color:#9a9da6}"
        );

        ctx.log("quickSwitcherPlus ready, shortcut", shortcut);

        return () => {
            document.removeEventListener("keydown", onKeyDown, true);
            close();
            ctx.removeCss("quickSwitcherPlus");
        };
    }
};
