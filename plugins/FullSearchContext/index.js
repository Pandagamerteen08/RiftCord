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
 */

const RESULT = '[class*="searchResult"], li[id^="search-result-"]';
const MENU_ID = "riftcord-search-menu";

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

        ctx.css(
            "fullSearchContext",
            [
                "#" + MENU_ID + "{position:fixed;z-index:2147483001;min-width:190px;padding:6px;",
                "border-radius:6px;background:#111214;border:1px solid #2b2d31;",
                "box-shadow:0 8px 20px rgba(0,0,0,.45);font:400 14px/18px system-ui,sans-serif;color:#dbdee1}",
                "#" + MENU_ID + " button{display:block;width:100%;text-align:left;padding:6px 8px;",
                "border:0;border-radius:4px;background:transparent;color:inherit;font:inherit;cursor:pointer}",
                "#" + MENU_ID + " button:hover{background:#5865f2;color:#fff}",
                "#" + MENU_ID + " button:disabled{color:#6d6f78;cursor:default}",
                "#" + MENU_ID + " button:disabled:hover{background:transparent;color:#6d6f78}"
            ].join("")
        );

        function close() {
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

            event.preventDefault();
            event.stopPropagation();
            close();

            const link = messageLink(row);
            const author = authorId(row);
            const text = messageText(row);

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
            addItem(
                "Jump to message",
                () => {
                    const jump = row.querySelector('[class*="jumpButton"], [aria-label*="Jump"]');
                    if (jump) jump.click();
                    else ctx.log("fullSearchContext: this result has no jump button");
                },
                !!row
            );

            document.addEventListener("mousedown", onDown, true);
            document.addEventListener("keydown", onKey, true);
        };

        document.addEventListener("contextmenu", onContext, true);
        ctx.log("fullSearchContext ready");

        return () => {
            document.removeEventListener("contextmenu", onContext, true);
            close();
            ctx.removeCss("fullSearchContext");
        };
    }
};
