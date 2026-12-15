"use strict";
/*
 * RiftCord port of Vencord's RelationshipNotifier plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Notifies you when a friend removes you, when a friend request is cancelled,
 * or when you are removed from a server or a group chat. A copy of the friend,
 * server and group lists is kept on disk, so a removal that happened while
 * Discord was closed is reported at the next start.
 *
 * Vencord marks the removals you do yourself by rewriting the action code.
 * RiftCord patches the same action functions when Discord exposes them.
 *
 * RiftCord extras: toastSeconds (how long a notice stays), copyOnToastClick
 * (click a notice to copy its text) and historySize (keep the last N notices on
 * `RiftCord.relationshipNotifier.history()`).
 */

const GROUP_DM = 3;
const FRIEND = 1;
const INCOMING_REQUEST = 3;

module.exports = {
    name: "relationshipNotifier",
    displayName: "RelationshipNotifier",
    description: "Tells you when a friend, group chat or server removes you, online or offline.",
    authors: ["nick"],

    start(ctx) {
        const opt = (key, fallback) => !!ctx.option(key, fallback);
        const rawToastSeconds = Number(ctx.option("toastSeconds", 10));
        const toastMs = (Number.isFinite(rawToastSeconds) ? Math.min(120, Math.max(1, rawToastSeconds)) : 10) * 1000;
        const copyOnToastClick = ctx.option("copyOnToastClick", true) !== false;
        const rawHistory = Number(ctx.option("historySize", 20));
        const historySize = Number.isFinite(rawHistory) ? Math.max(0, Math.min(200, Math.floor(rawHistory))) : 20;
        const history = [];
        const toastTimers = new Set();
        const file = ctx.path.join(ctx.dataDir, "relationshipNotifier", "state.json");
        const manual = { friend: new Set(), guild: new Set(), group: new Set() };

        let mods = null;
        let me = null;
        let toastTimer = null;

        // --- saved lists -----------------------------------------------------

        function readAll() {
            try {
                return JSON.parse(ctx.fs.readFileSync(file, "utf8")) || {};
            } catch {
                return {};
            }
        }

        function readState() {
            if (!me) return { guilds: {}, groups: {}, friends: [], requests: [] };
            const saved = readAll()[me];
            return saved && typeof saved === "object"
                ? { guilds: saved.guilds || {}, groups: saved.groups || {}, friends: saved.friends || [], requests: saved.requests || [] }
                : { guilds: {}, groups: {}, friends: [], requests: [] };
        }

        function writeState(state) {
            if (!me) return;
            try {
                const all = readAll();
                all[me] = state;
                ctx.fs.mkdirSync(ctx.path.dirname(file), { recursive: true });
                ctx.fs.writeFileSync(file, JSON.stringify(all, null, 2) + "\n");
            } catch (error) {
                ctx.log("relationshipNotifier: cannot save the lists:", String(error));
            }
        }

        // --- Discord modules -------------------------------------------------

        function findModules() {
            const wp = ctx.webpack;
            return {
                guilds: wp.findByProps("getGuilds", "getGuild"),
                channels: wp.findByProps("getSortedPrivateChannels", "getChannel"),
                relationships: wp.findByProps("getMutableRelationships", "isFriend"),
                users: wp.findByProps("getCurrentUser", "getUser"),
                members: wp.findByProps("isMember", "getMember"),
                availability: wp.findByProps("isUnavailable", "unavailableGuilds") || null,
                dispatcher: wp.findByProps("dispatch", "subscribe", "register")
            };
        }

        const ready = found =>
            found.guilds && found.channels && found.relationships && found.users && found.dispatcher;

        function currentUser() {
            try {
                return mods.users.getCurrentUser();
            } catch {
                return null;
            }
        }

        function snapshot() {
            const state = { guilds: {}, groups: {}, friends: [], requests: [] };

            try {
                for (const [id, guild] of Object.entries(mods.guilds.getGuilds() || {})) {
                    state.guilds[id] = {
                        id,
                        name: guild.name,
                        iconURL: guild.icon ? "https://cdn.discordapp.com/icons/" + id + "/" + guild.icon + ".png" : undefined
                    };
                }
            } catch {
                // A guild list that is not ready yet keeps the old state.
            }

            try {
                for (const channel of mods.channels.getSortedPrivateChannels() || []) {
                    if (channel.type !== GROUP_DM) continue;
                    const names = (channel.rawRecipients || []).map(user => user.username).filter(Boolean);
                    state.groups[channel.id] = {
                        id: channel.id,
                        name: channel.name || names.join(", "),
                        iconURL: channel.icon ? "https://cdn.discordapp.com/channel-icons/" + channel.id + "/" + channel.icon + ".png" : undefined
                    };
                }
            } catch {
                // Same for the private channel list.
            }

            try {
                const relationships = mods.relationships.getMutableRelationships();
                const entries = relationships instanceof Map ? relationships.entries() : Object.entries(relationships || {});
                for (const [id, type] of entries) {
                    if (type === FRIEND) state.friends.push(id);
                    else if (type === INCOMING_REQUEST) state.requests.push(id);
                }
            } catch {
                // No relationship list yet.
            }

            return state;
        }

        // --- notices ---------------------------------------------------------

        function toast(text, color) {
            const box = document.createElement("div");
            box.className = "riftcord-rn-toast";
            box.textContent = text;
            if (color) box.style.borderLeftColor = color;
            if (copyOnToastClick) {
                box.title = "Click to copy";
                box.style.cursor = "pointer";
                box.addEventListener("click", () => {
                    try {
                        if (navigator.clipboard && navigator.clipboard.writeText) {
                            navigator.clipboard.writeText(text).then(
                                () => {
                                    box.textContent = "Copied: " + text;
                                },
                                () => ctx.log("relationshipNotifier: clipboard refused")
                            );
                        }
                    } catch (error) {
                        ctx.log("relationshipNotifier: clipboard failed:", String(error));
                    }
                });
            }
            (document.body || document.documentElement).appendChild(box);
            const timer = setTimeout(() => {
                toastTimers.delete(timer);
                box.remove();
            }, toastMs);
            toastTimers.add(timer);
        }

        function notify(text, icon, onClick) {
            ctx.log("relationshipNotifier:", text);

            // RiftCord extra: keep a short history the user can read later.
            if (historySize > 0) {
                history.push({ at: new Date().toISOString(), text });
                while (history.length > historySize) history.shift();
            }

            if (opt("notices", false)) toast(text, "#f0b232");

            try {
                if (typeof window.Notification === "function") {
                    if (window.Notification.permission === "granted") {
                        const note = new window.Notification("Relationship Notifier", { body: text, icon });
                        if (onClick) note.onclick = onClick;
                        return;
                    }
                    if (window.Notification.permission === "default") window.Notification.requestPermission();
                }
            } catch {
                // Electron may refuse notifications; the toast above is enough.
            }
            toast(text);
        }

        // --- event handling --------------------------------------------------

        function syncAndReportOffline() {
            const before = readState();
            const after = snapshot();

            if (opt("offlineRemovals", true)) {
                if (opt("groups", true)) {
                    for (const [id, group] of Object.entries(before.groups || {})) {
                        if (after.groups[id]) continue;
                        notify("You are no longer in the group " + group.name + ".", group.iconURL);
                    }
                }
                if (opt("servers", true)) {
                    for (const [id, guild] of Object.entries(before.guilds || {})) {
                        if (after.guilds[id]) continue;
                        let unavailable = false;
                        try {
                            unavailable = !!mods.availability?.isUnavailable(id);
                        } catch {
                            unavailable = false;
                        }
                        if (!unavailable) notify("You are no longer in the server " + guild.name + ".", guild.iconURL);
                    }
                }
                if (opt("friendRequestCancels", true)) {
                    for (const id of before.requests || []) {
                        if (after.requests.includes(id)) continue;
                        const user = mods.users.getUser(id);
                        const name = user ? user.username : id;
                        notify("Friend request from " + name + " has been revoked.");
                    }
                }
            }

            writeState(after);
        }

        function onRelationshipRemove(event) {
            const relationship = event && event.relationship;
            if (!relationship) return;
            const id = relationship.id;
            const type = relationship.type;

            if (manual.friend.has(id)) {
                manual.friend.delete(id);
                writeState(snapshot());
                return;
            }

            const user = mods.users.getUser(id);
            const name = user ? user.username : id;
            const avatar = user && user.getAvatarURL ? user.getAvatarURL(undefined, undefined, false) : undefined;

            if (type === FRIEND && opt("friends", true)) {
                notify(name + " removed you as a friend.", avatar, () => {
                    window.location.hash = "/users/" + id;
                });
            } else if (type === INCOMING_REQUEST && opt("friendRequestCancels", true)) {
                notify("A friend request from " + name + " has been removed.", avatar);
            }

            writeState(snapshot());
        }

        function onGuildDelete(event) {
            const guild = event && event.guild;
            if (!guild || !opt("servers", true)) return;
            if (guild.unavailable) return;
            try {
                if (mods.availability?.isUnavailable(guild.id)) return;
            } catch {
                // Treat an unknown availability as "removed".
            }

            if (manual.guild.has(guild.id)) {
                manual.guild.delete(guild.id);
                writeState(snapshot());
                return;
            }

            const saved = readState().guilds[guild.id];
            if (!saved) {
                writeState(snapshot());
                return;
            }
            notify("You were removed from the server " + saved.name + ".", saved.iconURL);
            writeState(snapshot());
        }

        function onChannelDelete(event) {
            const channel = event && event.channel;
            if (!channel || channel.type !== GROUP_DM || !opt("groups", true)) return;

            if (manual.group.has(channel.id)) {
                manual.group.delete(channel.id);
                writeState(snapshot());
                return;
            }

            const saved = readState().groups[channel.id];
            if (!saved) {
                writeState(snapshot());
                return;
            }
            notify("You were removed from the group " + saved.name + ".", saved.iconURL);
            writeState(snapshot());
        }

        const onDispatch = event => {
            if (!event || typeof event.type !== "string") return;
            try {
                switch (event.type) {
                    case "CONNECTION_OPEN":
                        me = currentUser() ? currentUser().id : me;
                        syncAndReportOffline();
                        break;
                    case "GUILD_CREATE":
                    case "GUILD_UPDATE":
                        writeState(snapshot());
                        break;
                    case "GUILD_DELETE":
                        onGuildDelete(event);
                        break;
                    case "CHANNEL_CREATE":
                    case "CHANNEL_UPDATE":
                        writeState(snapshot());
                        break;
                    case "CHANNEL_DELETE":
                        onChannelDelete(event);
                        break;
                    case "RELATIONSHIP_ADD":
                    case "RELATIONSHIP_UPDATE":
                        writeState(snapshot());
                        break;
                    case "RELATIONSHIP_REMOVE":
                        onRelationshipRemove(event);
                        break;
                    default:
                        break;
                }
            } catch (error) {
                ctx.log("relationshipNotifier event failed:", event.type, String(error));
            }
        };

        // --- mark the removals you do yourself -------------------------------

        function markCalls(moduleName, method, set, readyCheck) {
            ctx.waitFor(
                () => {
                    const found = ctx.webpack.find(readyCheck);
                    return found && typeof found[method] === "function" ? found : null;
                },
                found => {
                    try {
                        ctx.patch(found, method, {
                            before(args) {
                                const id = args[0];
                                if (typeof id === "string") set.add(id);
                            }
                        });
                    } catch (error) {
                        ctx.log("relationshipNotifier: cannot watch " + moduleName + "." + method + ":", String(error));
                    }
                },
                { interval: 500, timeout: 60_000 }
            );
        }

        window.RiftCord = window.RiftCord || {};
        window.RiftCord.relationshipNotifier = {
            history: () => history.slice(),
            clear: () => {
                history.length = 0;
            }
        };

        ctx.css(
            "relationshipNotifier",
            [
                ".riftcord-rn-toast{position:fixed;right:16px;bottom:16px;z-index:2147483000;",
                "max-width:320px;padding:10px 12px;border-radius:6px;border-left:3px solid #5865f2;",
                "background:#111214;color:#f2f3f5;font:500 13px/1.4 system-ui,sans-serif;",
                "box-shadow:0 4px 16px rgba(0,0,0,.4)}"
            ].join("")
        );

        const stopLookup = ctx.waitFor(
            () => {
                const found = findModules();
                return ready(found) ? found : null;
            },
            found => {
                mods = found;
                const user = currentUser();
                me = user ? user.id : null;

                try {
                    ctx.patch(found.dispatcher, "dispatch", { before: args => void onDispatch(args[0]) });
                } catch (error) {
                    ctx.log("relationshipNotifier: cannot watch the dispatcher:", String(error));
                    return;
                }

                markCalls("RelationshipActions", "removeRelationship", manual.friend, exports => exports && typeof exports.removeRelationship === "function");
                markCalls("GuildActions", "leaveGuild", manual.guild, exports => exports && typeof exports.leaveGuild === "function");
                markCalls("ChannelActions", "closePrivateChannel", manual.group, exports => exports && typeof exports.closePrivateChannel === "function");

                // First check a moment after start, so the stores have their data.
                toastTimer = setTimeout(() => {
                    if (me === null && currentUser()) {
                        me = currentUser().id;
                    }
                    syncAndReportOffline();
                }, 5000);

                ctx.log("relationshipNotifier ready for", me || "an unknown user");
            },
            { interval: 250, timeout: 60_000, onTimeout: () => ctx.log("relationshipNotifier: Discord stores not found, plugin stays off") }
        );

        return () => {
            stopLookup();
            if (toastTimer) clearTimeout(toastTimer);
            for (const timer of toastTimers) clearTimeout(timer);
            toastTimers.clear();
            for (const node of document.querySelectorAll(".riftcord-rn-toast")) node.remove();
            ctx.removeCss("relationshipNotifier");
            if (window.RiftCord) delete window.RiftCord.relationshipNotifier;
        };
    }
};
