"use strict";
// Port of Vencord's NoServerEmojis (GPL-3.0-or-later). RiftCord is under the
// same licence.
//
// Vencord removes server emoji rows inside Discord's autocomplete search
// function. RiftCord does not rewrite Discord's source, so this port finds the
// emoji rows in the open autocomplete menu and hides them with CSS.
//
// Discord draws a server emoji as an image under /emojis/<id>.<ext>. A unicode
// emoji is text, so it is never touched. The id maps to one server through the
// emoji store, which is how the "current server only" option can work.
//
// RiftCord extras over Vencord:
//   - allowedGuilds: servers in this list always keep their emojis visible.
//   - scanDelayMs: how long to wait before a menu rescan (default 120).
//   - RiftCord.noServerEmojis.count() shows how many rows are hidden right now.

const HIDDEN = "riftcord-hide-emoji";
const IMAGE = /\/emojis\/(\d+)\.(?:webp|png|gif|avif)/;
const MENU = '[class*="autocomplete"], [id*="autocomplete"], [role="listbox"]';

module.exports = {
    name: "noServerEmojis",
    displayName: "NoServerEmojis",
    description: "Hides server emojis in the autocomplete menu, or shows only the current server's.",
    authors: ["UlyssesZhan", "RiftCord"],

    start(ctx) {
        const mode = () => String(ctx.option("shownEmojis", "onlyUnicode"));
        const allowed = () =>
            String(ctx.option("allowedGuilds", "") || "").split(/[\s,]+/).filter(Boolean);
        const delay = () => {
            const value = Number(ctx.option("scanDelayMs", 120));
            return Number.isFinite(value) && value >= 20 ? value : 120;
        };
        let hiddenCount = 0;

        let emojiStore = null;
        let guildStore = null;

        function lookups() {
            if (!emojiStore) emojiStore = ctx.webpack.findByProps("getCustomEmojiById");
            if (!guildStore) {
                guildStore =
                    ctx.webpack.findByProps("getSelectedGuildId") ||
                    ctx.webpack.findByProps("getGuildId");
            }
            return { emojiStore, guildStore };
        }

        function currentGuildId() {
            const { guildStore } = lookups();
            try {
                if (!guildStore) return null;
                if (typeof guildStore.getSelectedGuildId === "function") return guildStore.getSelectedGuildId();
                if (typeof guildStore.getGuildId === "function") return guildStore.getGuildId();
            } catch {
                // The store may not be ready.
            }
            return null;
        }

        function guildOfEmoji(id) {
            const { emojiStore } = lookups();
            try {
                const emoji = emojiStore && emojiStore.getCustomEmojiById(id);
                return emoji ? emoji.guildId : null;
            } catch {
                return null;
            }
        }

        /** Should this server emoji be hidden? Unicode emoji never get here. */
        function hide(guildId) {
            const shown = mode();
            if (shown === "all") return false;
            if (guildId != null && allowed().includes(String(guildId))) return false;
            if (shown === "onlyUnicode") return true;
            if (shown === "currentServer") {
                const current = currentGuildId();
                // Unknown guild: keep the row rather than hide a correct one.
                if (guildId == null || current == null) return false;
                return guildId !== current;
            }
            return false;
        }

        function rowOf(image) {
            const option = image.closest('[role="option"]');
            if (option) return option;
            let node = image.parentElement;
            for (let step = 0; step < 2 && node && node.parentElement; step++) {
                node = node.parentElement;
            }
            return node;
        }

        function clearMarks() {
            for (const node of document.querySelectorAll("." + HIDDEN)) {
                node.classList.remove(HIDDEN);
            }
        }

        function scan() {
            const images = document.querySelectorAll('img[src*="/emojis/"]');
            let marked = 0;
            for (const image of images) {
                if (marked > 300) break;
                const match = IMAGE.exec(image.getAttribute("src") || "");
                if (!match) continue;
                if (!image.closest(MENU)) continue;
                if (!hide(guildOfEmoji(match[1]))) continue;
                const row = rowOf(image);
                if (!row || row.classList.contains(HIDDEN)) continue;
                row.classList.add(HIDDEN);
                marked++;
            }
            hiddenCount = marked;
            return marked;
        }

        ctx.css(
            "noServerEmojis",
            "." + HIDDEN + "{display:none!important}"
        );

        // The menu is rebuilt on every keystroke, so one pass is not enough.
        let timer = null;
        const queue = () => {
            if (timer) return;
            timer = setTimeout(() => {
                timer = null;
                clearMarks();
                scan();
            }, delay());
        };

        const observer = new MutationObserver(queue);
        observer.observe(document.body || document.documentElement, {
            childList: true,
            subtree: true
        });

        // A channel switch can change the guild, so the marks must be redone.
        const stopStore = ctx.waitFor(
            () => ctx.webpack.findByProps("addChangeListener", "removeChangeListener"),
            flux => {
                const onChange = () => queue();
                try {
                    flux.addChangeListener(onChange);
                } catch (error) {
                    ctx.log("noServerEmojis: cannot watch channel changes:", String(error));
                }
            },
            { interval: 500, timeout: 20_000 }
        );

        queue();

        // Extra: a console helper that reports the hidden count.
        const helper = { count: () => hiddenCount };
        const namespace = (window.RiftCord = window.RiftCord || {});
        namespace.noServerEmojis = helper;

        return () => {
            stopStore();
            observer.disconnect();
            if (timer) clearTimeout(timer);
            if (namespace.noServerEmojis === helper) delete namespace.noServerEmojis;
            clearMarks();
            hiddenCount = 0;
            ctx.removeCss("noServerEmojis");
        };
    }
};
