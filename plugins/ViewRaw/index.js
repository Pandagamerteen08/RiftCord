"use strict";
/*
 * RiftCord port of Vencord's ViewRaw plugin. Original: Vencord,
 * GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord adds a small button to every message and a menu entry, and opens a
 * modal with the raw message JSON.
 *
 * RiftCord has no component or menu patch, so it uses the message row itself:
 * a click (or a right click, per the option) on the message body shows the
 * same JSON in a RiftCord panel, with copy buttons. Clicks on links, pictures
 * and buttons are left alone.
 *
 * RiftCord extras: a keyboard shortcut opens the raw data for the message
 * under the pointer, the panel height is an option, and the data can be
 * copied as soon as the panel opens.
 */

const INTERACTIVE = "a, button, img, video, audio, input, textarea, [role=\"button\"], [contenteditable]";
const SENSITIVE = ["email", "phone", "storeCountry", "personalConnectionId"];

function clone(value) {
    return JSON.parse(JSON.stringify(value));
}

function sortKeys(value, on) {
    if (!on) return value;
    if (Array.isArray(value)) return value.map(item => sortKeys(item, on));
    if (value !== null && typeof value === "object") {
        const out = {};
        for (const key of Object.keys(value).sort((a, b) => a.localeCompare(b))) {
            out[key] = sortKeys(value[key], on);
        }
        return out;
    }
    return value;
}

function copy(ctx, text) {
    try {
        navigator.clipboard.writeText(text);
        ctx.log("viewRaw: copied", text.length, "characters");
        return true;
    } catch (error) {
        ctx.log("viewRaw: copy failed:", String(error));
        return false;
    }
}

