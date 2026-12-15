"use strict";
/*
 * RiftCord port of Vencord's ConsoleShortcuts plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord puts short aliases on window, so a developer can type `wp`, `find`,
 * `me` or `channel` in the DevTools console. RiftCord has no Vencord object, so
 * the aliases point at RiftCord's own lookup helpers. Run `RiftCord.shortcutList`
 * in DevTools for the list.
 *
 * RiftCord additions on top of Vencord:
 *   - extra aliases `guilds`, `permissions` and `relationships` (storeAliases)
 *   - `exposeRiftCord` and `logReady` switches
 *   - a new console helper `rcCopy(alias)`: it reads an alias and copies the
 *     result to the clipboard as JSON, so a store value can be pasted in a bug
 *     report without opening the object by hand
 */

module.exports = {
    name: "consoleShortcuts",
    displayName: "ConsoleShortcuts",
    description: "Adds short aliases on the window for webpack lookups, stores and the data folder.",
    authors: ["Vendicated and Vencord contributors", "RiftCord"],

    start(ctx) {
        const webpack = ctx.webpack;
        const storeCache = new Map();

        // New RiftCord options. Every default keeps the Vencord-like behaviour.
        const exposeRiftCord = ctx.option("exposeRiftCord", true) !== false;
        const storeAliases = ctx.option("storeAliases", true) !== false;
        const logReady = ctx.option("logReady", true) !== false;

        function findStore(name) {
            if (storeCache.has(name)) return storeCache.get(name);
            const match = webpack
                .findAll(
                    candidate =>
                        candidate &&
                        (typeof candidate.getName === "function" || typeof candidate.displayName === "string")
                )
                .find(candidate => {
                    try {
                        if (typeof candidate.getName === "function" && candidate.getName() === name) return true;
                        return typeof candidate.getStore === "function" && candidate.displayName === name;
                    } catch {
                        return false;
                    }
                });
            const store = (match && typeof match.getStore === "function" && match.getStore()) || match;
            if (store) storeCache.set(name, store);
            return store;
        }

        const stores = {
            selectedChannel: () => webpack.findByProps("getChannelId", "getLastSelectedChannelId"),
            selectedGuild: () => webpack.findByProps("getGuildId", "getLastSelectedGuildId"),
            users: () => webpack.findByProps("getCurrentUser", "getUser"),
            channels: () => webpack.findByProps("getChannel", "getChannels"),
            messages: () => webpack.findByProps("getMessage", "getMessages"),
            dispatcher: () => webpack.findByProps("dispatch", "subscribe", "register")
        };

        if (storeAliases) {
            stores.guilds = () => webpack.findByProps("getGuild", "getGuilds");
            stores.permissions = () => webpack.findByProps("can", "computePermissions");
            stores.relationships = () => webpack.findByProps("getRelationship", "isBlocked");
        }

        function currentChannelId() {
            try {
                const store = stores.selectedChannel();
                return store ? store.getChannelId() : null;
            } catch {
                return null;
            }
        }

        function currentUser() {
            try {
                const store = stores.users();
                return store ? store.getCurrentUser() : null;
            } catch {
                return null;
            }
        }

        // name -> () => value. Each entry is lazy, so an alias never throws while
        // Discord is still starting.
        const shortcuts = {
            wp: () => webpack,
            wreq: () => webpack.getRequire(),
            wmodules: () => webpack.modules(),
            find: () => webpack.find,
            findAll: () => webpack.findAll,
            findByProps: () => webpack.findByProps,
            findByCode: () => webpack.findByCode,
            findStore: () => findStore,
            stores: () => stores,
            dispatcher: () => stores.dispatcher(),
            channel: () => {
                const id = currentChannelId();
                const store = stores.channels();
                return id && store ? store.getChannel(id) : null;
            },
            channelId: () => currentChannelId(),
            guildId: () => {
                try {
                    const store = stores.selectedGuild();
                    return store ? store.getGuildId() : null;
                } catch {
                    return null;
                }
            },
            me: () => currentUser(),
            meId: () => {
                const user = currentUser();
                return user ? user.id : null;
            },
            messages: () => {
                const id = currentChannelId();
                const store = stores.messages();
                return id && store ? store.getMessages(id) : null;
            },
            reload: () => location.reload()
        };

        if (storeAliases) {
            shortcuts.guilds = () => stores.guilds();
            shortcuts.permissions = () => stores.permissions();
            shortcuts.relationships = () => stores.relationships();
        }

        const undo = [];

        for (const [name, get] of Object.entries(shortcuts)) {
            const read = () => {
                try {
                    return get();
                } catch (error) {
                    ctx.log("consoleShortcuts:", name, "failed:", String(error));
                    return undefined;
                }
            };
            try {
                Object.defineProperty(window, name, { configurable: true, enumerable: true, get: read });
                undo.push(() => {
                    try {
                        delete window[name];
                    } catch {
                        // Not configurable: nothing to do.
                    }
                });
            } catch {
                ctx.log("consoleShortcuts: window." + name + " is taken, skipped");
            }
        }

        // --- New behaviour: rcCopy(alias) copies an alias value as JSON ---------

        function copyText(text) {
            try {
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(text).catch(() => {});
                    return true;
                }
            } catch {
                // Fall through.
            }
            try {
                const area = document.createElement("textarea");
                area.value = text;
                area.style.position = "fixed";
                area.style.opacity = "0";
                document.body.appendChild(area);
                area.select();
                const ok = document.execCommand("copy");
                area.remove();
                return !!ok;
            } catch {
                return false;
            }
        }

        function jsonSafe(value) {
            const seen = new WeakSet();
            const text = JSON.stringify(
                value,
                (_key, item) => {
                    if (typeof item === "function") return "[function]";
                    if (typeof item === "object" && item !== null) {
                        if (seen.has(item)) return "[seen]";
                        seen.add(item);
                    }
                    return item;
                },
                2
            );
            return text === undefined ? String(value) : text;
        }

        function rcCopy(name) {
            const entry = shortcuts[name];
            if (!entry) {
                ctx.log("rcCopy:", name, "is not an alias. Try RiftCord.shortcutList.");
                return false;
            }
            let value;
            try {
                value = entry();
            } catch (error) {
                ctx.log("rcCopy:", name, "failed:", String(error));
                return false;
            }
            const ok = copyText(jsonSafe(value));
            ctx.log(ok ? "rcCopy: copied" : "rcCopy: clipboard refused", name);
            return ok;
        }

        try {
            window.rcCopy = rcCopy;
            undo.push(() => {
                try {
                    delete window.rcCopy;
                } catch {
                    // Not configurable: nothing to do.
                }
            });
        } catch {
            ctx.log("consoleShortcuts: window.rcCopy is taken, skipped");
        }

        if (exposeRiftCord) {
            try {
                Object.defineProperty(window, "RiftCord", {
                    configurable: true,
                    enumerable: true,
                    value: {
                        shortcutList: Object.keys(shortcuts),
                        dataDir: ctx.dataDir,
                        findStore,
                        rcCopy
                    }
                });
                undo.push(() => {
                    try {
                        delete window.RiftCord;
                    } catch {
                        // Not configurable: nothing to do.
                    }
                });
            } catch {
                // The aliases above still work.
            }
        }

        if (logReady) {
            ctx.log("consoleShortcuts ready:", Object.keys(shortcuts).join(", "));
        }
        return () => undo.forEach(fn => fn());
    }
};
