"use strict";
/*
 * RiftCord port of Vencord's PreviewMessage plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord adds an eye button to the chat bar and sends a real bot message that
 * holds your draft. RiftCord cannot send a local-only message without a bot
 * token, so the preview is a panel above the chat box: your name, your text and
 * the names of the files you picked. Nothing is sent to Discord.
 *
 * RiftCord extras (not in Vencord): `maxHeightVh` sets the panel height,
 * `showTimestamp` adds the clock time, `keepOpenOnInput` refreshes the preview
 * as you keep typing instead of closing it, and `noteText` changes the footer
 * line.
 */

const EDITOR = 'div[role="textbox"][contenteditable="true"]';
const CHAT_AREA = '[class*="channelTextArea"]';

const CSS = [
    '[class*="channelTextArea"]{position:relative}',
    ".riftcord-preview-button{position:absolute;top:-28px;right:12px;height:24px;",
    "padding:0 8px;border-radius:4px;display:flex;align-items:center;gap:5px;",
    "font:600 12px/1 system-ui,sans-serif;color:var(--text-default,#dbdee1);",
    "background:var(--background-secondary,#2b2d31);border:1px solid var(--background-modifier-accent,#4e5058);",
    "cursor:pointer;user-select:none;z-index:5;opacity:.75}",
    ".riftcord-preview-button:hover{opacity:1;border-color:#5865f2}",
    ".riftcord-preview-panel{position:absolute;bottom:calc(100% + 36px);left:12px;right:12px;",
    "max-height:45vh;overflow:auto;border-radius:8px;padding:10px 12px;z-index:6;",
    "background:var(--background-secondary,#2b2d31);border:1px solid var(--background-modifier-accent,#4e5058);",
    "color:var(--text-normal,#dbdee1);font:400 14px/18px system-ui,sans-serif;white-space:pre-wrap;",
    "word-break:break-word;box-shadow:0 8px 24px rgba(0,0,0,.35)}",
    ".riftcord-preview-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;",
    "font:700 11px/1 system-ui,sans-serif;letter-spacing:.4px;text-transform:uppercase;color:#b5bac1}",
    ".riftcord-preview-author{font-weight:600;color:#f2f3f5;margin-bottom:2px}",
    ".riftcord-preview-file{font-size:12px;color:#b5bac1;margin-top:4px}",
    ".riftcord-preview-note{margin-top:8px;font-size:11px;color:#949ba4}"
].join("");

function draftText() {
    const box = document.querySelector(EDITOR);
    if (!box) return "";
    return (box.innerText || box.textContent || "").trim();
}

function pickedFiles() {
    const names = [];
    for (const input of document.querySelectorAll('input[type="file"]')) {
        for (const file of input.files || []) names.push(file.name);
    }
    return names;
}

module.exports = {
    name: "previewMessage",
    displayName: "PreviewMessage",
    description: "Shows a local preview of your draft message and files. Nothing is sent.",
    authors: ["Aria", "RiftCord"],

    start(ctx) {
        let users = null;
        let panel = null;
        let panelOwner = null;

        const maxHeightVh = Math.min(80, Math.max(15, Number(ctx.option("maxHeightVh", 45)) || 45));
        const showTimestamp = !!ctx.option("showTimestamp", true);
        const keepOpenOnInput = !!ctx.option("keepOpenOnInput", false);
        const noteText = String(ctx.option("noteText", "Local preview only. Nothing was sent to Discord."));

        ctx.waitFor(
            () => ctx.webpack.findByProps("getCurrentUser", "getUser"),
            store => {
                users = store;
            },
            { interval: 500 }
        );

        const myName = () => {
            try {
                const user = users && users.getCurrentUser();
                return user ? user.username : "you";
            } catch {
                return "you";
            }
        };

        function closePanel() {
            if (panel) panel.remove();
            panel = null;
            panelOwner = null;
        }

        function render(box) {
            closePanel();

            const text = draftText();
            const files = pickedFiles();
            if (!text && files.length === 0) {
                ctx.log("previewMessage: the draft is empty, nothing to preview");
                return;
            }

            panel = document.createElement("div");
            panel.className = "riftcord-preview-panel";
            panel.style.maxHeight = maxHeightVh + "vh";

            const head = document.createElement("div");
            head.className = "riftcord-preview-head";
            const title = document.createElement("span");
            title.textContent = showTimestamp
                ? "Preview \u00b7 " + new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                : "Preview";
            const close = document.createElement("span");
            close.textContent = "close";
            close.style.cursor = "pointer";
            close.addEventListener("click", closePanel);
            head.append(title, close);

            const author = document.createElement("div");
            author.className = "riftcord-preview-author";
            author.textContent = myName();

            const body = document.createElement("div");
            body.textContent = text || "(no text)";

            panel.append(head, author, body);

            for (const name of files) {
                const file = document.createElement("div");
                file.className = "riftcord-preview-file";
                file.textContent = "+ " + name;
                panel.appendChild(file);
            }

            const note = document.createElement("div");
            note.className = "riftcord-preview-note";
            note.textContent = noteText;
            panel.appendChild(note);

            box.appendChild(panel);
            panelOwner = box;
        }

        function addButton() {
            const box = document.querySelector(CHAT_AREA);
            if (!box || box.querySelector(".riftcord-preview-button")) return;

            const button = document.createElement("div");
            button.className = "riftcord-preview-button";
            button.textContent = "Preview";
            button.title = "Preview your message";
            button.setAttribute("role", "button");

            let hideTimer = null;
            button.addEventListener("click", event => {
                event.preventDefault();
                event.stopPropagation();
                render(box);
            });

            box.appendChild(button);

            // A preview that stays open would cover the box. Close it when the
            // user starts typing again.
            const onInput = () => {
                if (keepOpenOnInput) render(box);
                else closePanel();
            };
            box.addEventListener("input", onInput, true);
            button.__riftcordCleanup = () => {
                if (hideTimer) clearTimeout(hideTimer);
                box.removeEventListener("input", onInput, true);
            };
        }

        const onKey = event => {
            if (event.key === "Escape") closePanel();
        };
        document.addEventListener("keydown", onKey, true);

        ctx.css("previewMessage", CSS);

        // The chat bar is rebuilt on channel switch, so put the button back.
        addButton();
        const timer = setInterval(addButton, 1000);

        return () => {
            clearInterval(timer);
            document.removeEventListener("keydown", onKey, true);
            closePanel();
            for (const button of document.querySelectorAll(".riftcord-preview-button")) {
                if (button.__riftcordCleanup) button.__riftcordCleanup();
                button.remove();
            }
            ctx.removeCss("previewMessage");
        };
    }
};
