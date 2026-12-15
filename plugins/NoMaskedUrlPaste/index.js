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
 * Extra over Vencord:
 *   - `stripQuery` (off): drop the ?query part before the link is inserted.
 *   - `showNotice` (on): a small hint names what was inserted.
 *   - `shiftBypasses` (on): hold Shift while pasting to leave Discord's own
 *     masked-link paste alone.
 */

// Only a bare link is touched. Text with words around a link keeps Discord's
// normal behaviour.
const LINK_ONLY = /^https?:\/\/\S+$/i;
const NOTICE_CSS = [
    ".riftcord-nomasked-notice{position:fixed;left:50%;bottom:72px;",
    "transform:translateX(-50%);z-index:2147483000;background:#23252b;",
    "color:#e6e7ea;border:1px solid #33363d;border-radius:6px;padding:4px 10px;",
    "font:600 12px/1.4 system-ui,sans-serif;pointer-events:none}"
].join("");

module.exports = {
    name: "noMaskedUrlPaste",
    displayName: "NoMaskedUrlPaste",
    description: "Pasting a link over selected text inserts the bare link, not a masked one.",
    authors: ["CatNoir", "RiftCord"],

    start(ctx) {
        const stripQuery = () => !!ctx.option("stripQuery", false);
        const showNotice = () => !!ctx.option("showNotice", true);
        const shiftBypasses = () => !!ctx.option("shiftBypasses", true);

        let notice = null;
        let noticeTimer = null;

        const clearNotice = () => {
            if (noticeTimer) {
                clearTimeout(noticeTimer);
                noticeTimer = null;
            }
            if (notice) {
                notice.remove();
                notice = null;
            }
        };

        const showHint = text => {
            if (!showNotice()) return;
            clearNotice();
            notice = document.createElement("div");
            notice.className = "riftcord-nomasked-notice";
            notice.textContent = text;
            (document.body || document.documentElement).appendChild(notice);
            noticeTimer = setTimeout(clearNotice, 1400);
        };

        const onPaste = event => {
            const target = event.target;
            if (!target || typeof target.closest !== "function") return;

            // The chat box is a contenteditable, or a textarea in older builds.
            const editor = target.closest('textarea, [contenteditable="true"]');
            if (!editor) return;

            // Shift lets Discord paste its own way.
            if (shiftBypasses() && event.shiftKey) return;

            const clipboard = event.clipboardData;
            if (!clipboard) return;

            let text = String(clipboard.getData("text") || "").trim();
            if (!LINK_ONLY.test(text)) return;

            // Vencord changes only the case where a selection is expanded.
            const selection = window.getSelection();
            if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return;

            if (stripQuery()) {
                text = text.replace(/^([^?#]*)[?#].*$/, "$1");
            }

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
            showHint("Bare link inserted");
        };

        ctx.css("noMaskedUrlPaste", NOTICE_CSS);
        document.addEventListener("paste", onPaste, true);
        ctx.log("noMaskedUrlPaste ready");

        return () => {
            document.removeEventListener("paste", onPaste, true);
            clearNotice();
            ctx.removeCss("noMaskedUrlPaste");
        };
    }
};