module.exports = {
    name: "viewRaw",
    displayName: "ViewRaw",
    description: "Shows the raw data of a message and copies its text. Left or right click, your choice.",
    authors: ["Vendicated and Vencord contributors", "RiftCord"],

    start(ctx) {
        const clickMethod = String(ctx.option("clickMethod", "Left"));
        const sort = !!ctx.option("sortKeys", true);
        const strip = !!ctx.option("stripSensitiveData", true);
        const maxHeightPct = clamp(Number(ctx.option("maxHeightPct", 82)), 40, 95);
        const copyOnOpen = !!ctx.option("copyOnOpen", false);
        const shortcut = String(ctx.option("shortcut", "") || "");

        let panel = null;
        let messageStore = null;
        let cancelWait = null;
        let hovered = null;

        function clamp(value, min, max) {
            if (!Number.isFinite(value)) return min;
            return Math.min(max, Math.max(min, value));
        }

        function matchesShortcut(event, combo) {
            const parts = String(combo || "")
                .toLowerCase()
                .split("+")
                .map(part => part.trim())
                .filter(Boolean);
            if (parts.length === 0) return false;
            const key = parts[parts.length - 1];
            const needsCtrl = parts.includes("ctrl") || parts.includes("control");
            const needsShift = parts.includes("shift");
            const needsAlt = parts.includes("alt");
            const ctrl = event.ctrlKey || event.metaKey;
            if (ctrl !== needsCtrl || !!event.shiftKey !== needsShift || !!event.altKey !== needsAlt) return false;
            return String(event.key || "").toLowerCase() === key;
        }

        function close() {
            if (!panel) return;
            panel.remove();
            panel = null;
        }

        function idsOf(row) {
            const match = /^chat-messages-(\d+)-(\d+)$/.exec(row.id || "");
            return match ? { channelId: match[1], messageId: match[2] } : null;
        }

        function rawTextOf(message) {
            const copyOf = clone(message);
            if (strip && copyOf.author) {
                for (const key of SENSITIVE) delete copyOf.author[key];
            }
            // Properties a logger plugin adds are not real Discord data.
            for (const key of ["editHistory", "deleted", "firstEditTimestamp"]) delete copyOf[key];
            if (Array.isArray(copyOf.attachments)) {
                for (const attachment of copyOf.attachments) delete attachment.deleted;
            }
            return JSON.stringify(sortKeys(copyOf, sort), null, 4);
        }

        function show(message) {
            close();
            const data = rawTextOf(message);
            const content = typeof message.content === "string" ? message.content : "";

            panel = document.createElement("div");
            panel.className = "riftcord-viewraw-backdrop";

            const card = document.createElement("div");
            card.className = "riftcord-viewraw-card";

            const title = document.createElement("div");
            title.className = "riftcord-viewraw-title";
            title.textContent = "Raw Message Data";

            const buttons = document.createElement("div");
            buttons.className = "riftcord-viewraw-buttons";

            const copyData = document.createElement("button");
            copyData.type = "button";
            copyData.textContent = "Copy Message Data";
            copyData.addEventListener("click", () => copy(ctx, data));

            const copyContent = document.createElement("button");
            copyContent.type = "button";
            copyContent.textContent = "Copy Raw Content";
            copyContent.disabled = content.length === 0;
            copyContent.addEventListener("click", () => copy(ctx, content));

            const closeButton = document.createElement("button");
            closeButton.type = "button";
            closeButton.textContent = "Close";
            closeButton.addEventListener("click", close);

            buttons.append(copyData, copyContent, closeButton);

            const body = document.createElement("pre");
            body.className = "riftcord-viewraw-body";
            body.textContent = content ? "Message Content\n" + content + "\n\nMessage Data\n" + data : data;

            card.append(title, buttons, body);
            panel.appendChild(card);
            panel.addEventListener("click", event => {
                if (event.target === panel) close();
            });
            document.body.appendChild(panel);
            if (copyOnOpen) copy(ctx, data);
        }

        function rowOf(target) {
            const row = target && target.closest ? target.closest('li[id^="chat-messages-"]') : null;
            return row && idsOf(row) ? row : null;
        }

        function openFor(target) {
            if (!target || typeof target.closest !== "function") return false;
            if (target.closest(INTERACTIVE)) return false;

            const row = rowOf(target);
            if (!row) return false;

            const ids = idsOf(row);
            if (!messageStore) return false;
            const message = messageStore.getMessage(ids.channelId, ids.messageId);
            if (!message) return false;

            show(message);
            return true;
        }

        const onClick = event => {
            if (clickMethod !== "Left" || event.button !== 0) return;
            // A text selection is the user reading, not a request for data.
            const selection = window.getSelection();
            if (selection && String(selection).length > 0) return;
            if (openFor(event.target)) {
                event.preventDefault();
                event.stopPropagation();
            }
        };

        const onContextMenu = event => {
            if (clickMethod !== "Right") return;
            if (openFor(event.target)) {
                event.preventDefault();
                event.stopPropagation();
            }
        };

        const onOver = event => {
            hovered = event.target;
        };

        const onKey = event => {
            if (event.key === "Escape") {
                close();
                return;
            }
            if (shortcut && hovered && matchesShortcut(event, shortcut) && openFor(hovered)) {
                event.preventDefault();
            }
        };

        ctx.css(
            "viewRaw",
            [
                ".riftcord-viewraw-backdrop{position:fixed;inset:0;z-index:2147483100;",
                "background:rgba(0,0,0,.7);display:flex;align-items:center;justify-content:center}",
                ".riftcord-viewraw-card{width:min(900px,88vw);max-height:" + maxHeightPct + "vh;display:flex;",
                "flex-direction:column;gap:10px;background:#2b2d31;color:#dbdee1;border-radius:10px;",
                "padding:16px;font:13px/1.45 system-ui,sans-serif;box-shadow:0 10px 40px rgba(0,0,0,.5)}",
                ".riftcord-viewraw-title{font-size:16px;font-weight:600}",
                ".riftcord-viewraw-buttons{display:flex;gap:8px}",
                ".riftcord-viewraw-buttons button{background:#404249;color:#fff;border:0;",
                "border-radius:4px;padding:6px 10px;cursor:pointer;font:inherit}",
                ".riftcord-viewraw-buttons button:disabled{opacity:.45;cursor:default}",
                ".riftcord-viewraw-body{margin:0;overflow:auto;background:#1e1f22;border-radius:6px;",
                "padding:12px;white-space:pre-wrap;word-break:break-word;font:12px/1.5 monospace}"
            ].join("")
        );

        cancelWait = ctx.waitFor(
            () => ctx.webpack.findByProps("getMessage", "getMessages"),
            store => {
                messageStore = store;
                document.addEventListener("mouseover", onOver, true);
                document.addEventListener("click", onClick, true);
                document.addEventListener("contextmenu", onContextMenu, true);
                document.addEventListener("keydown", onKey);
                ctx.log("viewRaw ready, click method:", clickMethod);
            },
            {
                interval: 500,
                onTimeout: () => ctx.log("viewRaw: message store not found, plugin stays off")
            }
        );

        return () => {
            if (cancelWait) cancelWait();
            document.removeEventListener("mouseover", onOver, true);
            document.removeEventListener("click", onClick, true);
            document.removeEventListener("contextmenu", onContextMenu, true);
            document.removeEventListener("keydown", onKey);
            hovered = null;
            close();
            ctx.removeCss("viewRaw");
        };
    }
};
