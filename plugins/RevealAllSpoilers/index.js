"use strict";
/*
 * RiftCord port of Vencord's RevealAllSpoilers plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord patches Discord's spoiler click handler. RiftCord listens one step
 * earlier, on the document, and clicks the other spoilers itself, so no
 * Discord module has to be found for this plugin to work.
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
            ctx.log("revealed", revealed, "spoilers", shiftKey ? "in the chat" : "in the message");
        };

        document.addEventListener("click", onClick, true);
        return () => document.removeEventListener("click", onClick, true);
    }
};
