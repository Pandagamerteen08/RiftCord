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
//
// What RiftCord adds on top of Vencord:
//   * a copy button on every kept deleted message, so one click puts the old
//     text back in the clipboard;
//   * `RiftCord.messageLogger.export()`, which writes a readable text file from
//     the log, and `RiftCord.messageLogger.stats()`, which counts what is kept;
//   * five options Vencord does not have: maxPerChannel, alsoLogDMs,
//     showAuthorOnDeleted, keepDays and copyDeletedText.

const DEFAULT_MAX_PER_CHANNEL = 100;
const EPHEMERAL = 64;
const DM_TYPES = [1, 3];

module.exports = {
    name: "messageLogger",
    displayName: "MessageLogger",
    description: "Keeps deleted messages and old edits, shows them in the chat, and copies or exports them.",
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
        const text = key => String(ctx.option(key, ""));
        const number = (key, fallback) => {
            const value = Number(ctx.option(key, fallback));
            return Number.isFinite(value) ? value : fallback;
        };
        const idList = key => text(key).split(/[\s,]+/).filter(Boolean);
        const logFile = ctx.path.join(ctx.dataDir, "logs", "messageLogger.jsonl");
        const exportFile = ctx.path.join(ctx.dataDir, "logs", "messageLogger-export.txt");

        const maxPerChannel = () => Math.max(10, Math.min(1000, number("maxPerChannel", DEFAULT_MAX_PER_CHANNEL)));
        const keepDays = () => Math.max(0, Math.min(3650, number("keepDays", 0)));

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

        /** Same rules as Vencord's shouldIgnore, plus the DM switch. */
        function isIgnored(message, isEdit) {
            try {
                if (!message || !message.author) return false;
                if (flag("ignoreBots", true) && message.author.bot) return true;
                if (flag("ignoreSelf", false) && message.author.id === myId()) return true;
                if (idList("ignoreUsers").includes(message.author.id)) return true;

                const channel = channelOf(message.channel_id);
                if (channel && DM_TYPES.includes(channel.type) && !flag("alsoLogDMs", true)) return true;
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

        /** Drop entries older than keepDays. 0 means keep everything. */
        function pruneOld(channelId) {
            const days = keepDays();
            if (days <= 0) return;
            const oldest = Date.now() - days * 24 * 60 * 60 * 1000;
            const list = deleted.get(channelId);
            if (!list) return;
            for (const [id, record] of list) {
                const stamp = Number(record.timestamp instanceof Date ? record.timestamp.getTime() : record.timestamp);
                if (Number.isFinite(stamp) && stamp < oldest) list.delete(id);
            }
        }

        function keep(channelId, record) {
            let list = deleted.get(channelId);
            if (!list) {
                list = new Map();
                deleted.set(channelId, list);
            }
            list.set(record.id, record);
            pruneOld(channelId);

            const limit = maxPerChannel();
            while (list.size > limit) {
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

        // --- Copy and export --------------------------------------------------

        function copyText(value) {
            try {
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(value).catch(() => fallbackCopy(value));
                    return true;
                }
            } catch {
                // Fall through to the old way.
            }
            return fallbackCopy(value);
        }

        function fallbackCopy(value) {
            try {
                const area = document.createElement("textarea");
                area.value = value;
                area.style.position = "fixed";
                area.style.opacity = "0";
                document.body.appendChild(area);
                area.select();
                document.execCommand("copy");
                area.remove();
                return true;
            } catch (error) {
                ctx.log("messageLogger copy failed:", String(error));
                return false;
            }
        }

        /** The text of one kept message, with its links. */
        function recordText(record) {
            const lines = [];
            if (flag("showAuthorOnDeleted", false) && record.author) {
                lines.push((record.author.globalName || record.author.username) + ":");
            }
            if (record.content) lines.push(record.content);
            for (const attachment of record.attachments || []) {
                lines.push(attachment.url || attachment.proxy_url || "");
            }
            return lines.filter(Boolean).join("\n");
        }

        /** Write a readable text file from the JSONL log. */
        function exportLog() {
            let raw = "";
            try {
                raw = ctx.fs.readFileSync(logFile, "utf8");
            } catch {
                ctx.log("messageLogger export: there is no log yet");
                return null;
            }

            const lines = [];
            for (const line of raw.split("\n")) {
                if (!line.trim()) continue;
                let entry;
                try {
                    entry = JSON.parse(line);
                } catch {
                    continue;
                }
                const head =
                    "[" + entry.at + "] " + entry.kind + "  #" + entry.channelId +
                    "  " + (entry.authorName || entry.authorId || "unknown");
                lines.push(head);
                if (entry.content) lines.push("  " + String(entry.content).replace(/\n/g, "\n  "));
                for (const url of entry.attachments || []) lines.push("  file: " + url);
                if (Array.isArray(entry.editHistory)) {
                    for (const edit of entry.editHistory) {
                        lines.push("  was: " + String(edit.content || "").replace(/\n/g, "\n       "));
                    }
                }
                lines.push("");
            }

            try {
                ctx.fs.mkdirSync(ctx.path.dirname(exportFile), { recursive: true });
                ctx.fs.writeFileSync(exportFile, lines.join("\n"), "utf8");
            } catch (error) {
                ctx.log("messageLogger export failed:", String(error));
                return null;
            }
            ctx.log("messageLogger exported to", exportFile);
            return exportFile;
        }

        function stats() {
            let kept = 0;
            for (const list of deleted.values()) kept += list.size;
            return { channels: deleted.size, deletedMessages: kept, editTrails: edits.size, logFile, exportFile };
        }

        // A small console namespace, removed again on stop.
        const hadNamespace = typeof window.RiftCord !== "undefined" && window.RiftCord && window.RiftCord.messageLogger;
        const namespace = { export: exportLog, stats, copy: copyText };
        if (typeof window !== "undefined") {
            window.RiftCord = window.RiftCord || {};
            window.RiftCord.messageLogger = namespace;
        }

        // --- Show the state of a row in the chat ------------------------------

        let pendingRows = new Set();
        let flushTimer = null;

        function scheduleDecorations() {
            if (flushTimer) return;
            flushTimer = setTimeout(() => {
                flushTimer = null;
                const rows = pendingRows;
                pendingRows = new Set();
                for (const row of rows) decorate(row);
            }, 200);
        }

        function rowIds(row) {
            const match = /^chat-messages-(\d+)-(\d+)$/.exec(row.id || "");
            return match ? { channelId: match[1], messageId: match[2] } : null;
        }

        function addCopyButton(row, record) {
            if (!flag("copyDeletedText", true)) return;
            if (row.querySelector(".riftcord-ml-copy")) return;

            const button = document.createElement("button");
            button.type = "button";
            button.className = "riftcord-ml-copy";
            button.title = "Copy the text of this deleted message";
            button.textContent = "copy";
            button.addEventListener("click", event => {
                event.preventDefault();
                event.stopPropagation();
                const ok = copyText(recordText(record));
                button.textContent = ok ? "copied" : "no";
                setTimeout(() => {
                    if (button.isConnected) button.textContent = "copy";
                }, 1200);
            });
            row.appendChild(button);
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
                        const author = record.author && (record.author.globalName || record.author.username);
                        tag.textContent = flag("showAuthorOnDeleted", false) && author ? "deleted - " + author : "deleted";
                        row.appendChild(tag);
                    }
                    addCopyButton(row, record);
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
                ".riftcord-ml-copy{margin-left:6px;font-size:10px;line-height:1;color:#b5bac1;",
                "background:rgba(78,80,88,.5);border:1px solid #4e5058;border-radius:4px;",
                "padding:2px 5px;cursor:pointer}",
                ".riftcord-ml-copy:hover{color:#fff;background:#4e5058}",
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
            for (const row of rows) pendingRows.add(row);
            scheduleDecorations();
        });

        /** Take every mark this plugin made out of the page again. */
        function cleanDom() {
            for (const node of document.querySelectorAll(
                ".riftcord-ml-tag, .riftcord-ml-copy, .riftcord-ml-edits"
            )) {
                node.remove();
            }
            for (const row of document.querySelectorAll(".messagelogger-deleted, .messagelogger-deleted-overlay")) {
                row.classList.remove("messagelogger-deleted", "messagelogger-deleted-overlay");
            }
        }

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

                ctx.log("messageLogger ready; export with RiftCord.messageLogger.export()");
            },
            { interval: 250 }
        );

        return () => {
            stopDispatcher();
            observer.disconnect();
            if (flushTimer) clearTimeout(flushTimer);
            pendingRows.clear();

            cleanDom();
            ctx.removeCss("messageLogger");

            if (typeof window !== "undefined" && window.RiftCord) {
                if (hadNamespace) window.RiftCord.messageLogger = hadNamespace;
                else delete window.RiftCord.messageLogger;
            }
        };
    }
};
