"use strict";
/*
 * RiftCord port of Vencord's FullSearchContext (GPL-3.0-or-later).
 *
 * Vencord replaces the short right-click menu on a search result with the full
 * message menu. RiftCord cannot insert items into Discord's own menu, so this
 * port opens a small menu of its own with the actions a search result lacks:
 *
 *   Copy message link   the /channels/<guild>/<channel>/<message> link
 *   Copy message text   the text of the result
 *   Copy author ID      from the avatar image or the username id
 *   Jump to message     clicks the result's own jump button
 *
 * The menu is a DOM element, removed when it closes and when the plugin stops.
 *
 * RiftCord extras (not in Vencord):
 *   Shift+right-click copies the message link at once, with a small hint.
 *   Options: copyAuthorMention, menuFontSize, autoCloseMs, shiftQuickCopy.
 */

const RESULT = '[class*="searchResult"], li[id^="search-result-"]';
const MENU_ID = "riftcord-search-menu";
const HINT_ID = "riftcord-search-hint";

function clampNum(value, min, max, fallback) {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.min(max, Math.max(min, Math.round(number)));
}

function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
        return navigator.clipboard.writeText(text);
    }
    const area = document.createElement("textarea");
    area.value = text;
    document.body.appendChild(area);
    area.select();
    document.execCommand("copy");
    area.remove();
    return Promise.resolve();
}

function findResult(target) {
    return target && typeof target.closest === "function" ? target.closest(RESULT) : null;
}

function messageLink(row) {
    for (const anchor of row.querySelectorAll('a[href*="/channels/"]')) {
        const href = anchor.getAttribute("href") || "";
        const match = /\/channels\/(\d+)\/(\d+)\/(\d+)/.exec(href);
        if (match) return "https://discord.com/channels/" + match[1] + "/" + match[2] + "/" + match[3];
    }
    return null;
}

function authorId(row) {
    const name = row.querySelector('[id^="message-username-"]');
    if (name) {
        const id = name.id.slice("message-username-".length);
        if (/^\d+$/.test(id)) return id;
    }
    for (const image of row.querySelectorAll("img[src]")) {
        const match = /avatars\/(\d+)\//.exec(image.getAttribute("src") || "");
        if (match) return match[1];
    }
    return null;
}

function messageText(row) {
    const content = row.querySelector('[id^="message-content-"]');
    return content ? content.innerText.trim() : "";
}

