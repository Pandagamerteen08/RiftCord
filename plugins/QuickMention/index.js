"use strict";
/*
 * RiftCord port of Vencord's QuickMention plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord adds a "Quick Mention" button to the message popover, which inserts
 * "<@authorId> " into the chat box. RiftCord has no popover API, so it adds a
 * small "@" button to the message itself, and inserts the mention into the
 * chat box with the browser's own text insert call.
 *
 * Vencord checks SEND_MESSAGES before it shows the button. This port does the
 * same when Discord's permission store can be reached.
 *
 * RiftCord extras: buttonLabel, alwaysVisible, trailingSpace and
 * shiftClickCopies options; Shift+click copies "<@id>" to the clipboard
 * instead of inserting it into the chat box.
 */

const SEND_MESSAGES = 1n << 11n;
const ROW = 'li[id^="chat-messages-"]';
const EDITOR = 'div[role="textbox"][contenteditable="true"]';

const CSS = [
    'li[id^="chat-messages-"]{position:relative}',
    ".riftcord-qm{position:absolute;top:2px;right:10px;width:20px;height:20px;",
    "border-radius:4px;display:flex;align-items:center;justify-content:center;",
    "font:700 12px/1 system-ui,sans-serif;color:var(--interactive-text-default,#b5bac1);",
    "background:var(--background-secondary,#2b2d31);opacity:0;cursor:pointer;",
    "user-select:none;transition:opacity .12s ease;z-index:2}",
    "li[id^=\"chat-messages-\"]:hover .riftcord-qm{opacity:.9}",
    ".riftcord-qm:hover{opacity:1!important;color:#fff;background:#5865f2}"
].join("");

/** The author id of a message row, or null. */
function authorIdOf(row) {
    // ThemeAttributes writes this attribute; it is the cheapest way in.
    const withAuthor = row.querySelector("[data-author-id]");
    if (withAuthor) return withAuthor.getAttribute("data-author-id");

    const named = row.querySelector('[id^="message-username-"]');
    if (named && named.id) {
        const match = /(\d{10,})/.exec(named.id.slice("message-username-".length));
        if (match) return match[1];
    }

    // Last resort: the avatar URL carries the user id.
    for (const img of row.querySelectorAll('img[src*="/avatars/"]')) {
        const match = /\/avatars\/(\d{10,})\//.exec(img.getAttribute("src") || "");
        if (match) return match[1];
    }
    return null;
}

/** The channel id of a message row. */
function channelIdOf(row) {
    const item = row.getAttribute("data-list-item-id") || row.id || "";
    const parts = item.split("___");
    return parts.length > 1 ? parts[parts.length - 1] : null;
}

module.exports = {
    name: "quickMention",
    displayName: "QuickMention",
    description: "Adds a small mention button to each message that puts the author's mention in the chat box.",
    authors: ["kemo", "RiftCord"],

    start(ctx) {
        const buttonLabel = String(ctx.option("buttonLabel", "@")) || "@";
        const alwaysVisible = !!ctx.option("alwaysVisible", false);
        const trailingSpace = ctx.option("trailingSpace", true) !== false;
        const shiftClickCopies = !!ctx.option("shiftClickCopies", true);
        let permissions = null;
        let channels = null;
        let copyTimer = null;

        ctx.waitFor(
            () => ctx.webpack.findByProps("can", "canBasicChannel"),
            store => {
                permissions = store;
            },
            { interval: 500 }
        );

        ctx.waitFor(
            () => ctx.webpack.findByProps("getChannel", "getDMFromUserId"),
            store => {
                channels = store;
            },
            { interval: 500 }
        );

        const canSend = channelId => {
            if (!permissions || !channels || !channelId) return true;
            try {
                const channel = channels.getChannel(channelId);
                if (!channel || !channel.guild_id) return true; // DMs need no check here.
                return permissions.can(SEND_MESSAGES, channel);
            } catch {
                return true;
            }
        };

        /** Put "<@id> " where the caret is in the chat box. */
        function insertMention(id) {
            const box = document.querySelector(EDITOR);
            if (!box) {
                ctx.log("quickMention: chat box not found, nothing inserted");
                return false;
            }
            box.focus();

            const selection = window.getSelection();
            if (selection && box.contains(selection.anchorNode)) {
                // Keep the caret where the user left it.
            } else if (selection) {
                const range = document.createRange();
                range.selectNodeContents(box);
                range.collapse(false);
                selection.removeAllRanges();
                selection.addRange(range);
            }

            const text = "<@" + id + ">" + (trailingSpace ? " " : "");
            let ok = false;
            try {
                ok = document.execCommand("insertText", false, text);
            } catch {
                ok = false;
            }
            if (!ok) {
                // Fallback for builds where execCommand is refused.
                box.textContent = (box.textContent || "") + text;
                box.dispatchEvent(new InputEvent("input", { bubbles: true }));
            }
            return true;
        }

        function addButton(row) {
            if (row.querySelector(".riftcord-qm")) return;

            const id = authorIdOf(row);
            if (!id) return;
            if (!canSend(channelIdOf(row))) return;

            const button = document.createElement("div");
            button.className = "riftcord-qm";
            button.textContent = buttonLabel;
            button.title = shiftClickCopies ? "Quick mention (Shift+click copies it)" : "Quick mention";
            button.setAttribute("role", "button");
            button.addEventListener("click", event => {
                event.preventDefault();
                event.stopPropagation();

                // RiftCord extra: Shift+click copies "<@id>" to the clipboard.
                if (event.shiftKey && shiftClickCopies) {
                    const mention = "<@" + id + ">";
                    const done = ok => {
                        button.textContent = ok ? "\u2713" : buttonLabel;
                        if (copyTimer) clearTimeout(copyTimer);
                        copyTimer = setTimeout(() => {
                            copyTimer = null;
                            button.textContent = buttonLabel;
                        }, 900);
                    };
                    try {
                        if (navigator.clipboard && navigator.clipboard.writeText) {
                            navigator.clipboard.writeText(mention).then(
                                () => done(true),
                                () => {
                                    if (insertMention(id)) ctx.log("quickMention inserted mention for", id);
                                }
                            );
                            return;
                        }
                    } catch (error) {
                        ctx.log("quickMention: clipboard failed:", String(error));
                    }
                }

                if (insertMention(id)) ctx.log("quickMention inserted mention for", id);
            });

            row.appendChild(button);
        }

        const scanTarget = node => {
            if (!node || node.nodeType !== 1) return;
            if (node.matches && node.matches(ROW)) addButton(node);
            if (node.querySelectorAll) {
                for (const row of node.querySelectorAll(ROW)) addButton(row);
            }
        };

        ctx.css(
            "quickMention",
            CSS + (alwaysVisible ? ".riftcord-qm{opacity:.55}" : "")
        );

        const observer = new MutationObserver(records => {
            for (const record of records) {
                for (const node of record.addedNodes) scanTarget(node);
            }
        });
        observer.observe(document.documentElement, { childList: true, subtree: true });

        // A scan of what is already drawn, for a channel that was open on start.
        for (const row of document.querySelectorAll(ROW)) addButton(row);

        return () => {
            observer.disconnect();
            if (copyTimer) clearTimeout(copyTimer);
            for (const button of document.querySelectorAll(".riftcord-qm")) button.remove();
            ctx.removeCss("quickMention");
        };
    }
};
