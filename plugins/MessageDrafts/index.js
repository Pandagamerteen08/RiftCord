"use strict";
/*
 * RiftCord original plugin: MessageDrafts. GPL-3.0-or-later.
 *
 * Not a port. It keeps a draft for every channel, so switching channel and
 * coming back does not lose what you typed. Drafts live in a JSON file in the
 * RiftCord data folder. Nothing leaves the computer.
 *
 * How it works: one input listener on the document saves the chat editor text
 * (debounced) under the channel it belongs to. A small poll notices a channel
 * change, puts the saved text back into the editor if the editor is empty, and
 * marks the channel row with a dot. Everything is removed on stop.
 */

const INDICATOR_CLASS = "riftcord-draft";

module.exports = {
    name: "messageDrafts",
    displayName: "MessageDrafts",
    description: "Keeps a draft per channel, so switching channel never loses what you typed.",
    authors: ["RiftCord"],

    start(ctx) {
        const savePerChannel = !!ctx.option("savePerChannel", true);
        const maxDrafts = Math.max(1, Number(ctx.option("maxDrafts", 50)) || 50);
        const clearOnSend = !!ctx.option("clearOnSend", true);
        const showIndicator = !!ctx.option("showIndicator", true);
        const fileName = String(ctx.option("storageFile", "drafts.json") || "drafts.json");
        const file = ctx.path.join(ctx.dataDir, fileName);

        // channelId -> { text, at }
        let drafts = load();
        let currentChannel = null;
        let saveTimer = null;
        let dirty = false;
        let inputTimer = null;
        let selectedStore = null;
        const shortTimers = new Set();

        function load() {
            try {
                const raw = JSON.parse(ctx.fs.readFileSync(file, "utf8"));
                if (!raw || typeof raw !== "object") return {};
                const out = {};
                for (const [id, value] of Object.entries(raw)) {
                    if (typeof value === "string") out[id] = { text: value, at: 0 };
                    else if (value && typeof value.text === "string") {
                        out[id] = { text: value.text, at: Number(value.at) || 0 };
                    }
                }
                return out;
            } catch {
                return {};
            }
        }

        function scheduleSave() {
            dirty = true;
            if (saveTimer) return;
            saveTimer = setTimeout(() => {
                saveTimer = null;
                flush();
            }, 400);
        }

        function flush() {
            if (!dirty) return;
            dirty = false;
            try {
                ctx.fs.mkdirSync(ctx.path.dirname(file), { recursive: true });
                ctx.fs.writeFileSync(file, JSON.stringify(drafts, null, 2) + "\n");
            } catch (error) {
                ctx.log("messageDrafts: save failed:", String(error));
            }
        }

        function prune() {
            const ids = Object.keys(drafts);
            if (ids.length <= maxDrafts) return;
            ids.sort((a, b) => (drafts[a].at || 0) - (drafts[b].at || 0));
            for (const id of ids.slice(0, ids.length - maxDrafts)) delete drafts[id];
        }

        function later(callback, ms) {
            const timer = setTimeout(() => {
                shortTimers.delete(timer);
                callback();
            }, ms);
            shortTimers.add(timer);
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
                // Fall through to the address bar.
            }
            try {
                const address = String(window.location.hash || window.location.pathname || "");
                const match = /\/channels\/[^/]+\/(\d+)/.exec(address);
                if (match) return match[1];
            } catch {
                // No location in this window.
            }
            return null;
        }

        /** The chat input editor, or null. Other editors (search, modals) are skipped. */
        function editor() {
            const nodes = document.querySelectorAll('div[data-slate-editor="true"][contenteditable="true"]');
            for (const node of nodes) {
                if (node.closest('[class*="channelTextArea"]')) return node;
            }
            for (const node of nodes) {
                if (node.closest('[class*="chat"]')) return node;
            }
            return null;
        }

        function readEditor(node) {
            if (!node) return "";
            return String(node.innerText || node.textContent || "");
        }

        function writeEditor(node, text) {
            if (!node) return;
            try {
                node.focus();
            } catch {
                // Focus can fail in a background window; insertion still tries.
            }
            try {
                const selection = window.getSelection();
                const range = document.createRange();
                range.selectNodeContents(node);
                selection.removeAllRanges();
                selection.addRange(range);
                if (document.execCommand("insertText", false, text)) return;
            } catch {
                // execCommand is gone in some builds; use the plain path below.
            }
            node.textContent = text;
            try {
                node.dispatchEvent(new Event("input", { bubbles: true }));
            } catch {
                // Nothing more to do.
            }
        }

        // --- Draft logic -----------------------------------------------------

        function saveCurrent() {
            if (!savePerChannel || !currentChannel) return;
            const node = editor();
            if (!node) return;
            const text = readEditor(node);
            if (text.trim() === "") {
                delete drafts[currentChannel];
            } else {
                drafts[currentChannel] = { text, at: Date.now() };
            }
            prune();
            scheduleSave();
            markIndicator(currentChannel, !!drafts[currentChannel]);
        }

        function restore(channelId) {
            const saved = savePerChannel && drafts[channelId];
            if (!saved || !saved.text) return;
            later(() => {
                if (currentChannelId() !== channelId) return;
                const node = editor();
                if (!node) return;
                if (readEditor(node).trim() !== "") return;
                writeEditor(node, saved.text);
                ctx.log("messageDrafts: restored draft for", channelId);
            }, 200);
        }

        function rowOf(channelId) {
            return document.querySelector('[data-list-item-id="channels___' + channelId + '"]');
        }

        function markIndicator(channelId, on) {
            if (!showIndicator || !channelId) return;
            const row = rowOf(channelId);
            if (row) row.classList.toggle(INDICATOR_CLASS, !!on);
        }

        function refreshIndicators() {
            if (!showIndicator) return;
            for (const row of document.querySelectorAll('[data-list-item-id^="channels___"]')) {
                const id = String(row.getAttribute("data-list-item-id") || "").replace("channels___", "");
                if (!id) continue;
                row.classList.toggle(INDICATOR_CLASS, !!drafts[id]);
            }
        }

        // --- Listeners -------------------------------------------------------

        const onInput = event => {
            const target = event && event.target;
            if (!target || typeof target.closest !== "function") return;
            if (!target.closest('div[data-slate-editor="true"]')) return;
            if (inputTimer) clearTimeout(inputTimer);
            inputTimer = setTimeout(() => {
                inputTimer = null;
                saveCurrent();
            }, 350);
        };

        const onKeyDown = event => {
            if (!clearOnSend || event.key !== "Enter" || event.shiftKey || event.isComposing) return;
            const target = event.target;
            if (!target || typeof target.closest !== "function") return;
            if (!target.closest('div[data-slate-editor="true"]')) return;
            if (!currentChannel || !drafts[currentChannel]) return;
            delete drafts[currentChannel];
            scheduleSave();
            markIndicator(currentChannel, false);
        };

        document.addEventListener("input", onInput, true);
        document.addEventListener("keydown", onKeyDown, true);

        ctx.css(
            "messageDrafts",
            '[data-list-item-id^="channels___"].' +
                INDICATOR_CLASS +
                "::after{content:'';display:inline-block;width:6px;height:6px;margin-left:6px;" +
                "border-radius:50%;background:#5865f2;vertical-align:middle}"
        );

        // --- Main loop -------------------------------------------------------

        function tick() {
            const id = currentChannelId();
            if (id !== currentChannel) {
                const previous = currentChannel;
                if (previous && savePerChannel && editor()) saveCurrent();
                currentChannel = id;
                if (currentChannel) restore(currentChannel);
            }
            refreshIndicators();
        }

        tick();
        const timer = setInterval(tick, 500);
        ctx.log("messageDrafts ready");

        return () => {
            clearInterval(timer);
            if (saveTimer) clearTimeout(saveTimer);
            if (inputTimer) clearTimeout(inputTimer);
            for (const pending of shortTimers) clearTimeout(pending);
            shortTimers.clear();
            document.removeEventListener("input", onInput, true);
            document.removeEventListener("keydown", onKeyDown, true);
            flush();
            ctx.removeCss("messageDrafts");
            for (const row of document.querySelectorAll("." + INDICATOR_CLASS)) {
                row.classList.remove(INDICATOR_CLASS);
            }
        };
    }
};
