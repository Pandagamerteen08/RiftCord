"use strict";
/*
 * RiftCord port of Vencord's CopyUserURLs plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord adds a "Copy User URL" item to Discord's user context menu.
 * RiftCord has no way to add a menu item, so this draws one small button next
 * to the mouse on a right-click over a user. It needs no Discord module: the
 * user id comes from the DOM.
 *
 * RiftCord additions on top of Vencord:
 *   - `format`: what the copy writes: a hidden mention `<https://discord.com/users/id>`
 *     (default), the plain URL, the bare id, or markdown `[id](url)`
 *   - `showUserIdItem`: add a second row that copies the bare id
 *   - `menuSeconds`: how long the little menu stays before it hides
 */

const MENU_ID = "riftcord-copy-user-url";

/** Find a user id near the element that was right-clicked. */
function userIdFrom(element) {
    if (!element || typeof element.closest !== "function") return null;

    // Member list row: data-list-item-id="members-<guild>-<user>"
    const row = element.closest('[data-list-item-id^="members-"]');
    if (row) {
        const id = row.getAttribute("data-list-item-id").split("-").pop();
        if (/^\d{5,}$/.test(id)) return id;
    }

    // Message author or avatar: id="message-username-<id>"
    const named = element.closest('[id^="message-username-"],[id^="message-avatar-"]');
    if (named) {
        const match = /(\d{5,})$/.exec(named.id || "");
        if (match) return match[1];
    }

    // Avatar picture: https://cdn.discordapp.com/avatars/<id>/<hash>.png
    const image = element.closest("img");
    if (image && image.src) {
        const match = /\/avatars\/(\d{5,})\//.exec(image.src);
        if (match) return match[1];
    }

    const flagged = element.closest("[data-user-id]");
    if (flagged) return flagged.getAttribute("data-user-id");

    return null;
}

/** Build the clipboard text for one format. */
function formatUrl(userId, format) {
    const url = "https://discord.com/users/" + userId;
    switch (String(format).toLowerCase()) {
        case "plain":
        case "url":
            return url;
        case "id":
            return userId;
        case "markdown":
            return "[" + userId + "](" + url + ")";
        default:
            return "<" + url + ">";
    }
}

function copyText(text) {
    try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text);
            return true;
        }
    } catch {
        // Fall through to the old path.
    }

    try {
        const area = document.createElement("textarea");
        area.value = text;
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand("copy");
        area.remove();
        return ok;
    } catch {
        return false;
    }
}

module.exports = {
    name: "copyUserURLs",
    displayName: "CopyUserURLs",
    description: "Right-click a user to copy <https://discord.com/users/id>.",
    authors: ["castdrian", "RiftCord"],

    start(ctx) {
        let menu = null;
        let hideTimer = null;

        // New RiftCord options. Defaults keep the old behaviour.
        const format = String(ctx.option("format", "mention") || "mention");
        const showUserIdItem = ctx.option("showUserIdItem", true) !== false;
        const rawSeconds = Number(ctx.option("menuSeconds", 4));
        const menuMs = Number.isFinite(rawSeconds) && rawSeconds > 0 ? Math.min(rawSeconds, 30) * 1000 : 4000;

        ctx.css(
            "copyUserURLs",
            [
                "#" + MENU_ID + "{position:fixed;z-index:2147483000;background:#111214;",
                "border:1px solid #2b2d31;border-radius:6px;box-shadow:0 8px 16px rgba(0,0,0,.4);",
                "font:500 14px/20px system-ui,sans-serif;color:#dbdee1;cursor:pointer}",
                "#" + MENU_ID + " div{padding:8px 12px;white-space:nowrap}",
                "#" + MENU_ID + " div:hover{background:#4752c4;color:#fff}"
            ].join("")
        );

        function hide() {
            if (hideTimer) clearTimeout(hideTimer);
            hideTimer = null;
            if (menu) {
                menu.remove();
                menu = null;
            }
        }

        function addItem(label, text) {
            const item = document.createElement("div");
            item.textContent = label;
            item.addEventListener("click", event => {
                event.preventDefault();
                event.stopPropagation();
                ctx.log(copyText(text) ? "copied " + label.toLowerCase() : "copy failed", text);
                hide();
            });
            menu.appendChild(item);
        }

        function show(x, y, userId) {
            hide();
            menu = document.createElement("div");
            menu.id = MENU_ID;

            addItem("Copy User URL", formatUrl(userId, format));
            // New behaviour: a second row that copies the bare id.
            if (showUserIdItem) addItem("Copy User ID", userId);

            const height = showUserIdItem ? 92 : 60;
            menu.style.left = Math.min(x, (window.innerWidth || 1280) - 190) + "px";
            menu.style.top = Math.min(y, (window.innerHeight || 720) - height) + "px";
            document.body.appendChild(menu);
            hideTimer = setTimeout(hide, menuMs);
        }

        const onContextMenu = event => {
            const userId = userIdFrom(event.target);
            if (!userId) return;
            event.preventDefault();
            event.stopPropagation();
            show(event.clientX, event.clientY, userId);
        };

        const onOtherClick = event => {
            if (menu && !menu.contains(event.target)) hide();
        };

        // Capture phase, so Discord's own menu does not open under ours.
        document.addEventListener("contextmenu", onContextMenu, true);
        document.addEventListener("mousedown", onOtherClick, true);
        window.addEventListener("blur", hide);

        return () => {
            document.removeEventListener("contextmenu", onContextMenu, true);
            document.removeEventListener("mousedown", onOtherClick, true);
            window.removeEventListener("blur", hide);
            hide();
            ctx.removeCss("copyUserURLs");
        };
    }
};
