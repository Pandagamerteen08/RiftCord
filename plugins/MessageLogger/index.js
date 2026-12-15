"use strict";
// Ported from Vencord's MessageLogger plugin (GPL-3.0-or-later). RiftCord is
// GPL-3.0-or-later too, so the licence matches.
//
// What Vencord does: it rewrites Discord's MessageStore functions with regular
// expressions, so a deleted message stays in the store cache with deleted=true,
// and old edit text stays in an editHistory list.
//
// What RiftCord does: it listens on Discord's Flux dispatcher before the store
// runs, keeps a copy of the message and of the old text, then puts the copy back
// into the channel's message list. CSS then colours the row. No Discord source
// is rewritten, and every step is undone when the plugin stops.

const MAX_PER_CHANNEL = 100;
const EPHEMERAL = 64;

module.exports = {
    name: "messageLogger",
    displayName: "MessageLogger",
    description: "Keeps deleted messages and old edits, and shows them in the chat.",
    authors: ["Vendicated and Vencord contributors", "RiftCord port"],

    start(ctx) {
        // channelId -> Map<messageId, message copy>
        const deleted = new Map();
        // "channelId:messageId" -> [{ timestamp, content }]
        const edits = new Map();
        // message collection -> ids already put back
        const inserted = new WeakMap();

        let messageStore = null;
        let stores = null;

        const flag = (key, fallback) => !!ctx.option(key, fallback);
        const text = key => String(ctx.option(key, "") || "");
        const idList = key => text(key).split(/[\s,]+/).filter(Boolean);
        const logFile = ctx.path.join(ctx.dataDir, "logs", "messageLogger.jsonl");

        function discord() {
            if (stores) return stores;
            stores = {
                channels: ctx.webpack.findByProps("getChannel", "getChannels") || null,
                users: ctx.webpack.findByProps("getCurrentUser", "getUser") || null
            };
            return stores;
        }

        function channelOf(channelId) {
            const store = discord().channels;
            try {
                return store ? store.getChannel(channelId) : null;
            } catch {
                return null;
            }
        }

        function myId() {
            const store = discord().users;
            try {
                return store ? store.getCurrentUser()?.id : null;
            } catch {
                return null;
            }
        }

        /** Same rules as Vencord's shouldIgnore. */
        function isIgnored(message, isEdit) {
            try {
                if (!message || !message.author) return false;
                if (flag("ignoreBots", true) && message.author.bot) return true;
                if (flag("ignoreSelf", false) && message.author.id === myId()) return true;
                if (idList("ignoreUsers").includes(message.author.id)) return true;

                const channel = channelOf(message.channel_id);
                if (idList("ignoreChannels").includes(message.channel_id)) return true;
                if (channel && idList("ignoreChannels").includes(channel.parent_id)) return true;
                if (channel && idList("ignoreGuilds").includes(channel.guild_id)) return true;

                return isEdit ? !flag("logEdits", true) : !flag("logDeletes", true);
            } catch {
                return false;
            }
        }

        function writeLog(kind, message, extra) {
            try {
                const line = JSON.stringify({
                    at: new Date().toISOString(),
                    kind,
                    channelId: message.channel_id,
                    messageId: message.id,
                    authorId: message.author ? message.author.id : null,
                    authorName: message.author ? message.author.username : null,
                    content: message.content || "",
                    attachments: (message.attachments || []).map(a => a.url),
                    ...extra
                });
                ctx.fs.mkdirSync(ctx.path.dirname(logFile), { recursive: true });
                ctx.fs.appendFileSync(logFile, line + "\n");
            } catch (error) {
                ctx.log("messageLogger log write failed:", String(error));
            }
        }

        function keep(channelId, record) {
            let list = deleted.get(channelId);
            if (!list) {
                list = new Map();
                deleted.set(channelId, list);
            }
            list.set(record.id, record);
            while (list.size > MAX_PER_CHANNEL) {
                list.delete(list.keys().next().value);
            }
        }

        function captureDelete(channelId, messageId) {
            if (!messageStore || !channelId || !messageId) return;
            const cached = messageStore.getMessage(channelId, messageId);
            if (!cached) return;
            if ((cached.flags & EPHEMERAL) === EPHEMERAL) return;
            if (isIgnored(cached, false)) return;
            if (deleted.get(channelId)?.has(messageId)) return;

            const record = { ...cached, deleted: true };
            Object.defineProperty(record, "riftcordDeleted", { value: true });
            keep(channelId, record);

            writeLog("delete", cached, {
                edited: !!cached.edited_timestamp,
                editHistory: edits.get(channelId + ":" + messageId) || []
            });
            scheduleDecorations();
        }

        function captureEdit(event) {
            const next = event.message;
            if (!next || !next.edited_timestamp || !messageStore) return;

            const cached = messageStore.getMessage(next.channel_id, next.id);
            if (!cached || cached.deleted) return;
            if (isIgnored(cached, true)) return;
            if (next.content === cached.content) return;

            const key = next.channel_id + ":" + next.id;
            const list = edits.get(key) || [];
            list.push({
                timestamp: new Date(next.edited_timestamp).toISOString(),
                content: cached.content || ""
            });
            edits.set(key, list);

            // Discord reads this field when a row is drawn.
            try {
                cached.editHistory = list;
            } catch {
                // A frozen message is fine; the log file still has the text.
            }

            writeLog("edit", cached, { newContent: next.content, editHistory: list });
            scheduleDecorations();
        }

        // --- Put deleted messages back into the channel list -----------------

        function reinsert(collection, channelId) {
            if (!collection) return;
            const records = deleted.get(channelId);
            if (!records || records.size === 0) return;

            let done = inserted.get(collection);
            if (!done) {
                done = new Set();
                inserted.set(collection, done);
            }

            for (const record of records.values()) {
                if (done.has(record.id)) continue;
                if (collection._map instanceof Map && collection._map.has(record.id)) continue;

                const array = Array.isArray(collection._array) ? collection._array : null;
                if (array) {
                    let index = array.length;
                    for (let i = array.length - 1; i >= 0; i--) {
                        if (array[i].timestamp <= record.timestamp) {
                            index = i + 1;
                            break;
                        }
                        index = i;
                    }
                    array.splice(index, 0, record);
                }
                if (collection._map instanceof Map) collection._map.set(record.id, record);
                if (typeof collection._length === "number") collection._length = array ? array.length : collection._length;
                done.add(record.id);
            }
        }

        // --- Show the state of a row in the chat ------------------------------

        let pending = new Set();
        let flushTimer = null;

        function scheduleDecorations() {
            if (flushTimer) return;
            flushTimer = setTimeout(() => {
                flushTimer = null;
                const rows = pending;
                pending = new Set();
                for (const row of rows) decorate(row);
            }, 200);
        }

        function rowIds(row) {
            const match = /^chat-messages-(\d+)-(\d+)$/.exec(row.id || "");
            return match ? { channelId: match[1], messageId: match[2] } : null;
        }

        function decorate(row) {
            try {
                const ids = rowIds(row);
                if (!ids) return;

                const record = deleted.get(ids.channelId)?.get(ids.messageId);
                const style = text("deleteStyle") || "text";

                if (record) {
                    row.classList.add("messagelogger-deleted");
                    if (style === "overlay") row.classList.add("messagelogger-deleted-overlay");
                    if (!row.querySelector(".riftcord-ml-tag")) {
                        const tag = document.createElement("span");
                        tag.className = "riftcord-ml-tag";
                        tag.textContent = "deleted";
                        row.appendChild(tag);
                    }
                }

                const history = edits.get(ids.channelId + ":" + ids.messageId);
                if (flag("inlineEdits", true) && history && history.length > 0) {
                    let box = row.querySelector(".riftcord-ml-edits");
                    if (!box) {
                        box = document.createElement("div");
                        box.className = "riftcord-ml-edits";
                        row.appendChild(box);
                    }
                    const before = new Date(history[0].timestamp);
                    box.textContent = "";
                    for (const edit of history.slice(-5)) {
                        const line = document.createElement("div");
                        line.textContent = "(edited " + new Date(edit.timestamp).toLocaleTimeString() + ") " + edit.content;
                        box.appendChild(line);
                    }
                    box.title = "Edit history kept by RiftCord, first edit " + before.toLocaleString();
                }
            } catch (error) {
                ctx.log("messageLogger decorate failed:", String(error));
            }
        }

        ctx.css(
            "messageLogger",
            [
                "li.messagelogger-deleted [id^=message-content-]{color:#f23f43!important}",
                "li.messagelogger-deleted-overlay{background:rgba(240,71,71,.12);border-radius:4px}",
                ".riftcord-ml-tag{margin-left:6px;font-size:10px;font-weight:700;letter-spacing:.4px;",
                "text-transform:uppercase;color:#f23f43;border:1px solid rgba(242,63,67,.5);",
                "border-radius:4px;padding:0 4px;vertical-align:middle}",
                ".riftcord-ml-edits{margin:2px 0 0 0;font-size:12px;line-height:16px;color:#b5bac1;",
                "border-left:2px solid #4e5058;padding-left:8px;white-space:pre-wrap;word-break:break-word}"
            ].join("")
        );

        const observer = new MutationObserver(records => {
            const rows = [];
            for (const record of records) {
                for (const node of record.addedNodes) {
                    if (node.nodeType !== 1) continue;
                    if (rows.length > 200) break;
                    if (node.matches && node.matches('li[id^="chat-messages-"]')) rows.push(node);
                    else if (node.querySelectorAll) {
                        for (const row of node.querySelectorAll('li[id^="chat-messages-"]')) {
                            rows.push(row);
                            if (rows.length > 200) break;
                        }
                    }
                }
            }
            if (rows.length === 0) return;
            for (const row of rows) pending.add(row);
            scheduleDecorations();
        });

        const stopDispatcher = ctx.waitFor(
            () => ctx.webpack.findByProps("dispatch", "subscribe", "register"),
            dispatcher => {
                messageStore = ctx.webpack.findByProps("getMessage", "getMessages");
                if (!messageStore) {
                    ctx.log("messageLogger: MessageStore is missing, plugin off");
                    return;
                }

                try {
                    ctx.patch(dispatcher, "dispatch", {
                        before(args) {
                            const event = args[0];
                            if (!event || typeof event.type !== "string") return;
                            try {
                                if (event.type === "MESSAGE_DELETE") {
                                    captureDelete(event.channelId, event.id);
                                } else if (event.type === "MESSAGE_DELETE_BULK") {
                                    for (const id of event.ids || []) captureDelete(event.channelId, id);
                                } else if (event.type === "MESSAGE_UPDATE") {
                                    captureEdit(event);
                                }
                            } catch (error) {
                                ctx.log("messageLogger event failed:", String(error));
                            }
                        }
                    });
                } catch (error) {
                    ctx.log("messageLogger: cannot patch the dispatcher:", String(error));
                    return;
                }

                try {
                    ctx.patch(messageStore, "getMessages", {
                        after(args, result) {
                            reinsert(result, args[0]);
                        }
                    });
                } catch (error) {
                    ctx.log("messageLogger: cannot patch getMessages:", String(error));
                }

                observer.observe(document.body || document.documentElement, {
                    childList: true,
                    subtree: true
                });

                ctx.log("messageLogger ready");
            },
            { interval: 250 }
        );

        return () => {
            stopDispatcher();
            observer.disconnect();
            if (flushTimer) clearTimeout(flushTimer);
            pending.clear();
            ctx.removeCss("messageLogger");
        };
    }
};
