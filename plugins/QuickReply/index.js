"use strict";
/*
 * RiftCord port of Vencord's QuickReply plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Ctrl+Up / Ctrl+Down steps through the messages of the open channel and opens
 * the reply bar. Ctrl+Shift+Up / Ctrl+Shift+Down does the same to edit your own
 * messages. Vencord hooks Discord's reply and edit actions; RiftCord sends the
 * same actions through Discord's own dispatcher.
 *
 * RiftCord extras: wrapAround (keep stepping from the first message back to
 * the last), showHint and hintMs (a small chip that names who you are replying
 * to, or that you are editing a message).
 */

const EPHEMERAL = 1 << 6;
const SEND_MESSAGES = 1 << 11;
// Message types Discord lets you reply to: DEFAULT, REPLY, CHAT_INPUT_COMMAND.
const REPLYABLE = new Set([0, 19, 20]);

module.exports = {
    name: "quickReply",
    displayName: "QuickReply",
    description: "Reply with Ctrl+Up/Down, edit your own messages with Ctrl+Shift+Up/Down.",
    authors: ["fawn", "Ven", "pylix"],

    start(ctx) {
        const isMac = /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);
        const wrapAround = !!ctx.option("wrapAround", false);
        const showHint = !!ctx.option("showHint", false);
        const rawHintMs = Number(ctx.option("hintMs", 1500));
        const hintMs = Number.isFinite(rawHintMs) ? Math.min(10_000, Math.max(300, rawHintMs)) : 1500;
        let mods = null;
        let replyingId = null;
        let editingId = null;
        let hintNode = null;
        let hintTimer = null;

        ctx.css(
            "quickReplyHint",
            ".riftcord-qr-hint{position:fixed;left:50%;bottom:96px;transform:translateX(-50%);" +
                "z-index:2147483000;padding:6px 10px;border-radius:6px;background:#111214;color:#f2f3f5;" +
                "font:500 12px/1.2 system-ui,sans-serif;box-shadow:0 4px 12px rgba(0,0,0,.35);pointer-events:none}"
        );

        function hideHint() {
            if (hintTimer) {
                clearTimeout(hintTimer);
                hintTimer = null;
            }
            if (hintNode) {
                hintNode.remove();
                hintNode = null;
            }
        }

        /** RiftCord extra: a small chip that says what QuickReply just picked. */
        function showStepHint(text) {
            if (!showHint || typeof document === "undefined") return;
            hideHint();
            hintNode = document.createElement("div");
            hintNode.className = "riftcord-qr-hint";
            hintNode.textContent = text;
            (document.body || document.documentElement).appendChild(hintNode);
            hintTimer = setTimeout(() => {
                hintTimer = null;
                if (hintNode) {
                    hintNode.remove();
                    hintNode = null;
                }
            }, hintMs);
        }

        function readSettings() {
            try {
                const file = ctx.path.join(ctx.dataDir, "settings", "settings.json");
                return JSON.parse(ctx.fs.readFileSync(file, "utf8")) || { plugins: {} };
            } catch {
                return { plugins: {} };
            }
        }

        function noReplyMentionOn() {
            const plugins = readSettings().plugins || {};
            return !!(plugins.noReplyMention && plugins.noReplyMention.enabled);
        }

        function findModules() {
            const wp = ctx.webpack;
            return {
                messageStore: wp.findByProps("getMessage", "getMessages"),
                channelStore: wp.findByProps("getChannel", "getChannels"),
                users: wp.findByProps("getCurrentUser", "getUser"),
                selected: wp.findByProps("getChannelId", "getLastSelectedChannelId"),
                dispatcher: wp.findByProps("dispatch", "subscribe", "register"),
                relationships: wp.findByProps("isBlockedOrIgnored", "isBlocked") || null,
                permissions: wp.findByProps("can", "canBasicChannel") || null,
                actions: wp.findByProps("jumpToMessage", "sendMessage") || null,
                component: wp.findByProps("dispatchToLastSubscribed") || null
            };
        }

        const ready = found =>
            found.messageStore && found.channelStore && found.users && found.selected && found.dispatcher;

        const meId = () => {
            try {
                const user = mods.users.getCurrentUser();
                return user ? user.id : null;
            } catch {
                return null;
            }
        };

        function canSend(channel) {
            if (!channel || !channel.guild_id) return true;
            if (!mods.permissions?.can) return true;
            try {
                return !!mods.permissions.can(SEND_MESSAGES, channel);
            } catch {
                return true;
            }
        }

        function jumpIfOffScreen(channelId, messageId) {
            const element = document.getElementById("message-content-" + messageId);
            if (!element) return;
            const height = Math.max(document.documentElement.clientHeight, window.innerHeight);
            const rect = element.getBoundingClientRect();
            const offScreen = rect.bottom < 150 || rect.top - height >= -150;
            if (!offScreen) return;
            try {
                mods.actions?.jumpToMessage({
                    channelId,
                    messageId,
                    flash: false,
                    jumpType: "INSTANT"
                });
            } catch {
                element.scrollIntoView({ block: "center" });
            }
        }

        function messageList() {
            const channelId = mods.selected.getChannelId();
            const collection = mods.messageStore.getMessages(channelId);
            if (Array.isArray(collection)) return collection;
            if (collection && Array.isArray(collection._array)) return collection._array;
            if (collection && typeof collection.toArray === "function") return collection.toArray();
            return [];
        }

        function getNextMessage(isUp, isReply) {
            const ignoreBlocked = !!ctx.option("ignoreBlockedAndIgnored", true);
            const me = meId();
            const messages = messageList().filter(message => {
                if (!message || message.deleted) return false;
                if (!isReply && (!message.author || message.author.id !== me)) return false;
                if (!REPLYABLE.has(message.type)) return false;
                if (typeof message.flags === "number" && (message.flags & EPHEMERAL) === EPHEMERAL) return false;
                if (ignoreBlocked && mods.relationships?.isBlockedOrIgnored) {
                    try {
                        if (mods.relationships.isBlockedOrIgnored(message.author.id)) return false;
                    } catch {
                        // The relationship store can be empty right after start.
                    }
                }
                return true;
            });

            if (messages.length === 0) return null;

            const step = id => {
                if (id === null || id === undefined) return messages[messages.length - 1];
                const index = messages.findIndex(message => message.id === id);
                if (index === -1) return messages[messages.length - 1];
                let next = isUp ? index - 1 : index + 1;
                if (next < 0 || next >= messages.length) {
                    if (!wrapAround) return null;
                    next = (next + messages.length) % messages.length;
                }
                return messages[next] || null;
            };

            if (isReply) {
                const message = step(replyingId);
                replyingId = message ? message.id : null;
                return message;
            }
            const message = step(editingId);
            editingId = message ? message.id : null;
            return message;
        }

        function shouldMention() {
            const mode = Number(ctx.option("shouldMention", 2));
            if (mode === 0) return false;
            if (mode === 2) return !noReplyMentionOn();
            return true;
        }

        function nextReply(isUp) {
            const channel = mods.channelStore.getChannel(mods.selected.getChannelId());
            if (!canSend(channel)) return;

            const message = getNextMessage(isUp, true);
            if (!message) {
                replyingId = null;
                mods.dispatcher.dispatch({
                    type: "DELETE_PENDING_REPLY",
                    channelId: mods.selected.getChannelId()
                });
                showStepHint("QuickReply: no more messages to reply to");
                return;
            }

            const target = mods.channelStore.getChannel(message.channel_id) || channel;
            mods.dispatcher.dispatch({
                type: "CREATE_PENDING_REPLY",
                channel: target,
                message,
                shouldMention: shouldMention(),
                showMentionToggle: !!target.guild_id && message.author.id !== meId(),
                _isQuickReply: true
            });

            try {
                mods.component?.dispatchToLastSubscribed("TEXTAREA_FOCUS");
            } catch {
                // Focus is a nicety; the reply bar is already open.
            }
            jumpIfOffScreen(target.id, message.id);
            const author = message.author || {};
            showStepHint("QuickReply: replying to " + (author.globalName || author.username || "a message"));
        }

        function nextEdit(isUp) {
            const channel = mods.channelStore.getChannel(mods.selected.getChannelId());
            if (!canSend(channel)) return;

            const message = getNextMessage(isUp, false);
            if (!message) {
                editingId = null;
                mods.dispatcher.dispatch({
                    type: "MESSAGE_END_EDIT",
                    channelId: mods.selected.getChannelId()
                });
                return;
            }

            mods.dispatcher.dispatch({
                type: "MESSAGE_START_EDIT",
                channelId: message.channel_id,
                messageId: message.id,
                content: message.content,
                _isQuickEdit: true
            });
            jumpIfOffScreen(message.channel_id, message.id);
            showStepHint("QuickReply: editing your message");
        }

        const onKeydown = event => {
            if (!mods) return;
            const ctrl = isMac ? event.metaKey : event.ctrlKey;
            const other = event.altKey || (!isMac && event.metaKey);
            if (!ctrl || other) return;

            const up = event.key === "ArrowUp";
            if (!up && event.key !== "ArrowDown") return;

            event.preventDefault();
            event.stopPropagation();
            try {
                if (event.shiftKey) nextEdit(up);
                else nextReply(up);
            } catch (error) {
                ctx.log("quickReply failed:", String(error));
            }
        };

        // Follow the reply and edit state Discord itself keeps, the same way
        // Vencord's flux handlers do.
        const stopLookup = ctx.waitFor(
            () => {
                const found = findModules();
                return ready(found) ? found : null;
            },
            found => {
                mods = found;
                try {
                    ctx.patch(found.dispatcher, "dispatch", {
                        before(args) {
                            const event = args[0];
                            if (!event || typeof event.type !== "string") return;
                            if (event.type === "DELETE_PENDING_REPLY" || event.type === "CHANNEL_SELECT") {
                                replyingId = null;
                                editingId = null;
                            } else if (event.type === "MESSAGE_END_EDIT") {
                                editingId = null;
                            } else if (event.type === "MESSAGE_START_EDIT" && !event._isQuickEdit) {
                                editingId = event.messageId;
                            } else if (event.type === "CREATE_PENDING_REPLY" && !event._isQuickReply) {
                                replyingId = event.message ? event.message.id : null;
                            }
                        }
                    });
                } catch (error) {
                    ctx.log("quickReply: cannot watch the dispatcher:", String(error));
                }

                document.addEventListener("keydown", onKeydown, true);
                ctx.log("quickReply ready");
            },
            { interval: 250, timeout: 60_000, onTimeout: () => ctx.log("quickReply: Discord stores not found, plugin stays off") }
        );

        return () => {
            stopLookup();
            document.removeEventListener("keydown", onKeydown, true);
            hideHint();
            ctx.removeCss("quickReplyHint");
        };
    }
};
