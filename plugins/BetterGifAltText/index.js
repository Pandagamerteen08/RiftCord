"use strict";
// Port of Vencord's BetterGifAltText (GPL-3.0-or-later). This file is GPL-3.0-or-later.
//
// Vencord patches Discord's GIF component so the alt text reads
// "GIF - <words from the file name>" instead of "GIF".
//
// RiftCord cannot replace a React component. It sets the same alt text on the
// image elements themselves, which is what a screen reader reads, and is also
// what Discord shows if the image fails to load.

const GIF_SRC = /\.gif(\?|#|$)|tenor\.com|giphy\.com/i;

module.exports = {
    name: "betterGifAltText",
    displayName: "BetterGifAltText",
    description: "GIF alt text says the file name instead of only \"GIF\".",
    authors: ["Vendicated", "RiftCord port"],

    start(ctx) {
        let changed = 0;

        function wordsFrom(url) {
            let text = String(url || "");
            try {
                text = decodeURI(text);
            } catch {
                // A broken URL is still readable as it is.
            }
            const file = text.slice(text.lastIndexOf("/") + 1);
            const name = file
                .replace(/\d/g, "")
                .replace(/\.gif$/i, "")
                .split(/[,\-_ ]+/g)
                .filter(Boolean)
                .slice(0, 20)
                .join(" ");
            return name.length > 300 ? name.slice(0, 300) + "..." : name;
        }

        function altify(img) {
            if (!img || img.dataset.riftcordGifAlt) return;
            const src = img.currentSrc || img.src || "";
            if (!GIF_SRC.test(src)) return;

            const current = (img.getAttribute("alt") || "").trim();
            // Respect a real description; only replace the plain "GIF".
            if (current && current !== "GIF") {
                img.dataset.riftcordGifAlt = "kept";
                return;
            }

            const words = wordsFrom(src);
            if (!words) return;
            img.setAttribute("alt", "GIF - " + words);
            img.dataset.riftcordGifAlt = "set";
            changed++;
        }

        function scan(root) {
            if (!root || root.nodeType !== 1) return;
            if (root.tagName === "IMG") {
                altify(root);
                return;
            }
            if (typeof root.querySelectorAll !== "function") return;
            for (const img of root.querySelectorAll("img")) altify(img);
        }

        const observer = new MutationObserver(records => {
            for (const record of records) {
                for (const node of record.addedNodes) scan(node);
                if (record.type === "attributes" && record.target.tagName === "IMG") altify(record.target);
            }
        });

        scan(document.body || document.documentElement);
        observer.observe(document.body || document.documentElement, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ["src"]
        });

        ctx.log("betterGifAltText ready,", changed, "images described so far");

        return () => observer.disconnect();
    }
};
