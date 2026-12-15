"use strict";
// Ported from Vencord's SilentTyping plugin (GPL-3.0-or-later).
//
// Vencord replaces Discord's startTyping function with its own. RiftCord does
// the same on the running module: when silent typing is on, the function sends
// TYPING_START_LOCAL (Discord's own "I am typing, but tell nobody" event)
// instead of the event that reaches the server.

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
        };
    }
};
