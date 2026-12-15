"use strict";
// Port of Vencord's AddAttachments (GPL-3.0-or-later).
//
// Vencord lets you add files to a message you are already editing: it asks
// Discord for an upload slot, puts the file there, then patches the message
// with the old list plus the new files.
//
// RiftCord has no chat-bar button and no message popover button, so the two
// entry points are:
//   1. paste files while the edit box is open (the Vencord shortcut too)
//   2. a small upload button RiftCord adds to the edit bar itself
// The upload path is the same one Discord uses, so no rule is bent.
//
// RiftCord extras: drop files on the edit box to add them while editing
// (new behaviour), `maxFileSizeMb` refuses a file over a size you set
// (0 = no limit), and `showButton` can hide the "+ file" button.

const MAX = 10; // Discord's limit per message

module.exports = {
    name: "addAttachments",
    displayName: "AddAttachments",
    description: "Add files to a message while you edit it: paste them, or use the RiftCord upload button.",
    authors: ["Lumap", "Vendicated and Vencord contributors", "RiftCord"],

    start(ctx) {
        let http = null;
        let editStore = null;
        let messageStore = null;
        let channelStore = null;
        let uniqueId = null;

        let fillTimer = null;
        let buttonTimer = null;
        const observer = new MutationObserver(scheduleButton);

        const maxMb = () => Number(ctx.option("maxFileSizeMb", 0)) || 0;
        const showButton = () => ctx.option("showButton", true) !== false;

        function report(text) {
            // The settings window has no toast yet, so the log is the channel.
            ctx.log("addAttachments:", text);
        }

        function currentEdit() {
            try {
                if (!editStore) return null;
                const channelId = channelStore && channelStore.getChannelId ? channelStore.getChannelId() : undefined;
                const message = editStore.getEditingMessage(channelId);
                return message && message.id ? message : null;
            } catch {
                return null;
            }
        }

        async function addFiles(message, files) {
            if (!files || !files.length) return;

            const limit = maxMb();
            if (limit > 0) {
                const tooBig = Array.from(files).filter(file => file.size > limit * 1024 * 1024);
                if (tooBig.length) {
                    report(
                        tooBig.map(file => file.name).join(", ") +
                            " is larger than " +
                            limit +
                            " MB; raise maxFileSizeMb to allow it"
                    );
                    return;
                }
            }

            const existing = (message.attachments || []).length;
            const room = MAX - existing;
            if (room <= 0) {
                report("this message already has the most attachments Discord allows");
                return;
            }
            if (files.length > room) {
                report("only " + room + " more attachment(s) fit on this message");
                return;
            }
            if (!http) {
                report("Discord's upload module is not ready yet");
                return;
            }

            try {
                const first = await http.post({
                    url: "/channels/" + message.channel_id + "/attachments",
                    body: {
                        files: Array.from(files, file => ({
                            filename: file.name,
                            file_size: file.size,
                            id: uniqueId ? uniqueId() : String(Date.now()) + Math.random().toString(36).slice(2),
                            is_clip: false
                        }))
                    }
                });
                const data = first && first.body !== undefined ? first.body : first;
                const slots = data && data.attachments;
                if (!slots || !slots.length) {
                    report("Discord gave no upload slot");
                    return;
                }

                const uploaded = [];
                for (let i = 0; i < slots.length; i++) {
                    const slot = slots[i];
                    const file = files[i];
                    if (!file) continue;
                    const answer = await fetch(slot.upload_url, { method: "PUT", body: file });
                    if (!answer.ok) throw new Error("upload failed with " + answer.status);
                    uploaded.push({
                        id: slot.id,
                        uploaded_filename: slot.upload_filename,
                        filename: file.name
                    });
                }

                const fresh = messageStore.getMessage(message.channel_id, message.id) || message;
                await http.patch({
                    url: "/channels/" + message.channel_id + "/messages/" + message.id,
                    body: { attachments: [...(fresh.attachments || []), ...uploaded] }
                });

                report("added " + uploaded.length + " attachment(s) to message " + message.id);
            } catch (error) {
                report("upload failed: " + String(error));
            }
        }

        // --- 1. Paste while editing ---------------------------------------

        function onPaste(event) {
            const files = event.clipboardData && event.clipboardData.files;
            if (!files || !files.length) return;
            const message = currentEdit();
            if (!message) return;

            // Discord's own paste would start a new message instead.
            event.preventDefault();
            event.stopImmediatePropagation();
            void addFiles(message, files);
        }

        // --- 1b. Drop files on the edit box while editing (RiftCord extra) --

        function onDragOver(event) {
            if (!currentEdit()) return;
            const types = event.dataTransfer && event.dataTransfer.types;
            if (!types || !Array.from(types).includes("Files")) return;
            event.preventDefault();
        }

        function onDrop(event) {
            const message = currentEdit();
            const files = event.dataTransfer && event.dataTransfer.files;
            if (!message || !files || !files.length) return;
            event.preventDefault();
            event.stopImmediatePropagation();
            void addFiles(message, files);
        }

        document.addEventListener("dragover", onDragOver, true);
        document.addEventListener("drop", onDrop, true);

        // --- 2. A button in the edit bar ----------------------------------

        function pickFiles(message) {
            const input = document.createElement("input");
            input.type = "file";
            input.multiple = true;
            input.accept = "*/*";
            input.addEventListener("change", () => {
                if (input.files) void addFiles(message, input.files);
                input.remove();
            });
            input.click();
        }

        function addButton() {
            if (!showButton()) {
                for (const old of document.querySelectorAll(".riftcord-add-attachments")) old.remove();
                return;
            }
            const message = currentEdit();
            const bar = document.querySelector('[class*="channelTextArea"], [class*="textArea"]');

            for (const old of document.querySelectorAll(".riftcord-add-attachments")) {
                if (!message || !bar || !bar.contains(old)) old.remove();
            }
            if (!message || !bar) return;
            if (bar.querySelector(".riftcord-add-attachments")) return;

            const button = document.createElement("button");
            button.type = "button";
            button.className = "riftcord-add-attachments";
            button.textContent = "+ file";
            button.title = "Add attachments to the message you are editing";
            button.addEventListener("click", event => {
                event.preventDefault();
                event.stopPropagation();
                const live = currentEdit() || message;
                pickFiles(live);
            });
            bar.appendChild(button);

            ctx.css(
                "addAttachments",
                ".riftcord-add-attachments{position:absolute;right:64px;top:6px;z-index:5;" +
                    "font:600 11px/1 system-ui,sans-serif;color:#fff;background:#5865f2;border:0;" +
                    "border-radius:4px;padding:5px 7px;cursor:pointer;opacity:.85}" +
                    ".riftcord-add-attachments:hover{opacity:1}"
            );
        }

        function scheduleButton() {
            if (buttonTimer) return;
            buttonTimer = setTimeout(() => {
                buttonTimer = null;
                try {
                    addButton();
                } catch (error) {
                    ctx.log("addAttachments: button scan failed:", String(error));
                }
            }, 400);
        }

        document.addEventListener("paste", onPaste, true);

        // --- Find the Discord modules --------------------------------------

        fillTimer = setInterval(() => {
            http =
                ctx.webpack.findByProps("get", "post", "put", "patch", "del") ||
                ctx.webpack.findByProps("post", "patch", "del") ||
                null;
            editStore = ctx.webpack.findByProps("getEditingMessage") || null;
            messageStore = ctx.webpack.findByProps("getMessage", "getMessages") || null;
            channelStore = ctx.webpack.findByProps("getChannelId", "getLastSelectedChannelId") || null;

            const ids = ctx.webpack.findByProps("uniqueId");
            uniqueId = ids && typeof ids.uniqueId === "function" ? ids.uniqueId : null;

            if (!http || !editStore || !messageStore) return;

            clearInterval(fillTimer);
            fillTimer = null;
            observer.observe(document.body || document.documentElement, { childList: true, subtree: true });
            ctx.log("addAttachments ready");
        }, 500);

        // Give up quietly after a minute if Discord never loads the modules.
        setTimeout(() => {
            if (fillTimer) {
                clearInterval(fillTimer);
                fillTimer = null;
                ctx.log("addAttachments: Discord modules not found, plugin off");
            }
        }, 60_000);

        return () => {
            document.removeEventListener("paste", onPaste, true);
            document.removeEventListener("dragover", onDragOver, true);
            document.removeEventListener("drop", onDrop, true);
            observer.disconnect();
            if (buttonTimer) clearTimeout(buttonTimer);
            if (fillTimer) clearInterval(fillTimer);
            for (const old of document.querySelectorAll(".riftcord-add-attachments")) old.remove();
            ctx.removeCss("addAttachments");
        };
    }
};
