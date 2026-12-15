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
 * Nothing is sent anywhere. The plugin never pretends a link was made.
 */

const TIMEOUT_MS = 8000;

module.exports = {
    name: "friendInvites",
    displayName: "FriendInvites",
    description: "Friend invite links. Waiting on a slash command API; Discord may have removed the feature.",
    authors: ["afn", "Dziurwa"],

    start(ctx) {
        let found = false;

        const stop = ctx.waitFor(
            () => ctx.webpack.findByProps("createFriendInvite"),
            () => {
                found = true;
                ctx.log(
                    "friendInvites: Discord still has createFriendInvite, but RiftCord " +
                        "has no slash command API yet, so the commands are not added"
                );
            },
            {
                interval: 250,
                timeout: TIMEOUT_MS,
                onTimeout: () => ctx.log("friendInvites: Discord has no friend invite module, plugin idle")
            }
        );

        return () => {
            stop();
            if (!found) ctx.log("friendInvites stopped before the module appeared");
        };
    }
};
