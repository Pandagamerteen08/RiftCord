"use strict";
/*
 * RiftCord port of Vencord's ConsoleShortcuts plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord puts short aliases on window, so a developer can type `wp`, `find`,
 * `me` or `channel` in the DevTools console. RiftCord has no Vencord object, so
 * the aliases point at RiftCord's own lookup helpers. Run `RiftCord.shortcutList`
 * in DevTools for the list.
 */

module.exports = {
    name: "consoleShortcuts",
    displayName: "ConsoleShortcuts",
    description: "Adds short aliases on the window for webpack lookups, stores and the data folder.",
    authors: ["Vendicated and Vencord contributors", "RiftCord"],

    start(ctx) {
        const webpack = ctx.webpack;
        const storeCache = new Map();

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

        try {
            Object.defineProperty(window, "RiftCord", {
                configurable: true,
                enumerable: true,
                value: {
                    shortcutList: Object.keys(shortcuts),
                    dataDir: ctx.dataDir,
                    findStore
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

        ctx.log("consoleShortcuts ready:", Object.keys(shortcuts).join(", "));
        return () => undo.forEach(fn => fn());
    }
};
