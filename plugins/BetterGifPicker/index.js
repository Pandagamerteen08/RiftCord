"use strict";
// Port of Vencord's BetterGifPicker (GPL-3.0-or-later).
//
// Vencord patches the GIF picker source so its starting category is
// "Favorites" instead of nothing.
//
// RiftCord cannot set that React state from outside. It watches for the picker
// to open and clicks the wanted tab once, which gives the same view.
//
// Extra over Vencord:
//   * `defaultSection` picks the tab by name: "favorites" (default), "trending"
//     or "recent".
//   * `rememberLastSection` keeps the tab you picked last and uses it next time.
//   * `openDelayMs` sets how long to wait for the tabs to be drawn (120 ms).
//   * RiftCord.betterGifPicker.section() says which tab it will pick.

const PICKER = '[class*="gifPicker" i], [class*="gif-picker" i], [aria-label*="GIF" i]';
const SECTION_TEXT = {
    favorites: ["favorites", "favourites"],
    trending: ["trending", "trending gifs", "popular"],
    recent: ["recent", "recently used"]
};

module.exports = {
    name: "betterGifPicker",
    displayName: "BetterGifPicker",
    description: "Opens the GIF picker on your favourite GIFs.",
    authors: ["Samwich", "RiftCord port"],

    start(ctx) {
        let clickedIn = null;

        // New options.
        const defaultSection = String(ctx.option("defaultSection", "favorites") || "favorites").toLowerCase();
        const rememberLastSection = ctx.option("rememberLastSection", false) === true;
        const openDelayMs = Math.max(0, Math.min(2000, Number(ctx.option("openDelayMs", 120)) || 120));

        let lastSection = SECTION_TEXT[defaultSection] ? defaultSection : "favorites";

        function pickerFor(node) {
            if (!node || node.nodeType !== 1) return null;
            if (typeof node.closest === "function") {
                const own = node.closest(PICKER);
                if (own) return own;
            }
            return null;
        }

        function textOf(item) {
            return (item.textContent || "").trim().toLowerCase();
        }

        /** Work out which tab to press, and remember the one the user picked. */
        function wantedSection(picker) {
            if (!rememberLastSection) return lastSection;
            const tabs = picker.querySelectorAll('div[role="tab"], button, div[role="button"]');
            for (const item of tabs) {
                if (item.getAttribute("aria-selected") !== "true") continue;
                const text = textOf(item);
                for (const [key, words] of Object.entries(SECTION_TEXT)) {
                    if (words.includes(text)) lastSection = key;
                }
            }
            return lastSection;
        }

        function clickSection(picker) {
            if (!picker) return false;
            // One click per open. A picker that disappears clears this.
            if (clickedIn === picker) return false;

            const wanted = wantedSection(picker);
            const words = SECTION_TEXT[wanted] || SECTION_TEXT.favorites;
            const candidates = picker.querySelectorAll('div[role="tab"], button, div[role="button"]');
            for (const item of candidates) {
                const text = textOf(item);
                if (!words.includes(text)) continue;
                if (item.getAttribute("aria-selected") === "true") {
                    clickedIn = picker;
                    return false;
                }
                item.click();
                clickedIn = picker;
                ctx.log("betterGifPicker: opened on", wanted);
                return true;
            }
            return false;
        }

        function scan(node) {
            const picker = pickerFor(node);
            if (!picker) return;
            // The tabs are drawn a moment after the container.
            setTimeout(() => {
                if (!picker.isConnected) return;
                clickSection(picker);
            }, openDelayMs);
        }

        function checkGone() {
            if (clickedIn && !clickedIn.isConnected) clickedIn = null;
        }

        const observer = new MutationObserver(records => {
            for (const record of records) {
                for (const node of record.addedNodes) scan(node);
            }
            checkGone();
        });

        observer.observe(document.body || document.documentElement, {
            childList: true,
            subtree: true
        });

        // A picker that is already open when the plugin starts.
        for (const picker of document.querySelectorAll(PICKER)) scan(picker);

        // New: console helper that shows and sets the section.
        try {
            globalThis.RiftCord = globalThis.RiftCord || {};
            globalThis.RiftCord.betterGifPicker = {
                section: () => lastSection,
                setSection: name => {
                    const key = String(name || "").toLowerCase();
                    if (!SECTION_TEXT[key]) return false;
                    lastSection = key;
                    return true;
                }
            };
        } catch {
            // Console helper only.
        }

        return () => {
            observer.disconnect();
            try {
                if (globalThis.RiftCord) delete globalThis.RiftCord.betterGifPicker;
            } catch {
                // Nothing to undo.
            }
        };
    }
};
