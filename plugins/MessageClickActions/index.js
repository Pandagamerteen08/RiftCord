"use strict";
// Port of Vencord's MessageClickActions (GPL-3.0-or-later).
// Delete with Backspace + click, edit or reply with a double click.
// Vencord hooks Discord's message click; RiftCord listens on the document and
// reads the message from Discord's stores.
//
// RiftCord extras beyond Vencord:
//  - `ignoreBots` (false): leave bot messages alone.
//  - `confirmDelete` (false): ask before Backspace + click deletes a message.
//  - `altClickCopy` (true): Alt + click a message copies its text and links.

const ROW = 'li[id^="chat-messages-"]';
const SEND_MESSAGES = 2048n;
const MANAGE_MESSAGES = 8192n;

/** chat-messages-<channel>-<message> -> { channelId, messageId } */
function rowIds(row) {
    const match = /^chat-messages-(\d+)-(\d+)$/.exec(row.id || "");
    return match ? { channelId: match[1], messageId: match[2] } : null;
}

module.exports = {
    name: "messageClickActions",
    displayName: "MessageClickActions",
    description: "Hold Backspace and click to delete a message. Double click to edit or reply.",
    authors: ["Vendicated and Vencord contributors", "RiftCord"],

    start(ctx) {
        const deleteOnClick = () => !!ctx.option("enableDeleteOnClick", true);
        const doubleEdit = () => !!ctx.option("enableDoubleClickToEdit", true);
        const doubleReply = () => !!ctx.option("enableDoubleClickToReply", true);
        const needsModifier = () => !!ctx.option("requireModifier", false);
        const ignoreBots = () => !!ctx.option("ignoreBots", false);
        const confirmDelete = () => !!ctx.option("confirmDelete", false);
        const altClickCopy = () => !!ctx.option("altClickCopy", true);

        function copyText(text) {
            try {
                if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
                    const result = navigator.clipboard.writeText(text);
                    if (result && typeof result.then === "function") {
                        result.then(
                            () => ctx.log("messageClickActions: copied the message text"),
                            () => ctx.log("messageClickActions: copy failed")
                        );
                    }
                    return;
                }
            } catch {
                // Fall through to the log line.
            }
            ctx.log("messageClickActions: clipboard not available; text:", text.slice(0, 200));
        }

        let backspace = false;
        let stores = null;
        let warned = false;

        function api() {
            if (stores) return stores;
            stores = {
                actions: ctx.webpack.findByProps("deleteMessage", "startEditMessage") || null,
                editStore: ctx.webpack.findByProps("isEditing", "isEditingAny") || null,
                messages: ctx.webpack.findByProps("getMessage", "getMessages") || null,
                channels: ctx.webpack.findByProps("getChannel", "getChannels") || null,
                users: ctx.webpack.findByProps("getCurrentUser", "getUser") || null,
                perms: ctx.webpack.findByProps("can", "canBasicChannel") || null,
                flux: ctx.webpack.findByProps("dispatch", "subscribe") || null
            };
            return stores;
        }

        function myId() {
            try {
                const user = api().users && api().users.getCurrentUser();
                return user ? user.id : null;
            } catch {
                return null;
            }
        }

        function can(bit, channel) {
            const { perms } = api();
            if (!channel || !channel.guild_id) return true;
            if (!perms || typeof perms.can !== "function") return true;
            try {
                return !!perms.can(bit, channel);
            } catch {
                return true;
            }
        }

        const onKeyDown = event => {
            if (event.key === "Backspace") backspace = true;
        };
        const onKeyUp = event => {
            if (event.key === "Backspace") backspace = false;
        };
        const onBlur = () => {
            backspace = false;
        };

        const onClick = event => {
            if (event.button !== 0) return;
            const target = event.target;
            if (!target || typeof target.closest !== "function") return;
            if (target.closest("input, textarea, [role=textbox], a[href], video")) return;

            const row = target.closest(ROW);
            if (!row) return;
            const ids = rowIds(row);
            if (!ids) return;

            const { actions, editStore, messages, channels, flux } = api();
            if (!actions || !messages || !channels) {
                if (!warned) {
                    warned = true;
                    ctx.log("messageClickActions: Discord message modules not found, plugin idle");
                }
                return;
            }

            let message;
            let channel;
            try {
                message = messages.getMessage(ids.channelId, ids.messageId);
                channel = channels.getChannel(ids.channelId);
            } catch {
                return;
            }
            if (!message || !channel) return;

            const me = myId();
            const isMe = !!(message.author && message.author.id === me);

            if (ignoreBots() && message.author && message.author.bot) return;

            // Alt + click: copy the text and any attachment links.
            if (event.altKey && altClickCopy()) {
                const links = (message.attachments || []).map(a => a && a.url).filter(Boolean);
                const text = (message.content || "") + (links.length ? "\n" + links.join("\n") : "");
                if (!text.trim()) return;
                event.preventDefault();
                event.stopPropagation();
                copyText(text);
                return;
            }

            if (backspace) {
                if (!deleteOnClick()) return;
                if (!isMe && !can(MANAGE_MESSAGES, channel)) return;
                if (message.deleted) return;
                if (confirmDelete()) {
                    try {
                        if (typeof window.confirm === "function" && !window.confirm("Delete this message?")) return;
                    } catch {
                        // No dialog available: go on and delete.
                    }
                }
                event.preventDefault();
                event.stopPropagation();
                try {
                    actions.deleteMessage(channel.id, message.id);
                } catch (error) {
                    ctx.log("messageClickActions: delete failed:", String(error));
                }
                return;
            }

            if (event.detail < 2) return;
            if (needsModifier() && !event.ctrlKey && !event.shiftKey) return;
            if (!can(SEND_MESSAGES, channel)) return;
            if (message.deleted) return;

            if (isMe) {
                if (!doubleEdit() || !message.content) return;
                try {
                    if (editStore && editStore.isEditing && editStore.isEditing(channel.id, message.id)) return;
                } catch {
                    // A missing edit store only means no duplicate check.
                }
                event.preventDefault();
                event.stopPropagation();
                try {
                    actions.startEditMessage(channel.id, message.id, message.content);
                } catch (error) {
                    ctx.log("messageClickActions: edit failed:", String(error));
                }
                return;
            }

            if (!doubleReply() || !flux) return;
            const isShift = event.shiftKey && !needsModifier();
            event.preventDefault();
            event.stopPropagation();
            flux.dispatch({
                type: "CREATE_PENDING_REPLY",
                channel,
                message,
                shouldMention: !isShift,
                showMentionToggle: channel.guild_id !== null
            });
        };

        document.addEventListener("keydown", onKeyDown);
        document.addEventListener("keyup", onKeyUp);
        window.addEventListener("blur", onBlur);
        document.addEventListener("click", onClick, true);

        return () => {
            document.removeEventListener("keydown", onKeyDown);
            document.removeEventListener("keyup", onKeyUp);
            window.removeEventListener("blur", onBlur);
            document.removeEventListener("click", onClick, true);
        };
    }
};
