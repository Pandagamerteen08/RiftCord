"use strict";
/*
 * RiftCord port of Vencord's KeepCurrentChannel (GPL-3.0-or-later).
 *
 * Vencord turns off Discord's "go home after switching accounts" flag with a
 * source patch, then puts you back on the channel you were in. RiftCord cannot
 * rewrite Discord's code, so it remembers the channel itself and navigates back
 * when the connection opens again.
 *
 * Discord modules: the Flux dispatcher, ChannelStore, UserStore, NavigationRouter.
 * Data: <dataDir>/keepCurrentChannel.json
 *
 * RiftCord extras beyond Vencord:
 *  - `rememberPerAccount` (true): keeps one saved channel for each account.
 *  - `restoreOnStart` (true): set it off to only restore after an account switch.
 *  - `maxAgeHours` (0 = never): ignore a saved channel that is older than this.
 *  - `historyLimit` (10): a visited list of the last channels. The console
 *    helper RiftCord.keepCurrentChannel has history(), back() and clear().
 */

const FILE = "keepCurrentChannel.json";

module.exports = {
    name: "keepCurrentChannel",
    displayName: "KeepCurrentChannel",
    description: "Takes you back to the channel you were in before a restart or an account switch, with a visited history.",
    authors: ["Nuckyz", "RiftCord"],

    start(ctx) {
        const file = ctx.path.join(ctx.dataDir, FILE);
        let cache = null;
        let isSwitchingAccount = false;
        let didStart = false;
        let lastSaved = "";

        const opts = () => ({
            perAccount: !!ctx.option("rememberPerAccount", true),
            restoreOnStart: !!ctx.option("restoreOnStart", true),
            maxAgeHours: Math.max(0, Number(ctx.option("maxAgeHours", 0)) || 0),
            historyLimit: Math.max(1, Number(ctx.option("historyLimit", 10)) || 10)
        });

        function fresh() {
            return { guildId: null, channelId: null, savedAt: 0, accounts: {}, history: [] };
        }

        function normalize(data) {
            const out = fresh();
            if (!data || typeof data !== "object") return out;
            out.guildId = data.guildId || null;
            out.channelId = data.channelId || null;
            out.savedAt = Number(data.savedAt) || 0;
            if (data.accounts && typeof data.accounts === "object") out.accounts = data.accounts;
            if (Array.isArray(data.history)) out.history = data.history;
            return out;
        }

        function read() {
            try {
                return normalize(JSON.parse(ctx.fs.readFileSync(file, "utf8")));
            } catch {
                return normalize(null);
            }
        }

        function save(data) {
            cache = normalize(data);
            const text = JSON.stringify(cache);
            if (text === lastSaved) return;
            lastSaved = text;
            try {
                ctx.fs.mkdirSync(ctx.path.dirname(file), { recursive: true });
                ctx.fs.writeFileSync(file, text + "\n");
            } catch (error) {
                ctx.log("keepCurrentChannel: cannot save:", String(error));
            }
        }

        function userId() {
            try {
                const users = ctx.webpack.findByProps("getCurrentUser", "getUser");
                const me = users && users.getCurrentUser();
                return me && me.id ? me.id : null;
            } catch {
                return null;
            }
        }

        /** The saved channel for this account, or the plain top-level one. */
        function activeEntry(data) {
            const o = opts();
            if (o.perAccount) {
                const id = userId();
                const entry = id && data.accounts ? data.accounts[id] : null;
                if (entry && entry.channelId) return entry;
            }
            if (!data.channelId) return null;
            return { guildId: data.guildId, channelId: data.channelId, savedAt: data.savedAt || 0 };
        }

        function remember(guildId, channelId) {
            const o = opts();
            const data = normalize(cache);
            const now = Date.now();
            data.guildId = guildId || null;
            data.channelId = channelId;
            data.savedAt = now;

            if (o.perAccount) {
                const id = userId();
                if (id) {
                    data.accounts = data.accounts || {};
                    data.accounts[id] = { guildId: data.guildId, channelId, savedAt: now };
                }
            }

            const last = data.history[data.history.length - 1];
            if (!last || last.channelId !== channelId) {
                data.history.push({ guildId: data.guildId, channelId, at: now });
                while (data.history.length > o.historyLimit) data.history.shift();
            }
            save(data);
        }

        const stores = {
            channels: null,
            selectedGuild: null,
            selectedChannel: null,
            router: null
        };

        function loadStores() {
            stores.channels = stores.channels || ctx.webpack.findByProps("hasChannel", "getChannel");
            stores.selectedGuild =
                stores.selectedGuild || ctx.webpack.findByProps("getGuildId", "getLastSelectedGuildId");
            stores.selectedChannel =
                stores.selectedChannel || ctx.webpack.findByProps("getChannelId", "getLastSelectedChannelId");
            stores.router = stores.router || ctx.webpack.findByProps("transitionToGuild");
            return stores.router && stores.channels;
        }

        function current() {
            try {
                return {
                    guildId: stores.selectedGuild ? stores.selectedGuild.getGuildId() || null : null,
                    channelId: stores.selectedChannel ? stores.selectedChannel.getChannelId() || null : null
                };
            } catch {
                return null;
            }
        }

        function restore(data, why) {
            if (!data || !stores.router) return false;
            const entry = activeEntry(normalize(data));
            if (!entry) return false;

            const o = opts();
            if (o.maxAgeHours > 0 && entry.savedAt && Date.now() - entry.savedAt > o.maxAgeHours * 3_600_000) {
                ctx.log("keepCurrentChannel: saved channel is older than", o.maxAgeHours, "hours, not going back");
                return false;
            }

            try {
                const channelKnown = !!(entry.channelId && stores.channels.hasChannel(entry.channelId));
                if (!channelKnown) {
                    // The channel is gone (deleted, or no access). Vencord only
                    // handles the favourites case here.
                    if (entry.guildId === "@favorites") stores.router.transitionToGuild("@favorites");
                    return false;
                }
                stores.router.transitionToGuild(entry.guildId || "@me", entry.channelId);
                ctx.log("keepCurrentChannel: went back to", entry.channelId, "on", why);
                return true;
            } catch (error) {
                ctx.log("keepCurrentChannel: cannot navigate:", String(error));
                return false;
            }
        }

        // --- Console helper: the visited list ---------------------------------
        const rc = (window.RiftCord = window.RiftCord || {});
        const api = {
            history: () => normalize(cache).history.slice(),
            back: () => {
                const data = normalize(cache);
                if (data.history.length < 2) return false;
                data.history.pop();
                const prev = data.history[data.history.length - 1];
                save(data);
                return restore({ guildId: prev.guildId, channelId: prev.channelId, savedAt: prev.at }, "back()");
            },
            clear: () => {
                lastSaved = "";
                save(fresh());
                return true;
            }
        };
        rc.keepCurrentChannel = api;

        cache = read();

        const stopWaiting = ctx.waitFor(
            () => ctx.webpack.findByProps("dispatch", "subscribe", "register"),
            dispatcher => {
                loadStores();

                try {
                    ctx.patch(dispatcher, "dispatch", {
                        after(args) {
                            const event = args[0];
                            if (!event || typeof event.type !== "string") return;

                            try {
                                if (event.type === "LOGOUT") {
                                    isSwitchingAccount = !!event.isSwitchingAccount;
                                } else if (event.type === "CHANNEL_SELECT") {
                                    if (isSwitchingAccount || !didStart) return;
                                    if (!event.channelId) return;
                                    remember(event.guildId || null, event.channelId);
                                } else if (event.type === "CONNECTION_OPEN") {
                                    if (!isSwitchingAccount) return;
                                    isSwitchingAccount = false;
                                    restore(cache, "the account switch");
                                }
                            } catch (error) {
                                ctx.log("keepCurrentChannel event failed:", String(error));
                            }
                        }
                    });
                } catch (error) {
                    ctx.log("keepCurrentChannel: cannot patch the dispatcher:", String(error));
                    return;
                }

                // First run: remember where the user is. Later runs: go back
                // when restoreOnStart is on.
                const stopWaitingForStores = ctx.waitFor(loadStores, () => {
                    const o = opts();
                    const entry = activeEntry(normalize(cache));
                    if (o.restoreOnStart && entry) {
                        restore(cache, "start");
                    } else if (!entry) {
                        const here = current();
                        if (here && here.channelId) remember(here.guildId, here.channelId);
                    }
                    didStart = true;
                    ctx.log("keepCurrentChannel ready");
                });
                stopWaitingForStores();
            },
            { interval: 250 }
        );

        return () => {
            stopWaiting();
            didStart = false;
            if (rc.keepCurrentChannel === api) delete rc.keepCurrentChannel;
        };
    }
};
