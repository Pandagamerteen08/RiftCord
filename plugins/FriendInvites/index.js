"use strict";
/*
 * RiftCord port of Vencord's FriendInvites (GPL-3.0-or-later).
 *
 * Vencord adds three slash commands that call Discord's friend invite
 * functions: /create friend invite, /view friend invites and
 * /revoke friend invites.
 *
 * RiftCord has no slash command API yet, so this port does not add commands.
 * It looks for Discord's friend invite module. Two outcomes, both honest:
 *
 *   module found   -> log that the API is there and that commands are needed
 *   module missing -> log that Discord no longer serves friend invites
 *
 * Nothing is sent anywhere on its own. The plugin never pretends a link was
 * made.
 *
 * Extra, not in Vencord:
 *   consoleHelpers  when Discord still has the module, add
 *                   RiftCord.friendInvites.create() / .list() / .revoke(code),
 *                   which call Discord's own functions only when you type them
 *   logOnStart      print the one-line status when the plugin starts
 *   timeoutMs       how long to look for the module before giving up
 */

module.exports = {
    name: "friendInvites",
    displayName: "FriendInvites",
    description: "Friend invite links: status and optional console helpers. Discord may have removed the feature.",
    authors: ["afn", "Dziurwa", "RiftCord"],

    start(ctx) {
        const consoleHelpers = ctx.option("consoleHelpers", true) !== false;
        const logOnStart = ctx.option("logOnStart", true) !== false;
        const timeoutMs = Math.max(1000, Math.min(60_000, Number(ctx.option("timeoutMs", 8000)) || 8000));

        let found = false;

        const stop = ctx.waitFor(
            () => ctx.webpack.findByProps("createFriendInvite"),
            api => {
                found = true;
                if (logOnStart) {
                    ctx.log(
                        "friendInvites: Discord still has createFriendInvite, but RiftCord " +
                            "has no slash command API yet, so the commands are not added"
                    );
                }

                if (consoleHelpers) {
                    window.RiftCord = window.RiftCord || {};
                    window.RiftCord.friendInvites = {
                        status: () => ({
                            moduleFound: true,
                            functions: ["createFriendInvite", "getFriendInvites", "revokeFriendInvite"].filter(
                                name => typeof api[name] === "function"
                            )
                        }),
                        create: () => {
                            if (typeof api.createFriendInvite !== "function") {
                                ctx.log("friendInvites: createFriendInvite is not a function here");
                                return Promise.resolve(null);
                            }
                            return Promise.resolve(api.createFriendInvite());
                        },
                        list: () => {
                            if (typeof api.getFriendInvites !== "function") {
                                ctx.log("friendInvites: getFriendInvites is not a function here");
                                return Promise.resolve([]);
                            }
                            return Promise.resolve(api.getFriendInvites());
                        },
                        revoke: code => {
                            if (typeof api.revokeFriendInvite !== "function") {
                                ctx.log("friendInvites: revokeFriendInvite is not a function here");
                                return Promise.resolve(null);
                            }
                            return Promise.resolve(api.revokeFriendInvite(code));
                        }
                    };
                    ctx.log("friendInvites: helpers ready under RiftCord.friendInvites");
                }
            },
            {
                interval: 250,
                timeout: timeoutMs,
                onTimeout: () => {
                    if (logOnStart) ctx.log("friendInvites: Discord has no friend invite module, plugin idle");
                }
            }
        );

        return () => {
            stop();
            if (window.RiftCord) delete window.RiftCord.friendInvites;
            if (!found && logOnStart) ctx.log("friendInvites stopped before the module appeared");
        };
    }
};
