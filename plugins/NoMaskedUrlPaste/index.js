"use strict";
/*
 * RiftCord port of Vencord's NoMaskedUrlPaste plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Discord turns a pasted link into a masked link, [text](link), when text is
 * selected in the chat box. Vencord turns that branch of the paste code off.
 * RiftCord cannot rewrite that code, so it takes the paste first: when the
 * clipboard holds only a link and text is selected, it inserts the plain link
 * itself and stops Discord's masked-link paste.
 *
 * The insert goes through document.execCommand("insertText"), the same call an
 * ordinary typing paste uses, so Discord's editor keeps a valid document. If
 * the call is not supported, the event is left alone and Discord behaves as
 * before.
 */

// Only a bare link is touched. Text with words around a link keeps Discord's
// normal behaviour.
const LINK_ONLY = /^https?:\/\/\S+$/i;

module.exports = {
    name: "noMaskedUrlPaste",
    displayName: "NoMaskedUrlPaste",
    description: "Pasting a link over selected text inserts the bare link, not a masked one.",
    authors: ["CatNoir", "RiftCord"],

    start(ctx) {
        const onPaste = event => {
            const target = event.target;
            if (!target || typeof target.closest !== "function") return;

            // The chat box is a contenteditable, or a textarea in older builds.
            const editor = target.closest('textarea, [contenteditable="true"]');
            if (!editor) return;

            const clipboard = event.clipboardData;
            if (!clipboard) return;

            const text = String(clipboard.getData("text") || "").trim();
            if (!LINK_ONLY.test(text)) return;

            // Vencord changes only the case where a selection is expanded.
            const selection = window.getSelection();
            if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return;

            let inserted = false;
            try {
                inserted = document.execCommand("insertText", false, text);
            } catch {
                inserted = false;
            }

            if (!inserted) {
                // Leave the paste to Discord. The warning names one build
                // problem, not a user mistake.
                ctx.log("noMaskedUrlPaste: insertText is not available, Discord pastes as usual");
                return;
            }

            event.preventDefault();
            event.stopImmediatePropagation();
        };

        document.addEventListener("paste", onPaste, true);
        ctx.log("noMaskedUrlPaste ready");

        return () => document.removeEventListener("paste", onPaste, true);
    }
};
