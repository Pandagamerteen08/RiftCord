"use strict";
/*
 * RiftCord port of Vencord's ExpressionManager plugin (also known as
 * EmoteCloner / ExpressionCloner). Vencord, GPL-3.0-or-later.
 * This file is GPL-3.0-or-later.
 *
 * Vencord adds items to Discord's own menus: clone an emoji or a sticker into
 * a server you can manage, copy a sticker link, and remove an expression from
 * your recents. RiftCord cannot add items to a React menu, so the same actions
 * are in a small menu of our own on right-click.
 *
 * Cloning needs Discord's upload modal, which is a React component. That part
 * is not here; the copy and open actions are, and so is "remove from recents".
 *
 * Extra, not in Vencord:
 *   * `shiftSkipsMenu` - hold Shift and right-click an emoji or sticker to let
 *     Discord's own menu open instead of ours
 *   * `copyIdItem` - adds a "Copy <kind> ID" row that copies the bare number
 */

const EMOJI_URL = /\/emojis\/(\d+)\.(?:png|gif|webp|avif)/i;
const STICKER_URL = /\/stickers\/(\d+)\.(?:png|gif|json|webp)/i;

function textOf(node) {
    return node && typeof node.textContent === "string" ? node.textContent.trim() : "";
}

module.exports = {
    name: "expressionManager",
    displayName: "ExpressionManager",
    description: "Right-click an emoji or sticker to copy its link, open it, or clear it from recents.",
    authors: ["Vendicated", "Nuckyz", "scattagain", "sadan", "RiftCord"],

    start(ctx) {
        const copyAndOpen = () => !!ctx.option("stickerCopyAndOpen", true);
        const recents = () => !!ctx.option("recents", true);
        const shiftSkipsMenu = () => !!ctx.option("shiftSkipsMenu", true);
        const copyIdItem = () => !!ctx.option("copyIdItem", false);

        let menu = null;
        let menuShadow = null;

        function closeMenu() {
            if (menu) menu.remove();
            if (menuShadow) menuShadow.remove();
            menu = null;
            menuShadow = null;
        }

        function item(label, action) {
            const row = document.createElement("div");
            row.className = "riftcord-em-item";
            row.textContent = label;
            row.addEventListener("click", () => {
                closeMenu();
                try {
                    action();
                } catch (error) {
                    ctx.log("expressionManager: action failed:", String(error));
                }
            });
            menu.appendChild(row);
        }

        async function copy(text) {
            try {
                await navigator.clipboard.writeText(text);
                ctx.log("expressionManager: copied", text);
            } catch (error) {
                ctx.log("expressionManager: cannot copy:", String(error));
            }
        }

        function openMenu(x, y) {
            closeMenu();
            menu = document.createElement("div");
            menu.className = "riftcord-em-menu";
            menu.style.left = Math.min(x, window.innerWidth - 190) + "px";
            menu.style.top = Math.min(y, window.innerHeight - 160) + "px";
            document.body.appendChild(menu);
            menuShadow = document.createElement("div");
            menuShadow.className = "riftcord-em-shadow";
            menuShadow.addEventListener("mousedown", closeMenu);
            document.body.appendChild(menuShadow);
        }

        /** Remove one entry from Discord's frequently used list. */
        function removeFromRecents(kind, id) {
            const actions = ctx.webpack.findByProps("FrecencyUserSettingsActionCreators");
            const creator = actions && actions.FrecencyUserSettingsActionCreators;
            if (!creator || typeof creator.updateAsync !== "function") {
                ctx.log("expressionManager: the frecency API is not in this build");
                return;
            }
            const collection = kind === "sticker" ? "stickerFrecency" : "emojiFrecency";
            const items = kind === "sticker" ? "stickers" : "emojis";
            creator.updateAsync(collection, settings => {
                if (settings && settings[items] && settings[items][id] !== undefined) {
                    delete settings[items][id];
                }
            }, 0);
            ctx.log("expressionManager: removed", kind, id, "from recents");
        }

        const onContextMenu = event => {
            const target = event.target;
            if (!target || !target.closest) return;

            // Do not fight a real Discord menu.
            if (target.closest('[role="menu"]') && !target.closest(".riftcord-em-menu")) return;

            const image =
                (target.tagName === "IMG" ? target : null) ||
                target.querySelector && target.querySelector("img");

            const source = image ? image.src || "" : "";
            const emoji = EMOJI_URL.exec(source);
            const sticker = STICKER_URL.exec(source);

            if (!emoji && !sticker) return;

            const id = emoji ? emoji[1] : sticker[1];
            const kind = emoji ? "emoji" : "sticker";

            // Extra: Shift leaves the click to Discord's own menu.
            if (shiftSkipsMenu() && event.shiftKey) return;

            event.preventDefault();
            event.stopPropagation();
            openMenu(event.clientX, event.clientY);

            const label = textOf(target.closest('[class*="emoji"], [class*="sticker"]')) || kind;
            const linksOn = kind === "emoji" || copyAndOpen();

            if (linksOn) {
                item("Copy " + kind + " link", () => copy(source));
                item("Open " + kind + " link", () => window.open(source, "_blank"));
            }

            if (kind === "emoji") {
                const name = (image.alt || "").replace(/^:|:$/g, "") || label;
                item("Copy emoji markdown", () => copy("<:" + name + ":" + id + ">"));
            }

            if (copyIdItem()) {
                item("Copy " + kind + " ID", () => copy(id));
            }

            if (recents()) {
                item("Remove from Recents", () => removeFromRecents(kind, id));
            }
        };

        ctx.css(
            "expressionManager",
            [
                ".riftcord-em-shadow{position:fixed;inset:0;z-index:2147483001;background:transparent}",
                ".riftcord-em-menu{position:fixed;z-index:2147483002;min-width:180px;padding:6px;",
                "background:#111214;border:1px solid #1f2023;border-radius:6px;",
                "box-shadow:0 8px 16px rgba(0,0,0,.4);font:400 14px/18px system-ui,sans-serif;color:#dbdee1}",
                ".riftcord-em-item{padding:6px 8px;border-radius:4px;cursor:pointer;white-space:nowrap}",
                ".riftcord-em-item:hover{background:#5865f2;color:#fff}"
            ].join("")
        );

        document.addEventListener("contextmenu", onContextMenu, true);
        const onKey = event => {
            if (event.key === "Escape") closeMenu();
        };
        window.addEventListener("keydown", onKey);

        ctx.log("expressionManager: right-click an emoji or sticker to see the copy, open and recents rows");

        return () => {
            document.removeEventListener("contextmenu", onContextMenu, true);
            window.removeEventListener("keydown", onKey);
            closeMenu();
            ctx.removeCss("expressionManager");
        };
    }
};
