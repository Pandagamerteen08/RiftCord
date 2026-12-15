"use strict";
/*
 * RiftCord port of Vencord's HideMedia plugin (folder hideAttachments).
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord wraps Discord's attachment renderer and puts a button in the message
 * popover. RiftCord cannot replace a component, so it adds a small chip at the
 * end of a message that has media, and hides the media with one CSS class.
 * The hidden ids are kept in <dataDir>/hideAttachments/hidden.json.
 */

const FILE = "hideAttachments";
const ROW = 'li[id^="chat-messages-"]';
const ACCESSORIES = '[id^="message-accessories-"]';

function readIds(ctx) {
    const file = ctx.path.join(ctx.dataDir, FILE, "hidden.json");
    try {
        const text = ctx.fs.readFileSync(file, "utf8");
        const list = JSON.parse(text);
        return new Set(Array.isArray(list) ? list.filter(id => typeof id === "string") : []);
    } catch {
        return new Set();
    }
}

function writeIds(ctx, ids) {
    const file = ctx.path.join(ctx.dataDir, FILE, "hidden.json");
    try {
        ctx.fs.mkdirSync(ctx.path.dirname(file), { recursive: true });
        ctx.fs.writeFileSync(file, JSON.stringify([...ids]));
    } catch (error) {
        ctx.log("hideAttachments: cannot save the list:", String(error));
    }
}

function rowId(row) {
    const match = /^chat-messages-(\d+)-(\d+)$/.exec(row.id || "");
    return match ? { channelId: match[1], messageId: match[2] } : null;
}

function hasMedia(row) {
    const box = row.querySelector(ACCESSORIES);
    if (!box) return false;
    return !!box.querySelector(
        'img, video, audio, [class*="attachment" i], [class*="embed" i], [class*="sticker" i]'
    );
}

module.exports = {
    name: "hideAttachments",
    displayName: "HideAttachments",
    description: "Hides the attachments and embeds of one message, and keeps them hidden after a restart.",
    authors: ["Vendicated and Vencord contributors", "RiftCord"],
    // Vencord renamed this plugin to HideMedia. Both keys are listed, so an
    // imported settings file with hideMedia still finds the same plugin.
    aliases: ["hideMedia"],

    start(ctx) {
        const hidden = readIds(ctx);
        const pending = new Set();
        let flushTimer = null;

        ctx.css(
            "hideAttachments",
            [
                "li.riftcord-media-hidden " + ACCESSORIES + "{display:none!important}",
                ".riftcord-media-chip{display:inline-block;margin:2px 0 0 4px;padding:0 6px;",
                "font-size:11px;line-height:16px;border-radius:4px;cursor:pointer;",
                "color:var(--text-muted);border:1px solid var(--background-modifier-accent);",
                "background:transparent}",
                ".riftcord-media-chip:hover{color:var(--text-normal);",
                "border-color:var(--interactive-active)}"
            ].join("")
        );

        function paint(row) {
            const ids = rowId(row);
            if (!ids) return;

            const isHidden = hidden.has(ids.messageId);
            row.classList.toggle("riftcord-media-hidden", isHidden);

            let chip = row.querySelector(".riftcord-media-chip");
            if (!isHidden && !hasMedia(row)) {
                if (chip) chip.remove();
                return;
            }

            if (!chip) {
                chip = document.createElement("span");
                chip.className = "riftcord-media-chip";
                chip.setAttribute("role", "button");
                chip.addEventListener("click", event => {
                    event.preventDefault();
                    event.stopPropagation();
                    toggle(ids);
                });
                row.appendChild(chip);
            }

            chip.textContent = isHidden ? "Media hidden - show" : "Hide media";
            chip.title = isHidden
                ? "Click to show the attachments again"
                : "Click to hide the attachments of this message";
        }

        function toggle(ids) {
            if (hidden.has(ids.messageId)) hidden.delete(ids.messageId);
            else hidden.add(ids.messageId);
            writeIds(ctx, hidden);
            for (const row of document.querySelectorAll(ROW)) {
                const rowIds = rowId(row);
                if (rowIds && rowIds.messageId === ids.messageId) paint(row);
            }
            ctx.log("hideAttachments:", hidden.has(ids.messageId) ? "hidden" : "shown", ids.messageId);
        }

        function schedule() {
            if (flushTimer) return;
            flushTimer = setTimeout(() => {
                flushTimer = null;
                const rows = pending;
                pending.clear();
                for (const row of rows) {
                    try {
                        paint(row);
                    } catch (error) {
                        ctx.log("hideAttachments: paint failed:", String(error));
                    }
                }
            }, 150);
        }

        const observer = new MutationObserver(records => {
            for (const record of records) {
                for (const node of record.addedNodes) {
                    if (node.nodeType !== 1) continue;
                    if (node.matches && node.matches(ROW)) pending.add(node);
                    if (node.querySelectorAll) {
                        for (const row of node.querySelectorAll(ROW)) pending.add(row);
                    }
                }
            }
            if (pending.size) schedule();
        });

        observer.observe(document.body || document.documentElement, { childList: true, subtree: true });

        // Messages that are already on screen.
        for (const row of document.querySelectorAll(ROW)) pending.add(row);
        schedule();

        return () => {
            observer.disconnect();
            if (flushTimer) clearTimeout(flushTimer);
            pending.clear();
            for (const row of document.querySelectorAll(ROW)) {
                row.classList.remove("riftcord-media-hidden");
            }
            for (const chip of document.querySelectorAll(".riftcord-media-chip")) chip.remove();
            ctx.removeCss("hideAttachments");
        };
    }
};
