"use strict";
// Port of Vencord's BetterGifAltText (GPL-3.0-or-later).
//
// Vencord patches Discord's GIF component so the alt text reads
// "GIF - <words from the file name>" instead of "GIF".
//
// RiftCord sets the same alt text on the image elements themselves, which is
// what a screen reader reads and what Discord shows if the image fails.
//
// Extra over Vencord:
//   * `includeSource` adds the host: "(Tenor)" or "(Giphy)" or "(GIF file)".
//   * `maxLength` caps the description length (default 300).
//   * A `title` tooltip is added when the image has none, so a hover shows the
//     description too, and RiftCord.betterGifAltText.fixAll() re-scans the page.

const GIF_SRC = /\.gif(\?|#|$)|tenor\.com|giphy\.com/i;

function hostOf(url) {
    const text = String(url || "");
    if (/tenor\.com/i.test(text)) return "Tenor";
    if (/giphy\.com/i.test(text)) return "Giphy";
    return "GIF file";
}

module.exports = {
    name: "betterGifAltText",
    displayName: "BetterGifAltText",
    description: "GIF alt text says the file name instead of only \"GIF\".",
    authors: ["Vendicated", "RiftCord port"],

    start(ctx) {
        let changed = 0;

        // New options.
        const includeSource = ctx.option("includeSource", false) === true;
        const maxLength = Math.max(20, Math.min(1000, Number(ctx.option("maxLength", 300)) || 300));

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
            return name;
        }

        function describe(src) {
            const words = wordsFrom(src);
            let text = words ? "GIF - " + words : "";
            if (includeSource) text = text + (text ? " " : "GIF") + "(" + hostOf(src) + ")";
            return text.length > maxLength ? text.slice(0, maxLength - 3) + "..." : text;
        }

        function altify(img) {
            if (!img || img.dataset.riftcordGifAlt) return;
            const src = img.currentSrc || img.src || "";
            if (!GIF_SRC.test(src)) return;

            const current = (img.getAttribute("alt") || "").trim();
            // Respect a real description; only replace the plain "GIF" or nothing.
            if (current && current !== "GIF") {
                img.dataset.riftcordGifAlt = "kept";
                return;
            }

            const text = describe(src);
            if (!text) return;
            img.setAttribute("alt", text);
            img.dataset.riftcordGifAlt = "set";
            // New: a tooltip when the image has none of its own.
            if (!img.getAttribute("title")) {
                img.setAttribute("title", text);
                img.dataset.riftcordGifAltTitle = "set";
            }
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

        // New: console helper to rescan a whole page after a big change.
        try {
            globalThis.RiftCord = globalThis.RiftCord || {};
            globalThis.RiftCord.betterGifAltText = {
                fixAll: () => {
                    scan(document.body || document.documentElement);
                    return changed;
                },
                count: () => changed
            };
        } catch {
            // Console helper only.
        }

        ctx.log("betterGifAltText ready,", changed, "images described so far");

        return () => {
            observer.disconnect();
            // Remove the tooltips this plugin added; keep the alt text, which
            // describes the picture and does no harm.
            for (const img of document.querySelectorAll('img[data-riftcord-gif-alt-title="set"]')) {
                if (img.dataset.riftcordGifAltTitle === "set") {
                    img.removeAttribute("title");
                    delete img.dataset.riftcordGifAltTitle;
                }
            }
            try {
                if (globalThis.RiftCord) delete globalThis.RiftCord.betterGifAltText;
            } catch {
                // Nothing to undo.
            }
        };
    }
};
