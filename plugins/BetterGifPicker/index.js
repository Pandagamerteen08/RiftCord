"use strict";
// Port of Vencord's BetterGifPicker (GPL-3.0-or-later). This file is GPL-3.0-or-later.
//
// Vencord patches the GIF picker source so its starting category is
// "Favorites" instead of nothing.
//
// RiftCord cannot set that React state from outside. It watches for the picker
// to open and clicks the Favorites tab once, which gives the same view.

const PICKER = '[class*="gifPicker" i], [class*="gif-picker" i], [aria-label*="GIF" i]';
const TAB_TEXT = ["favorites", "favourites"];

module.exports = {
    name: "betterGifPicker",
    displayName: "BetterGifPicker",
    description: "Opens the GIF picker on your favourite GIFs.",
    authors: ["Samwich", "RiftCord port"],

    start(ctx) {
        let clickedIn = null;

        function pickerFor(node) {
            if (!node || node.nodeType !== 1) return null;
            if (typeof node.closest === "function") {
                const own = node.closest(PICKER);
                if (own) return own;
            }
            return null;
        }

        function clickFavorites(picker) {
            if (!picker) return false;
            // One click per open. A picker that disappears clears this.
            if (clickedIn === picker) return false;

            const candidates = picker.querySelectorAll('div[role="tab"], button, div[role="button"]');
            for (const item of candidates) {
                const text = (item.textContent || "").trim().toLowerCase();
                if (!TAB_TEXT.includes(text)) continue;
                if (item.getAttribute("aria-selected") === "true") {
                    clickedIn = picker;
                    return false;
                }
                item.click();
                clickedIn = picker;
                ctx.log("betterGifPicker: opened on Favorites");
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
                clickFavorites(picker);
            }, 120);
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

        return () => observer.disconnect();
    }
};
