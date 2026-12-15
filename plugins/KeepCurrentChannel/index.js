"use strict";
/*
 * RiftCord port of Vencord's KeepCurrentChannel (GPL-3.0-or-later).
 *
 * Vencord turns off Discord's "go home after switching accounts" flag with a
 * source patch, then puts you back on the channel you were in. RiftCord cannot
 * rewrite Discord's code, so it remembers the channel itself and navigates back
 * when the connection opens again.
 *
 * Discord modules: the Flux dispatcher, ChannelStore, NavigationRouter.
 * Data: <dataDir>/keepCurrentChannel.json
 */

const FILE = "keepCurrentChannel.json";

module.exports = {
    name: "keepCurrentChannel",
    displayName: "KeepCurrentChannel",
    description: "Takes you back to the channel you were in before a restart or an account switch.",
    authors: ["Nuckyz", "RiftCord"],

    start(ctx) {
        const file = ctx.path.join(ctx.dataDir, FILE);
        let cache = null;
        let isSwitchingAccount = false;
        let didStart = false;
        let lastSaved = "";

        function read() {
            try {
                const data = JSON.parse(ctx.fs.readFileSync(file, "utf8"));
                return data && typeof data === "object" ? data : null;
            } catch {
                return null;
            }
        }

        function save(data) {
            cache = data;
            const text = JSON.stringify(data);
            if (text === lastSaved) return;
            lastSaved = text;
            try {
                ctx.fs.mkdirSync(ctx.path.dirname(file), { recursive: true });
                ctx.fs.writeFileSync(file, text + "\n");
            } catch (error) {
                ctx.log("keepCurrentChannel: cannot save:", String(error));
            }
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
            if (!data || !stores.router) return;
            try {
                const channelKnown = !!(data.channelId && stores.channels.hasChannel(data.channelId));
                if (!channelKnown) {
                    // The channel is gone (deleted, or no access). Vencord only
                    // handles the favourites case here.
                    if (data.guildId === "@favorites") stores.router.transitionToGuild("@favorites");
                    return;
                }
                stores.router.transitionToGuild(data.guildId || "@me", data.channelId);
                ctx.log("keepCurrentChannel: went back to", data.channelId, "on", why);
            } catch (error) {
                ctx.log("keepCurrentChannel: cannot navigate:", String(error));
            }
        }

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
                                    save({ guildId: event.guildId || null, channelId: event.channelId });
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

                // First run: remember where the user is. Later runs: go back.
                const stopWaitingForStores = ctx.waitFor(loadStores, () => {
                    if (cache) {
                        restore(cache, "start");
                    } else {
                        const here = current();
                        if (here && here.channelId) save(here);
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
        };
    }
};
