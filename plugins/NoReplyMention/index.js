"use strict";
// Ported from Vencord's NoReplyMention plugin (GPL-3.0-or-later).
//
// Vencord rewrites the reply button code so that the "ping the author" flag is
// false unless a user or role is listed. RiftCord cannot rewrite Discord's
// source, so it changes the request Discord sends: the reply still points at
// the message, but `allowed_mentions.replied_user` is set to false.

const SHIFT = "Shift";

module.exports = {
    name: "noReplyMention",
    displayName: "NoReplyMention",
    description: "Replies do not ping the author, unless the lists below say they should.",
    authors: ["DustyAngel47, rae, pylix, outfoxxed and Vencord contributors", "RiftCord port"],

    start(ctx) {
        const text = key => String(ctx.option(key, "") || "");
        const ids = key => text(key).split(/[\s,]+/).filter(Boolean);

        // Discord sends `allowed_mentions.replied_user: true` when you reply.
        // a "shift held" reply is the way to turn the ping off by hand, so we
        // track the key ourselves.
        let shift = false;

        const onKeyDown = event => {
            if (event.key === SHIFT) shift = true;
        };
        const onKeyUp = event => {
            if (event.key === SHIFT) shift = false;
        };
        const onBlur = () => {
            shift = false;
        };

        window.addEventListener("keydown", onKeyDown, true);
        window.addEventListener("keyup", onKeyUp, true);
        window.addEventListener("blur", onBlur, true);

        let stores = null;
        function discord() {
            if (stores) return stores;
            stores = {
                channels: ctx.webpack.findByProps("getChannel", "getChannels") || null,
                members: ctx.webpack.findByProps("getMember", "getMembers") || null,
                messages: ctx.webpack.findByProps("getMessage", "getMessages") || null
            };
            return stores;
        }

        function isListed(message) {
            if (!message || !message.author) return false;
            if (ids("userList").includes(message.author.id)) return true;

            const channelStore = discord().channels;
            const memberStore = discord().members;
            try {
                const channel = channelStore ? channelStore.getChannel(message.channel_id) : null;
                if (!channel || !channel.guild_id || !memberStore) return false;
                const member = memberStore.getMember(channel.guild_id, message.author.id);
                const roles = (member && member.roles) || [];
                const roleList = ids("roleList");
                return roles.some(role => roleList.includes(role));
            } catch {
                return false;
            }
        }

        /** The same rule as Vencord's shouldMention. */
        function shouldMention(message, holdingShift) {
            const listed = isListed(message);
            const exempt = ctx.option("shouldPingListed", true) ? listed : !listed;
            const invert = !!ctx.option("inverseShiftReply", false);
            return invert ? holdingShift !== exempt : !holdingShift && exempt;
        }

        function messageBehind(channelId, messageId) {
            const store = discord().messages;
            try {
                if (store && typeof store.getMessage === "function") {
                    return store.getMessage(channelId, messageId);
                }
            } catch {
                // Fall through.
            }
            return null;
        }

        /** Change one outgoing message request. */
        function rewrite(options) {
            if (!options || typeof options.url !== "string") return;
            const match = /^\/channels\/(\d+)\/messages$/.exec(options.url);
            if (!match) return;

            const body = options.body;
            if (!body || typeof body !== "object") return;
            if (!body.message_reference || typeof body.message_reference !== "object") return;

            const channelId = match[1];
            const reference = body.message_reference;
            const author = messageBehind(reference.channel_id || channelId, reference.message_id);

            const ping = shouldMention(author, shift);
            body.allowed_mentions = { ...(body.allowed_mentions || {}), replied_user: ping };
        }

        const stop = ctx.waitFor(
            () => ctx.webpack.findByProps("getAPIBaseUrl"),
            api => {
                if (typeof api.post !== "function") {
                    ctx.log("noReplyMention: the request function is missing, plugin off");
                    return;
                }
                try {
                    ctx.patch(api, "post", {
                        before(args) {
                            try {
                                rewrite(args[0]);
                            } catch (error) {
                                ctx.log("noReplyMention: rewrite failed:", String(error));
                            }
                        }
                    });
                    ctx.log("noReplyMention ready");
                } catch (error) {
                    ctx.log("noReplyMention: cannot patch requests:", String(error));
                }
            },
            { interval: 250 }
        );

        return () => {
            stop();
            window.removeEventListener("keydown", onKeyDown, true);
            window.removeEventListener("keyup", onKeyUp, true);
            window.removeEventListener("blur", onBlur, true);
        };
    }
};
