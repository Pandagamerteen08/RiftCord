"use strict";
// Port of Vencord's MoreQuickReactions (GPL-3.0-or-later).
//
// Vencord rewrites the number 3 in Discord's message hover menu, so the menu
// shows more than three quick reactions. RiftCord cannot rewrite Discord's
// code, so it reads Discord's own frequently used emoji list and adds the
// missing buttons to the hover bar itself. A click sends the same local
// reaction event Discord sends when you press its own button.

const ROW = 'li[id^="chat-messages-"]';
const ADD_REACTION = 'button[aria-label="Add Reaction"], button[aria-label="Add Reaction…"]';
const MAX = 42;

function rowIds(row) {
    const match = /^chat-messages-(\d+)-(\d+)$/.exec(row.id || "");
    return match ? { channelId: match[1], messageId: match[2] } : null;
}

module.exports = {
    name: "moreQuickReactions",
    displayName: "MoreQuickReactions",
    description: "Shows more than three reactions in the message hover menu.",
    authors: ["iamme", "RiftCord"],

    start(ctx) {
        let emojiStore = null;
        let flux = null;
        let users = null;
        let warned = false;
        let hoverTimer = null;

        ctx.css(
            "moreQuickReactions",
            [
                ".riftcord-quick{display:flex;align-items:center;gap:2px;margin-right:2px}",
                ".riftcord-quick button{width:26px;height:26px;display:inline-flex;align-items:center;",
                "justify-content:center;border:0;background:transparent;border-radius:4px;cursor:pointer;",
                "padding:0;font-size:16px;line-height:1}",
                ".riftcord-quick button:hover{background:var(--background-modifier-hover,rgba(255,255,255,.08))}",
                ".riftcord-quick img{width:18px;height:18px;object-fit:contain}"
            ].join("")
        );

        /** Discord's own emoji list for the hover menu, best effort by name. */
        function quickList() {
            if (!emojiStore) {
                emojiStore =
                    ctx.webpack.findByProps("getFrequentlyUsedEmojis") ||
                    ctx.webpack.findByProps("getFrequentlyUsedReactions") ||
                    ctx.webpack.findByProps("getQuickReactions") ||
                    null;
            }
            if (!emojiStore) return [];
            const count = Math.min(MAX, Math.max(0, Number(ctx.option("reactionCount", 5))));

            for (const method of ["getQuickReactions", "getFrequentlyUsedReactions", "getFrequentlyUsedEmojis"]) {
                const fn = emojiStore[method];
                if (typeof fn !== "function") continue;
                try {
                    const list = fn.call(emojiStore);
                    if (!Array.isArray(list)) continue;
                    return list.slice(0, count);
                } catch {
                    // Try the next name.
                }
            }
            return [];
        }

        function emojiLabel(emoji) {
            if (!emoji) return "";
            return emoji.name || "";
        }

        function buildButton(emoji, ids) {
            const button = document.createElement("button");
            button.type = "button";
            button.title = emojiLabel(emoji);
            button.className = "riftcord-quick-reaction";

            if (emoji.id) {
                const img = document.createElement("img");
                img.src =
                    "https://cdn.discordapp.com/emojis/" +
                    emoji.id +
                    (emoji.animated ? ".gif" : ".png") +
                    "?size=32";
                img.alt = emojiLabel(emoji);
                button.appendChild(img);
            } else {
                button.textContent = emoji.surrogate || emoji.name || "";
            }

            button.addEventListener("click", event => {
                event.preventDefault();
                event.stopPropagation();
                if (!flux) return;
                let userId = null;
                try {
                    const user = users && users.getCurrentUser();
                    userId = user ? user.id : null;
                } catch {
                    userId = null;
                }
                flux.dispatch({
                    type: "MESSAGE_REACTION_ADD",
                    channelId: ids.channelId,
                    messageId: ids.messageId,
                    emoji: {
                        id: emoji.id || null,
                        name: emoji.name || null,
                        animated: !!emoji.animated
                    },
                    userId
                });
            });

            return button;
        }

        function addButtons(row) {
            if (!row || row.querySelector(".riftcord-quick")) return;
            const ids = rowIds(row);
            if (!ids) return;

            const addButton = row.querySelector(ADD_REACTION);
            if (!addButton || !addButton.parentElement) return;

            const list = quickList();
            if (list.length === 0) {
                if (!warned) {
                    warned = true;
                    ctx.log("moreQuickReactions: Discord's quick reaction list not found, no extra buttons");
                }
                return;
            }

            // Discord already draws its own buttons. Add one for each emoji that
            // the visible bar does not show yet, using the emoji name to tell.
            const shown = new Set();
            for (const button of addButton.parentElement.querySelectorAll("button[aria-label]")) {
                shown.add(button.getAttribute("aria-label"));
            }

            const wrap = document.createElement("div");
            wrap.className = "riftcord-quick";
            let added = 0;
            for (const emoji of list) {
                const name = emojiLabel(emoji);
                if (!name || shown.has(name)) continue;
                wrap.appendChild(buildButton(emoji, ids));
                added++;
            }
            if (!added) return;
            addButton.parentElement.insertBefore(wrap, addButton);
        }

        const onOver = event => {
            const target = event.target;
            if (!target || typeof target.closest !== "function") return;
            const row = target.closest(ROW);
            if (!row) return;
            if (hoverTimer) clearTimeout(hoverTimer);
            hoverTimer = setTimeout(() => addButtons(row), 350);
        };

        const onOut = () => {
            if (!hoverTimer) return;
            clearTimeout(hoverTimer);
            hoverTimer = null;
        };

        const stop = ctx.waitFor(
            () => {
                flux = ctx.webpack.findByProps("dispatch", "subscribe") || null;
                users = ctx.webpack.findByProps("getCurrentUser", "getUser") || null;
                emojiStore =
                    ctx.webpack.findByProps("getFrequentlyUsedEmojis") ||
                    ctx.webpack.findByProps("getFrequentlyUsedReactions") ||
                    ctx.webpack.findByProps("getQuickReactions") ||
                    null;
                return flux && emojiStore ? emojiStore : null;
            },
            () => ctx.log("moreQuickReactions ready"),
            {
                interval: 500,
                onTimeout: () => ctx.log("moreQuickReactions: Discord modules not found, plugin idle")
            }
        );

        document.addEventListener("mouseover", onOver, true);
        document.addEventListener("mouseout", onOut, true);

        return () => {
            stop();
            document.removeEventListener("mouseover", onOver, true);
            document.removeEventListener("mouseout", onOut, true);
            if (hoverTimer) clearTimeout(hoverTimer);
            for (const wrap of document.querySelectorAll(".riftcord-quick")) wrap.remove();
            ctx.removeCss("moreQuickReactions");
        };
    }
};
