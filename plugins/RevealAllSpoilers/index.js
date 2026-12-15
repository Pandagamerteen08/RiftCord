"use strict";
/*
 * RiftCord port of Vencord's RevealAllSpoilers plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord patches Discord's spoiler click handler. RiftCord listens one step
 * earlier, on the document, and clicks the other spoilers itself, so no
 * Discord module has to be found for this plugin to work.
 *
 * RiftCord extras that Vencord does not have:
 *   showToast - a short notice that says how many spoilers were revealed
 *               (default on)
 *   toastMs   - how long the notice stays, 400 to 6000 ms (default 1500)
 */

// Discord keeps the readable part of its class names, so a prefix match keeps
// working when the build adds a hash to the end.
const SPOILER = 'span[class*="spoilerContent"]';
const HIDDEN = '[class*="hidden"]';
const MESSAGES = 'div[class*="messagesWrapper"]';

function isMac() {
    return /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);
}

/** Reveal every hidden spoiler inside one element. Returns how many. */
function revealAllIn(scope) {
    if (!scope) return 0;
    let revealed = 0;
    for (const spoiler of scope.querySelectorAll(SPOILER)) {
        if (!spoiler.matches(HIDDEN)) continue;
        spoiler.click();
        revealed++;
    }
    return revealed;
}

module.exports = {
    name: "revealAllSpoilers",
    displayName: "RevealAllSpoilers",
    description: "Reveals all spoilers in a message with Ctrl-click, or in the chat with Ctrl+Shift-click.",
    authors: ["whqwert"],

    start(ctx) {
        const mac = isMac();

        const toastId = "riftcord-spoiler-toast";
        let toast = null;
        let toastTimer = null;

        const toastMs = () => Math.max(400, Math.min(6000, Number(ctx.option("toastMs", 1500)) || 1500));

        ctx.css(
            "revealAllSpoilers",
            [
                ".riftcord-spoiler-toast{position:fixed;left:50%;bottom:72px;transform:translateX(-50%);",
                "z-index:2147483000;padding:6px 12px;border-radius:8px;background:#111214;",
                "border:1px solid #2b2d31;color:#dbdee1;font:13px/1.4 system-ui,sans-serif;",
                "box-shadow:0 6px 18px rgba(0,0,0,.5);pointer-events:none}"
            ].join("")
        );

        function showToast(count, wholeChat) {
            if (!ctx.option("showToast", true)) return;
            if (!toast) {
                toast = document.createElement("div");
                toast.id = toastId;
                toast.className = "riftcord-spoiler-toast";
                document.body.appendChild(toast);
            }
            toast.textContent =
                "Revealed " +
                count +
                " spoiler" +
                (count === 1 ? "" : "s") +
                (wholeChat ? " in the chat" : " in the message");
            if (toastTimer) clearTimeout(toastTimer);
            toastTimer = setTimeout(() => {
                toastTimer = null;
                if (toast) {
                    toast.remove();
                    toast = null;
                }
            }, toastMs());
        }

        const onClick = event => {
            const { ctrlKey, metaKey, shiftKey, target } = event;
            if (!(mac ? metaKey : ctrlKey)) return;
            if (!target || typeof target.closest !== "function") return;

            const spoiler = target.closest(SPOILER);
            if (!spoiler) return;

            // Without shift: the message this spoiler is in.
            // With shift: the whole chat.
            const scope = shiftKey ? document.querySelector(MESSAGES) : spoiler.parentElement;
            const revealed = revealAllIn(scope);
            if (!revealed) return;

            event.preventDefault();
            event.stopPropagation();
            showToast(revealed, shiftKey);
            ctx.log("revealed", revealed, "spoilers", shiftKey ? "in the chat" : "in the message");
        };

        document.addEventListener("click", onClick, true);
        return () => {
            document.removeEventListener("click", onClick, true);
            if (toastTimer) clearTimeout(toastTimer);
            if (toast) toast.remove();
            toast = null;
            ctx.removeCss("revealAllSpoilers");
        };
    }
};
