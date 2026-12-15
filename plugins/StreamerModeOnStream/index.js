"use strict";
// Port of Vencord's streamerModeOnStream (GPL-3.0-or-later).
//
// When you start a stream in Discord, this turns streamer mode on; when the
// stream ends, it turns streamer mode off again. Vencord listens on the Flux
// events STREAM_CREATE and STREAM_DELETE. RiftCord watches the same events on
// the dispatcher it already reaches.
//
// RiftCord extras: delayMs, keepOnAfterStream, logEachChange and showToast
// options, and a short on-screen note when showToast is on.

const WATCHED = new Set(["STREAM_CREATE", "STREAM_DELETE"]);
const TOAST_ID = "riftcord-streamer-toast";
const CSS_ID = "streamerModeOnStream";

module.exports = {
    name: "streamerModeOnStream",
    displayName: "StreamerModeOnStream",
    description: "Turns streamer mode on while you stream in Discord, and off when the stream ends.",
    authors: ["IcedMarina", "RiftCord"],

    start(ctx) {
        let dispatcher = null;
        let users = null;
        const timers = new Set();
        let toastNode = null;

        function myId() {
            if (!users) users = ctx.webpack.findByProps("getCurrentUser", "getUser");
            try {
                const user = users && users.getCurrentUser();
                return user ? user.id : null;
            } catch {
                return null;
            }
        }

        function schedule(fn, ms) {
            const timer = setTimeout(() => {
                timers.delete(timer);
                fn();
            }, ms);
            timers.add(timer);
        }

        function showToast(text) {
            try {
                if (!toastNode) {
                    ctx.css(
                        CSS_ID,
                        [
                            "#" + TOAST_ID + "{position:fixed;bottom:18px;right:18px;z-index:2147483002;",
                            "background:#2b2d31;color:#dbdee1;border:1px solid #4e5058;border-radius:8px;",
                            "padding:8px 12px;font:500 13px/1.4 system-ui,sans-serif;",
                            "box-shadow:0 4px 14px rgba(0,0,0,.4)}"
                        ].join("")
                    );
                    toastNode = document.createElement("div");
                    toastNode.id = TOAST_ID;
                    (document.body || document.documentElement).appendChild(toastNode);
                }
                toastNode.textContent = text;
                toastNode.style.display = "block";
                schedule(() => {
                    if (toastNode) toastNode.style.display = "none";
                }, 2200);
            } catch (error) {
                ctx.log("streamerModeOnStream: cannot show the note:", String(error));
            }
        }

        function setStreamerMode(value) {
            try {
                dispatcher.dispatch({ type: "STREAMER_MODE_UPDATE", key: "enabled", value });
                if (ctx.option("logEachChange", true) !== false) {
                    ctx.log("streamerModeOnStream: streamer mode", value ? "on" : "off");
                }
                if (ctx.option("showToast", false) === true) {
                    showToast("Streamer mode " + (value ? "on" : "off"));
                }
            } catch (error) {
                ctx.log("streamerModeOnStream: cannot set streamer mode:", String(error));
            }
        }

        function apply(value) {
            const delay = Math.max(0, Math.min(5000, Number(ctx.option("delayMs", 0)) || 0));
            if (delay > 0) schedule(() => setStreamerMode(value), delay);
            else setStreamerMode(value);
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
                            if (event.type === "STREAM_DELETE" && ctx.option("keepOnAfterStream", false) === true) {
                                return;
                            }

                            // The key ends with the id of the user who streams, so
                            // someone else's stream does not change your setting.
                            const key = String(event.streamKey || "");
                            const id = myId();
                            if (!id || !key.endsWith(id)) return;

                            apply(event.type === "STREAM_CREATE");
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
            for (const timer of timers) clearTimeout(timer);
            timers.clear();
            if (toastNode) {
                toastNode.remove();
                toastNode = null;
            }
            ctx.removeCss(CSS_ID);
            dispatcher = null;
            users = null;
        };
    }
};
