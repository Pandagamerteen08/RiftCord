"use strict";
/*
 * RiftCord port of Vencord's F8Break plugin.
 * Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Press F8 and the page pauses on a breakpoint, so you can walk the call
 * stack in DevTools. Press F8 again, in DevTools or in the page, to continue.
 *
 * Nothing here patches Discord: it is one key listener on the window.
 *
 * Extra, not in Vencord:
 *   * `key` - the key that triggers the pause (default "F8"; any event code
 *     such as "F9" or a single letter such as "g" works)
 *   * `cooldownMs` - ignore a second trigger that comes too soon (0 = off)
 *   * `showHint` - a small on-screen note that names the key, for 1.2 seconds
 */

module.exports = {
    name: "f8break",
    displayName: "F8Break",
    description: "Pauses the client when you press F8, so DevTools opens on that line.",
    authors: ["lewisakura", "RiftCord"],

    start(ctx) {
        const wantedKey = () => String(ctx.option("key", "F8") || "F8").trim() || "F8";
        const cooldownMs = () => {
            const value = Number(ctx.option("cooldownMs", 0));
            if (!Number.isFinite(value)) return 0;
            return Math.min(5_000, Math.max(0, value));
        };
        const showHint = () => !!ctx.option("showHint", false);

        let last = 0;
        let hint = null;
        let hintTimer = null;

        function matches(event) {
            const wanted = wantedKey();
            if (event.code === wanted || event.key === wanted) return true;
            // A single letter can come as key "g" or as code "KeyG".
            if (wanted.length === 1) {
                if ((event.key || "").toLowerCase() === wanted.toLowerCase()) return true;
                if (event.code === "Key" + wanted.toUpperCase()) return true;
            }
            return false;
        }

        function popHint() {
            if (!showHint() || !document.body) return;
            if (!hint) {
                hint = document.createElement("div");
                hint.className = "riftcord-f8break-hint";
                document.body.appendChild(hint);
            }
            hint.textContent = "F8Break: paused on " + wantedKey();
            if (hintTimer) clearTimeout(hintTimer);
            hintTimer = setTimeout(() => {
                hintTimer = null;
                if (hint) {
                    hint.remove();
                    hint = null;
                }
            }, 1200);
        }

        const onKeyDown = event => {
            if (!matches(event)) return;
            if (event.repeat) return;

            const now = Date.now();
            const wait = cooldownMs();
            if (wait > 0 && now - last < wait) return;
            last = now;

            // Only useful with DevTools open. Without it, the statement is a
            // no-op and nothing happens.
            ctx.log("f8break: paused on", wantedKey());
            popHint();
            // eslint-disable-next-line no-debugger
            debugger;
        };

        ctx.css(
            "f8break",
            [
                ".riftcord-f8break-hint{position:fixed;right:12px;bottom:12px;z-index:2147483000;",
                "padding:4px 8px;border-radius:4px;background:#111214;border:1px solid #1f2023;",
                "color:#dbdee1;font:400 12px/16px system-ui,sans-serif;pointer-events:none}"
            ].join("")
        );

        window.addEventListener("keydown", onKeyDown);
        return () => {
            window.removeEventListener("keydown", onKeyDown);
            if (hintTimer) clearTimeout(hintTimer);
            if (hint) hint.remove();
            ctx.removeCss("f8break");
        };
    }
};
