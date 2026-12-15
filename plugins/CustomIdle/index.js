"use strict";
/*
 * RiftCord port of Vencord's CustomIdle plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord rewrites the constant that decides when Discord goes idle. RiftCord
 * cannot rewrite code, so it watches the IDLE event on Discord's dispatcher:
 * an idle that comes too early is dropped, and coming back from idle can be
 * held until you say so.
 */

const NOTICE_ID = "riftcord-idle-notice";

module.exports = {
    name: "customIdle",
    displayName: "CustomIdle",
    description: "Sets the idle delay, or turns auto-idle off, and can hold you in idle until you press a button.",
    authors: ["newwares", "RiftCord"],

    start(ctx) {
        const timeoutMinutes = Number(ctx.option("idleTimeout", 10));
        const timeoutMs = timeoutMinutes === 0 ? Infinity : timeoutMinutes * 60_000;
        const remainInIdle = ctx.option("remainInIdle", true) !== false;

        let lastActivity = Date.now();
        let notice = null;

        if (timeoutMinutes === 0) {
            ctx.log("customIdle: auto-idle off");
        } else {
            ctx.log("customIdle: idle after", timeoutMinutes, "minutes");
        }

        ctx.css(
            "customIdle",
            [
                "#" + NOTICE_ID + "{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);",
                "z-index:2147483000;display:flex;gap:10px;align-items:center;",
                "background:#111214;border:1px solid #2b2d31;border-radius:8px;",
                "box-shadow:0 8px 24px rgba(0,0,0,.45);padding:10px 12px;",
                "font:400 13px/18px system-ui,sans-serif;color:#dbdee1}",
                "#" + NOTICE_ID + " button{border:0;border-radius:4px;padding:6px 10px;",
                "font:500 13px system-ui,sans-serif;cursor:pointer;background:#5865f2;color:#fff}",
                "#" + NOTICE_ID + " button.plain{background:#2b2d31;color:#dbdee1}"
            ].join("")
        );

        function goOnline() {
            try {
                const dispatcher = ctx.webpack.findByProps("dispatch", "subscribe", "register");
                dispatcher.dispatch({ type: "IDLE", idle: false });
            } catch (error) {
                ctx.log("customIdle: cannot leave idle:", String(error));
            }
        }

        function hideNotice() {
            if (notice) {
                notice.remove();
                notice = null;
            }
        }

        function showNotice() {
            if (notice && notice.isConnected) return;

            notice = document.createElement("div");
            notice.id = NOTICE_ID;

            const text = document.createElement("div");
            text.textContent = "Welcome back! Go online when you are ready.";

            const online = document.createElement("button");
            online.textContent = "Go online";
            online.addEventListener("click", () => {
                hideNotice();
                goOnline();
            });

            const stay = document.createElement("button");
            stay.className = "plain";
            stay.textContent = "Stay idle";
            stay.addEventListener("click", hideNotice);

            notice.append(text, online, stay);
            document.body.appendChild(notice);
        }

        const activity = () => {
            lastActivity = Date.now();
        };
        for (const type of ["mousemove", "keydown", "mousedown", "touchstart", "wheel"]) {
            window.addEventListener(type, activity, { passive: true, capture: true });
        }

        const stopDispatcher = ctx.waitFor(
            () => ctx.webpack.findByProps("dispatch", "subscribe", "register"),
            dispatcher => {
                try {
                    ctx.patch(dispatcher, "dispatch", {
                        before(args) {
                            const event = args[0];
                            if (!event || event.type !== "IDLE") return;

                            if (event.idle) {
                                // Too early: drop it. Infinity means never.
                                if (Date.now() - lastActivity < timeoutMs) return true;
                                return;
                            }

                            // Coming back from idle.
                            if (!remainInIdle) return;
                            lastActivity = Date.now();
                            if (document.body) showNotice();
                            ctx.log("customIdle: stayed idle until the button is pressed");
                            return true;
                        }
                    });
                } catch (error) {
                    ctx.log("customIdle: cannot patch the dispatcher:", String(error));
                }
            },
            { interval: 500 }
        );

        return () => {
            stopDispatcher();
            for (const type of ["mousemove", "keydown", "mousedown", "touchstart", "wheel"]) {
                window.removeEventListener(type, activity, { capture: true });
            }
            hideNotice();
            ctx.removeCss("customIdle");
        };
    }
};