module.exports = {
    name: "fullSearchContext",
    displayName: "FullSearchContext",
    description: "Right-click a search result for copy link, copy text, copy author ID and jump.",
    authors: ["Vendicated", "Aria"],

    start(ctx) {
        let menu = null;
        let hint = null;
        let hintTimer = null;
        let closeTimer = null;

        const fontSize = clampNum(ctx.option("menuFontSize", 14), 11, 22, 14);
        const copyAuthorMention = !!ctx.option("copyAuthorMention", false);
        const autoCloseMs = clampNum(ctx.option("autoCloseMs", 0), 0, 30000, 0);
        const shiftQuickCopy = !!ctx.option("shiftQuickCopy", true);

        ctx.css(
            "fullSearchContext",
            [
                "#" + MENU_ID + "{position:fixed;z-index:2147483001;min-width:190px;padding:6px;",
                "border-radius:6px;background:#111214;border:1px solid #2b2d31;",
                "box-shadow:0 8px 20px rgba(0,0,0,.45);font:400 " + fontSize + "px/" + (fontSize + 4) +
                    "px system-ui,sans-serif;color:#dbdee1}",
                "#" + MENU_ID + " button{display:block;width:100%;text-align:left;padding:6px 8px;",
                "border:0;border-radius:4px;background:transparent;color:inherit;font:inherit;cursor:pointer}",
                "#" + MENU_ID + " button:hover{background:#5865f2;color:#fff}",
                "#" + MENU_ID + " button:disabled{color:#6d6f78;cursor:default}",
                "#" + MENU_ID + " button:disabled:hover{background:transparent;color:#6d6f78}",
                "#" + HINT_ID + "{position:fixed;right:16px;bottom:16px;z-index:2147483002;padding:8px 12px;",
                "border-radius:6px;background:#111214;border:1px solid #2b2d31;color:#dbdee1;",
                "font:500 13px/18px system-ui,sans-serif;box-shadow:0 8px 20px rgba(0,0,0,.45)}"
            ].join("")
        );

        function showHint(text) {
            if (hint) hint.remove();
            if (hintTimer) clearTimeout(hintTimer);
            hint = document.createElement("div");
            hint.id = HINT_ID;
            hint.textContent = text;
            document.body.appendChild(hint);
            hintTimer = setTimeout(() => {
                hintTimer = null;
                if (hint) {
                    hint.remove();
                    hint = null;
                }
            }, 1400);
        }

        function close() {
            if (closeTimer) {
                clearTimeout(closeTimer);
                closeTimer = null;
            }
            if (menu) {
                menu.remove();
                menu = null;
            }
            document.removeEventListener("mousedown", onDown, true);
            document.removeEventListener("keydown", onKey, true);
        }

        function onDown(event) {
            if (menu && !menu.contains(event.target)) close();
        }

        function onKey(event) {
            if (event.key === "Escape") close();
        }

        function addItem(label, run, enabled) {
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = label;
            if (!enabled) button.disabled = true;
            button.addEventListener("click", () => {
                close();
                Promise.resolve(run()).catch(error => ctx.log("fullSearchContext action failed:", String(error)));
            });
            menu.appendChild(button);
        }

        const onContext = event => {
            const row = findResult(event.target);
            if (!row) return;

            const link = messageLink(row);
            const author = authorId(row);
            const text = messageText(row);

            // RiftCord extra: Shift+right-click copies the link and skips the menu.
            if (shiftQuickCopy && event.shiftKey && link) {
                event.preventDefault();
                event.stopPropagation();
                close();
                Promise.resolve(copyText(link))
                    .then(() => showHint("Message link copied"))
                    .catch(error => ctx.log("fullSearchContext quick copy failed:", String(error)));
                return;
            }

            event.preventDefault();
            event.stopPropagation();
            close();

            menu = document.createElement("div");
            menu.id = MENU_ID;
            menu.setAttribute("role", "menu");
            document.body.appendChild(menu);

            const x = Math.min(event.clientX, window.innerWidth - 210);
            const y = Math.min(event.clientY, window.innerHeight - 190);
            menu.style.left = Math.max(4, x) + "px";
            menu.style.top = Math.max(4, y) + "px";

            addItem("Copy message link", () => copyText(link), !!link);
            addItem("Copy message text", () => copyText(text), !!text);
            addItem("Copy author ID", () => copyText(author), !!author);
            if (copyAuthorMention) {
                addItem("Copy author mention", () => copyText("<@" + author + ">"), !!author);
            }
            addItem(
                "Jump to message",
                () => {
                    const jump = row.querySelector('[class*="jumpButton"], [aria-label*="Jump"]');
                    if (jump) jump.click();
                    else ctx.log("fullSearchContext: this result has no jump button");
                },
                !!row
            );

            if (autoCloseMs > 0) {
                closeTimer = setTimeout(close, autoCloseMs);
            }

            document.addEventListener("mousedown", onDown, true);
            document.addEventListener("keydown", onKey, true);
        };

        document.addEventListener("contextmenu", onContext, true);
        ctx.log("fullSearchContext ready", { fontSize, copyAuthorMention, autoCloseMs, shiftQuickCopy });

        return () => {
            document.removeEventListener("contextmenu", onContext, true);
            close();
            if (hintTimer) clearTimeout(hintTimer);
            if (hint) hint.remove();
            hint = null;
            ctx.removeCss("fullSearchContext");
        };
    }
};
