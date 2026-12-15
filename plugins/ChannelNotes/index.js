"use strict";
/*
 * RiftCord original plugin: ChannelNotes. GPL-3.0-or-later.
 *
 * Not a port. It gives every channel a private note: a small "Note" button
 * next to the channel name opens a panel to write or read it. Channels that
 * have a note get a small mark in the channel list. Notes live in a JSON file
 * in the RiftCord data folder and are never sent anywhere.
 */

const ROW_MARK = "riftcord-note-row";

module.exports = {
    name: "channelNotes",
    displayName: "ChannelNotes",
    description: "Private notes for every channel, with a small button in the channel header.",
    authors: ["RiftCord"],

    start(ctx) {
        const showInChannelList = !!ctx.option("showInChannelList", true);
        const showButton = !!ctx.option("showButton", true);
        const maxLength = Math.max(50, Number(ctx.option("maxLength", 500)) || 500);
        const fileName = String(ctx.option("storageFile", "channelNotes.json") || "channelNotes.json");
        const file = ctx.path.join(ctx.dataDir, fileName);

        // channelId -> note text
        let notes = load();
        let selectedStore = null;
        let channelStore = null;
        let button = null;
        let panel = null;
        let buttonChannel = null;

        function load() {
            try {
                const raw = JSON.parse(ctx.fs.readFileSync(file, "utf8"));
                const out = {};
                if (raw && typeof raw === "object") {
                    for (const [id, value] of Object.entries(raw)) {
                        if (typeof value === "string") out[id] = value;
                        else if (value && typeof value.text === "string") out[id] = value.text;
                    }
                }
                return out;
            } catch {
                return {};
            }
        }

        function save() {
            try {
                ctx.fs.mkdirSync(ctx.path.dirname(file), { recursive: true });
                ctx.fs.writeFileSync(file, JSON.stringify(notes, null, 2) + "\n");
            } catch (error) {
                ctx.log("channelNotes: save failed:", String(error));
            }
        }

        // --- Discord lookups -------------------------------------------------

        function currentChannelId() {
            if (!selectedStore) {
                selectedStore = ctx.webpack.findByProps("getChannelId", "getVoiceChannelId") || null;
            }
            try {
                const id = selectedStore && selectedStore.getChannelId && selectedStore.getChannelId();
                if (id) return String(id);
            } catch {
                // Fall through.
            }
            try {
                const match = /\/channels\/[^/]+\/(\d+)/.exec(String(window.location.hash || window.location.pathname || ""));
                if (match) return match[1];
            } catch {
                // No location.
            }
            return null;
        }

        function channelName(channelId) {
            if (!channelStore) {
                channelStore = ctx.webpack.findByProps("getChannel", "getChannels") || null;
            }
            try {
                const channel = channelStore && channelStore.getChannel && channelStore.getChannel(channelId);
                if (channel && channel.name) return String(channel.name);
            } catch {
                // Name stays the id.
            }
            return channelId;
        }

        /** The channel name in the chat header, or null while Discord draws. */
        function headerAnchor() {
            const selectors = [
                'header [class*="channelName"]',
                '[class*="channelHeader"] [class*="channelName"]',
                '[class*="chat"] header h1',
                'section[aria-label] header h1'
            ];
            for (const selector of selectors) {
                const element = document.querySelector(selector);
                if (element) return element;
            }
            return null;
        }

        // --- Button ----------------------------------------------------------

        function removeButton() {
            if (button) button.remove();
            button = null;
            buttonChannel = null;
        }

        function ensureButton() {
            if (!showButton) return;
            const channelId = currentChannelId();
            if (!channelId) {
                removeButton();
                return;
            }
            const anchor = headerAnchor();
            if (!anchor) return; // Discord has not drawn the header yet.
            if (button && button.isConnected && buttonChannel === channelId) return;
            removeButton();
            const element = document.createElement("button");
            element.type = "button";
            element.textContent = notes[channelId] ? "Note ●" : "Note";
            element.title = "RiftCord channel note";
            element.className = "riftcord-note-button";
            element.addEventListener("click", event => {
                event.preventDefault();
                event.stopPropagation();
                openPanel(channelId);
            });
            anchor.insertAdjacentElement("afterend", element);
            button = element;
            buttonChannel = channelId;
        }

        function refreshButton() {
            if (!button) return;
            const text = notes[buttonChannel] ? "Note ●" : "Note";
            if (button.textContent !== text) button.textContent = text;
        }

        // --- Panel -----------------------------------------------------------

        function closePanel() {
            if (panel) panel.remove();
            panel = null;
        }

        function openPanel(channelId) {
            closePanel();
            const wrap = document.createElement("div");
            wrap.className = "riftcord-note-panel";
            wrap.setAttribute("role", "dialog");
            wrap.setAttribute("aria-label", "Channel note");

            const title = document.createElement("div");
            title.className = "riftcord-note-title";
            title.textContent = "Note for #" + channelName(channelId);

            const area = document.createElement("textarea");
            area.className = "riftcord-note-text";
            area.maxLength = maxLength;
            area.rows = 5;
            area.placeholder = "Private note. Only you can see it.";
            area.value = notes[channelId] || "";

            const status = document.createElement("div");
            status.className = "riftcord-note-status";
            const updateCount = () => {
                status.textContent = area.value.length + " / " + maxLength;
            };
            area.addEventListener("input", updateCount);
            updateCount();

            const actions = document.createElement("div");
            actions.className = "riftcord-note-actions";

            const saveButton = document.createElement("button");
            saveButton.type = "button";
            saveButton.textContent = "Save";
            saveButton.className = "riftcord-note-save";
            saveButton.addEventListener("click", () => {
                const text = area.value.trim().slice(0, maxLength);
                if (text) notes[channelId] = text;
                else delete notes[channelId];
                save();
                refreshButton();
                refreshRows();
                closePanel();
                ctx.log("channelNotes: saved note for", channelId);
            });

            const cancelButton = document.createElement("button");
            cancelButton.type = "button";
            cancelButton.textContent = "Cancel";
            cancelButton.addEventListener("click", closePanel);

            actions.append(saveButton, cancelButton);
            wrap.append(title, area, status, actions);
            document.body.appendChild(wrap);
            panel = wrap;
            try {
                area.focus();
            } catch {
                // Focus is optional.
            }
        }

        // --- Channel list marks ----------------------------------------------

        function refreshRows() {
            if (!showInChannelList) return;
            for (const row of document.querySelectorAll('[data-list-item-id^="channels___"]')) {
                const id = String(row.getAttribute("data-list-item-id") || "").replace("channels___", "");
                if (!id) continue;
                row.classList.toggle(ROW_MARK, !!notes[id]);
            }
        }

        ctx.css(
            "channelNotes",
            ".riftcord-note-button{margin-left:6px;padding:1px 7px;border-radius:4px;border:1px solid #4e5058;" +
                "background:#2b2d31;color:#dbdee1;font-size:11px;line-height:16px;cursor:pointer}" +
                ".riftcord-note-button:hover{border-color:#5865f2}" +
                ".riftcord-note-panel{position:fixed;top:70px;right:24px;width:320px;z-index:2147483000;" +
                "background:#23252b;color:#e6e7ea;border:1px solid #33363d;border-radius:8px;padding:12px;" +
                "box-shadow:0 8px 24px rgba(0,0,0,.45);font:13px/1.4 system-ui,sans-serif}" +
                ".riftcord-note-title{font-weight:600;margin-bottom:6px}" +
                ".riftcord-note-text{width:100%;box-sizing:border-box;background:#1b1c20;color:#e6e7ea;" +
                "border:1px solid #33363d;border-radius:6px;padding:6px;font:inherit;resize:vertical}" +
                ".riftcord-note-status{color:#9a9da6;font-size:11px;margin:4px 0 8px}" +
                ".riftcord-note-actions{display:flex;gap:8px;justify-content:flex-end}" +
                ".riftcord-note-actions button{padding:4px 10px;border-radius:4px;border:1px solid #33363d;" +
                "background:#2b2d31;color:#e6e7ea;cursor:pointer}" +
                ".riftcord-note-actions .riftcord-note-save{border-color:#5865f2}" +
                '[data-list-item-id^="channels___"].' +
                ROW_MARK +
                "::after{content:'';display:inline-block;width:6px;height:6px;margin-left:6px;" +
                "border-radius:50%;background:#f0b232;vertical-align:middle}"
        );

        function tick() {
            ensureButton();
            refreshButton();
            refreshRows();
        }

        tick();
        const timer = setInterval(tick, 1000);
        ctx.log("channelNotes ready");

        return () => {
            clearInterval(timer);
            closePanel();
            removeButton();
            ctx.removeCss("channelNotes");
            for (const row of document.querySelectorAll("." + ROW_MARK)) {
                row.classList.remove(ROW_MARK);
            }
        };
    }
};
