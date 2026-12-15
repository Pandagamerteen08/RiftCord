"use strict";
/*
 * RiftCord port of Vencord's NewGuildSettings (GPL-3.0-or-later).
 *
 * Sends the notification settings Discord already offers, once, for a server
 * you just joined: mute, suppress @everyone and roles, highlights, events and
 * the message level. Nothing is faked; these are the same fields the server
 * menu writes.
 *
 * Vencord applies them from the invite-accept code and from the request list.
 * RiftCord cannot patch that code, so it watches for a server that arrived in
 * the last few minutes, and for your own approved join request. A guild you
 * open by hand is never touched.
 *
 * RiftCord extras: `showNotice` and `noticeSeconds` show a small chip saying
 * what was applied, and `dryRun` logs the payload without writing it.
 */

const FRESH_MS = 5 * 60 * 1000;

module.exports = {
    name: "newGuildSettings",
    displayName: "NewGuildSettings",
    description: "Applies your notification choices to a server you just joined.",
    authors: ["Glitch", "Nuckyz", "carince", "Mopi", "GabiRP", "RiftCord"],

    start(ctx) {
        const writer = () => ctx.webpack.findByProps("updateGuildNotificationSettings");

        let noticeTimer = null;
        let noticeNode = null;

        function clearNotice() {
            if (noticeTimer) clearTimeout(noticeTimer);
            noticeTimer = null;
            if (noticeNode) noticeNode.remove();
            noticeNode = null;
        }

        function showNotice(guildId, payload) {
            if (!ctx.option("showNotice", true)) return;
            clearNotice();
            const seconds = Math.max(1, Number(ctx.option("noticeSeconds", 4)) || 4);
            const bits = [];
            if (payload.muted) bits.push("muted");
            if (payload.suppress_everyone) bits.push("@everyone off");
            if (payload.message_notifications !== undefined) bits.push(`notifications ${payload.message_notifications}`);

            noticeNode = document.createElement("div");
            noticeNode.className = "riftcord-ngs-notice";
            noticeNode.textContent = "RiftCord set this new server: " + (bits.join(", ") || "no change");
            noticeNode.title = "Server " + guildId;
            document.body.appendChild(noticeNode);
            noticeTimer = setTimeout(clearNotice, seconds * 1000);
        }

        function apply(guildId) {
            if (!guildId || guildId === "@me" || guildId === "null") return false;

            const api = writer();
            if (!api) {
                ctx.log("newGuildSettings: Discord's notification writer not found");
                return false;
            }

            const messages = Number(ctx.option("messages", 3));
            const payload = {
                muted: !!ctx.option("guild", true),
                suppress_everyone: !!ctx.option("everyone", true),
                suppress_roles: !!ctx.option("role", true),
                mute_scheduled_events: !!ctx.option("events", true),
                notify_highlights: ctx.option("highlights", true) ? 1 : 0
            };
            if (messages !== 3) payload.message_notifications = messages;

            if (!!ctx.option("dryRun", false)) {
                ctx.log("newGuildSettings dry run for", guildId, JSON.stringify(payload));
                return true;
            }

            try {
                api.updateGuildNotificationSettings(guildId, payload);
                ctx.log("newGuildSettings applied to", guildId, JSON.stringify(payload));
            } catch (error) {
                ctx.log("newGuildSettings: write failed:", String(error));
                return false;
            }

            showNotice(guildId, payload);

            if (ctx.option("showAllChannels", true)) {
                // Vencord also turns on "show all channels" for new servers. It
                // needs an internal module that is not reachable without a
                // source patch, so it stays a note in the log.
                ctx.log("newGuildSettings: show all channels is not available in this build");
            }
            return true;
        }

        function isFresh(guild) {
            const joined = guild && (guild.joinedAt || guild.joined_at);
            if (!joined) return false;
            const time = new Date(joined).getTime();
            return Number.isFinite(time) && Date.now() - time < FRESH_MS;
        }

        let cleanupFlux = null;

        const stopDispatcher = ctx.waitFor(
            () => ctx.webpack.findByProps("dispatch", "subscribe", "register"),
            dispatcher => {
                // A new server arrives as GUILD_CREATE. Only a freshly joined
                // one is touched, so a restart never mutes your old servers.
                try {
                    ctx.patch(dispatcher, "dispatch", {
                        before(args) {
                            const event = args[0];
                            if (!event || event.type !== "GUILD_CREATE") return;
                            const guild = event.guild;
                            if (!guild || !guild.id) return;
                            if (!isFresh(guild)) return;
                            apply(guild.id);
                        }
                    });
                } catch (error) {
                    ctx.log("newGuildSettings: cannot patch the dispatcher:", String(error));
                }

                // Your own join request, approved: same action.
                try {
                    let unsubscribe = null;
                    if (typeof dispatcher.subscribe === "function") {
                        unsubscribe = dispatcher.subscribe("GUILD_JOIN_REQUEST_UPDATE", event => {
                            if (!event || event.status !== "APPROVED") return;
                            const users = ctx.webpack.findByProps("getCurrentUser", "getUser");
                            const self = users && users.getCurrentUser ? users.getCurrentUser() : null;
                            if (!self || !event.request || event.request.user_id !== self.id) return;
                            apply(event.guildId);
                        });
                    }
                    cleanupFlux = typeof unsubscribe === "function" ? unsubscribe : null;
                } catch (error) {
                    ctx.log("newGuildSettings: cannot subscribe to join requests:", String(error));
                }

                ctx.log("newGuildSettings ready");
            },
            { interval: 250, timeout: 60_000 }
        );

        // No context menu entry is possible yet, so the console gets one.
        const bridge = (window.RiftCord = window.RiftCord || {});
        bridge.newGuildSettings = { apply };

        ctx.css(
            "newGuildSettings",
            [
                ".riftcord-ngs-notice{position:fixed;right:16px;bottom:16px;z-index:2147483000;",
                "background:#23252b;color:#e6e7ea;border:1px solid #33363d;border-radius:8px;",
                "padding:8px 12px;font:500 13px/1.4 system-ui,sans-serif;",
                "box-shadow:0 4px 16px rgba(0,0,0,.35)}"
            ].join("")
        );

        return () => {
            stopDispatcher();
            if (cleanupFlux) cleanupFlux();
            cleanupFlux = null;
            clearNotice();
            ctx.removeCss("newGuildSettings");
            if (bridge.newGuildSettings) delete bridge.newGuildSettings;
        };
    }
};
