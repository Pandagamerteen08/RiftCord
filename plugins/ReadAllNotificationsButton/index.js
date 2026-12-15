"use strict";
/*
 * RiftCord port of Vencord's ReadAllNotificationsButton plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord draws a small "Read All" button above the server list. RiftCord puts
 * the same button above the guild list with the DOM, then sends Discord's own
 * BULK_ACK event for every channel that still has an unread message.
 */

const BUTTON_ID = "riftcord-read-all";

module.exports = {
    name: "readAllNotificationsButton",
    displayName: "ReadAllNotificationsButton",
    description: "Marks every server as read with one button above the server list.",
    authors: ["kemo"],

    start(ctx) {
        let mods = null;
        let observer = null;

        function findModules() {
            const wp = ctx.webpack;
            return {
                guilds: wp.findByProps("getGuilds", "getGuild"),
                channels: wp.findByProps("getChannels", "getDefaultChannel"),
                readState: wp.findByProps("hasUnread", "lastMessageId"),
                dispatcher: wp.findByProps("dispatch", "subscribe", "register"),
                threads: wp.findByProps("getActiveJoinedThreadsForGuild") || null
            };
        }

        const ready = found => found.guilds && found.channels && found.readState && found.dispatcher;

        function unreadChannels() {
            const found = [];
            let guilds = {};
            try {
                guilds = mods.guilds.getGuilds() || {};
            } catch {
                return found;
            }

            for (const guild of Object.values(guilds)) {
                let store;
                try {
                    store = mods.channels.getChannels(guild.id);
                } catch {
                    continue;
                }
                if (!store) continue;

                const rows = [].concat(store.SELECTABLE || [], store.VOCAL || []);
                if (mods.threads) {
                    try {
                        const threads = mods.threads.getActiveJoinedThreadsForGuild(guild.id) || {};
                        for (const group of Object.values(threads)) {
                            for (const thread of Object.values(group)) {
                                rows.push(thread && thread.channel ? thread.channel : thread);
                            }
                        }
                    } catch {
                        // Threads are optional; a build may not export the store.
                    }
                }

                for (const row of rows) {
                    const channel = row && row.channel ? row.channel : row;
                    if (!channel || !channel.id) continue;
                    try {
                        if (!mods.readState.hasUnread(channel.id)) continue;
                        found.push({
                            channelId: channel.id,
                            messageId: mods.readState.lastMessageId(channel.id),
                            readStateType: 0
                        });
                    } catch {
                        // A channel that vanished between list and read.
                    }
                }
            }
            return found;
        }

        function readAll(button) {
            const channels = unreadChannels().filter(entry => entry.channelId !== undefined);
            if (channels.length === 0) {
                button.textContent = "All read";
                setTimeout(() => {
                    button.textContent = "Read All";
                }, 1500);
                return;
            }

            try {
                mods.dispatcher.dispatch({ type: "BULK_ACK", context: "APP", channels });
                ctx.log("readAllNotificationsButton: marked", channels.length, "channels read");
                button.textContent = "Read " + channels.length;
            } catch (error) {
                ctx.log("readAllNotificationsButton failed:", String(error));
                button.textContent = "Failed";
            }
            setTimeout(() => {
                button.textContent = "Read All";
            }, 1500);
        }

        function guildList() {
            return (
                document.querySelector('[data-list-id="guildsnav"]') ||
                document.querySelector('[class*="guilds"]') ||
                document.querySelector('nav[aria-label="Servers sidebar"]')
            );
        }

        function removeButton() {
            const old = document.getElementById(BUTTON_ID);
            if (old) old.remove();
        }

        function addButton() {
            if (!mods || document.getElementById(BUTTON_ID)) return;
            const list = guildList();
            if (!list) return;

            const button = document.createElement("button");
            button.id = BUTTON_ID;
            button.type = "button";
            button.textContent = "Read All";
            button.title = "Mark every server as read";
            button.addEventListener("click", event => {
                event.preventDefault();
                event.stopPropagation();
                readAll(button);
            });

            list.prepend(button);
        }

        ctx.css(
            "readAllNotificationsButton",
            [
                "#riftcord-read-all{display:block;width:100%;margin:0 0 6px 0;padding:6px 4px;",
                "border:1px solid var(--background-modifier-accent,rgba(255,255,255,.12));",
                "border-radius:6px;background:transparent;color:var(--interactive-text-default,#dbdee1);",
                "font:600 11px/1.2 system-ui,sans-serif;cursor:pointer;white-space:nowrap}",
                "#riftcord-read-all:hover{color:var(--interactive-text-hover,#fff);",
                "border-color:var(--interactive-text-hover,#fff)}"
            ].join("")
        );

        const stopLookup = ctx.waitFor(
            () => {
                const found = findModules();
                return ready(found) ? found : null;
            },
            found => {
                mods = found;
                addButton();

                observer = new MutationObserver(() => addButton());
                observer.observe(document.body || document.documentElement, { childList: true, subtree: true });

                ctx.log("readAllNotificationsButton ready");
            },
            { interval: 250, timeout: 60_000, onTimeout: () => ctx.log("readAllNotificationsButton: Discord stores not found, plugin stays off") }
        );

        return () => {
            stopLookup();
            if (observer) observer.disconnect();
            removeButton();
            ctx.removeCss("readAllNotificationsButton");
        };
    }
};
