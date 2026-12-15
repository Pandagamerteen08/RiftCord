"use strict";
// Ported from Vencord's SilentTyping plugin (GPL-3.0-or-later).
//
// Vencord replaces Discord's startTyping function with its own. RiftCord does
// the same on the running module: when silent typing is on, the function sends
// TYPING_START_LOCAL (Discord's own "I am typing, but tell nobody" event)
// instead of the event that reaches the server.
//
// RiftCord extras: `showBadge` and `badgeText` options for a small "typing
// silently" chip that fades after a few seconds, and `logEach` to log every
// blocked typing call.

module.exports = {
    name: "silentTyping",
    displayName: "SilentTyping",
    description: "Discord never tells other people that you are typing.",
    authors: ["Ven, Rini, ImBanana and Vencord contributors", "RiftCord port"],

    start(ctx) {
        const idList = key => {
            const value = ctx.option(key, "");
            if (Array.isArray(value)) return value.map(String);
            return String(value || "").split(/[\s,]+/).filter(Boolean);
        };

        const silentFor = channelId => {
            if (!ctx.option("isEnabled", true)) return false;
            return !idList("showTypingIn").includes(channelId);
        };

        const showBadge = !!ctx.option("showBadge", true);
        const badgeText = String(ctx.option("badgeText", "typing silently"));
        const logEach = !!ctx.option("logEach", false);

        let badge = null;
        let badgeTimer = null;
        let silentCount = 0;

        ctx.css(
            "silentTyping",
            [
                "#riftcord-silent-badge{position:fixed;right:18px;bottom:84px;z-index:2147483000;",
                "padding:2px 8px;border-radius:10px;font:600 11px/16px system-ui,sans-serif;",
                "color:#fff;background:rgba(88,101,242,.9);pointer-events:none}"
            ].join("")
        );

        function hideBadge() {
            if (badgeTimer) {
                clearTimeout(badgeTimer);
                badgeTimer = null;
            }
            if (badge) badge.remove();
            badge = null;
        }

        function showBadgeNow() {
            if (!showBadge) return;
            if (!badge) {
                badge = document.createElement("div");
                badge.id = "riftcord-silent-badge";
                badge.textContent = badgeText;
                (document.body || document.documentElement).appendChild(badge);
            }
            if (badgeTimer) clearTimeout(badgeTimer);
            badgeTimer = setTimeout(hideBadge, 2500);
        }

        const stop = ctx.waitFor(
            () => {
                const typing = ctx.webpack.find(
                    exports =>
                        exports &&
                        typeof exports.startTyping === "function" &&
                        (typeof exports.stopTyping === "function" || typeof exports.stop === "function")
                );
                if (!typing) return null;
                const dispatcher = ctx.webpack.findByProps("dispatch", "subscribe", "register");
                return dispatcher ? { typing, dispatcher } : null;
            },
            ({ typing, dispatcher }) => {
                try {
                    ctx.patch(typing, "startTyping", {
                        before(args) {
                            const channelId = args[0];
                            if (!channelId || !silentFor(channelId)) return;

                            // Discord never announces this one to the server.
                            dispatcher.dispatch({ type: "TYPING_START_LOCAL", channelId });
                            silentCount++;
                            if (logEach) ctx.log("silentTyping: blocked a typing call in", channelId);
                            showBadgeNow();
                            return true;
                        }
                    });
                    ctx.log("silentTyping ready");
                } catch (error) {
                    ctx.log("silentTyping: cannot patch startTyping:", String(error));
                }
            },
            { interval: 250 }
        );

        return () => {
            stop();
            hideBadge();
            ctx.removeCss("silentTyping");
        };
    }
};
