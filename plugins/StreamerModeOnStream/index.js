"use strict";
// Port of Vencord's streamerModeOnStream (GPL-3.0-or-later).
//
// When you start a stream in Discord, this turns streamer mode on; when the
// stream ends, it turns streamer mode off again. Vencord listens on the Flux
// events STREAM_CREATE and STREAM_DELETE. RiftCord watches the same events on
// the dispatcher it already reaches.

const WATCHED = new Set(["STREAM_CREATE", "STREAM_DELETE"]);

module.exports = {
    name: "streamerModeOnStream",
    displayName: "StreamerModeOnStream",
    description: "Turns streamer mode on while you stream in Discord, and off when the stream ends.",
    authors: ["IcedMarina", "RiftCord"],

    start(ctx) {
        let dispatcher = null;
        let users = null;

        function myId() {
            if (!users) users = ctx.webpack.findByProps("getCurrentUser", "getUser");
            try {
                const user = users && users.getCurrentUser();
                return user ? user.id : null;
            } catch {
                return null;
            }
        }

        function setStreamerMode(value) {
            try {
                dispatcher.dispatch({ type: "STREAMER_MODE_UPDATE", key: "enabled", value });
                ctx.log("streamerModeOnStream: streamer mode", value ? "on" : "off");
            } catch (error) {
                ctx.log("streamerModeOnStream: cannot set streamer mode:", String(error));
            }
        }

        const cancelWait = ctx.waitFor(
            () => ctx.webpack.findByProps("dispatch", "subscribe", "register"),
            module => {
                dispatcher = module;

                try {
                    ctx.patch(dispatcher, "dispatch", {
                        before(args) {
                            const event = args[0];
                            if (!event || !WATCHED.has(event.type)) return;

                            // The key ends with the id of the user who streams, so
                            // someone else's stream does not change your setting.
                            const key = String(event.streamKey || "");
                            const id = myId();
                            if (!id || !key.endsWith(id)) return;

                            setStreamerMode(event.type === "STREAM_CREATE");
                        }
                    });
                } catch (error) {
                    ctx.log("streamerModeOnStream: cannot patch the dispatcher:", String(error));
                }
            },
            { interval: 300, onTimeout: () => ctx.log("streamerModeOnStream: dispatcher not found, plugin off") }
        );

        return () => {
            cancelWait();
            dispatcher = null;
            users = null;
        };
    }
};
