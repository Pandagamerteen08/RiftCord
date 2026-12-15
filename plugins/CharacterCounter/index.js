"use strict";
/*
 * Port of Vencord's CharacterCounter plugin (GPL-3.0-or-later).
 * This file is GPL-3.0-or-later too.
 *
 * Vencord adds its counter inside Discord's chat input React tree. RiftCord
 * puts a small box next to the same input and follows it with DOM events.
 */

const MAX_WITH_NITRO = 4000; // Discord's higher limit for premium users
const MAX_DEFAULT = 2000;

module.exports = {
    name: "characterCounter",
    displayName: "CharacterCounter",
    description: "Shows how many characters are in the chat box, with a colour near the limit.",
    authors: ["thororen", "creations", "Vencord contributors", "RiftCord"],

    start(ctx) {
        const colorEffects = () => !!ctx.option("colorEffects", true);

        ctx.css(
            "characterCounter",
            [
                ".riftcord-char-counter{font-size:12px;color:var(--text-muted);position:absolute;",
                "bottom:4px;right:11px;pointer-events:none;z-index:2;background:transparent;",
                "transition:color .3s ease}",
                ".riftcord-char-selected{color:var(--brand-500)}"
            ].join("")
        );

        let counter = null;
        let host = null;
        let hostPosition = null;
        let editor = null;

        function maxChars() {
            try {
                const users = ctx.webpack.findByProps("getCurrentUser");
                const user = users && users.getCurrentUser();
                if (user && user.premiumType === 2) return MAX_WITH_NITRO;
            } catch {
                // No user yet, or the store is not loaded. Use the free limit.
            }
            return MAX_DEFAULT;
        }

        function getEditor() {
            const area = document.querySelector('[class*="channelTextArea"]');
            const found = (area || document).querySelector('[role="textbox"][contenteditable="true"]');
            return found || null;
        }

        function textOf(node) {
            if (!node) return "";
            const text = node.textContent || "";
            // Slate holds one <div> per line, so trim the trailing break only.
            return text.replace(/\u200b/g, "");
        }

        function colourFor(percentage) {
            if (!colorEffects()) return "var(--primary-330)";
            if (percentage < 50) return "var(--text-muted)";
            if (percentage < 75) return "var(--yellow-330)";
            if (percentage < 90) return "var(--orange-330)";
            return "var(--red-360)";
        }

        function paint() {
            const text = textOf(editor);
            if (!counter) return;
            if (!text.length) {
                counter.textContent = "";
                counter.style.display = "none";
                return;
            }

            const max = maxChars();
            const percentage = (text.length / max) * 100;
            const selection = document.getSelection();
            const selected =
                selection && editor && editor.contains(selection.anchorNode)
                    ? String(selection).length
                    : 0;

            counter.style.display = "";
            counter.style.color = colourFor(percentage);
            counter.textContent = "";

            if (selected > 0) {
                const part = document.createElement("span");
                part.className = "riftcord-char-selected";
                part.textContent = String(selected);
                counter.append(part, "/");
            }
            counter.append(String(text.length) + "/" + String(max));
        }

        /** Attach the box to the current chat input, or move it there. */
        function place() {
            const found = getEditor();
            if (!found) return;

            if (found !== editor) {
                editor = found;
                host = found.parentElement || found;
                if (host && host.style) {
                    hostPosition = host.style.position;
                    if (getComputedStyle(host).position === "static") {
                        host.style.position = "relative";
                    }
                }
                if (counter && host) host.appendChild(counter);
            }

            if (!counter) {
                counter = document.createElement("div");
                counter.className = "riftcord-char-counter";
                counter.style.display = "none";
                if (host) host.appendChild(counter);
            } else if (host && counter.parentElement !== host) {
                host.appendChild(counter);
            }

            paint();
        }

        const onInput = event => {
            if (!editor) return;
            if (event && event.target && !editor.contains(event.target)) return;
            paint();
        };

        document.addEventListener("input", onInput, true);
        document.addEventListener("keyup", onInput, true);
        document.addEventListener("selectionchange", onInput, true);

        // The composer is rebuilt on channel changes, so check it once a second.
        const timer = setInterval(place, 1000);
        ctx.waitFor(
            () => document.querySelector('[class*="channelTextArea"]'),
            () => {
                place();
                ctx.log("characterCounter ready");
            },
            { interval: 300 }
        );

        return () => {
            clearInterval(timer);
            document.removeEventListener("input", onInput, true);
            document.removeEventListener("keyup", onInput, true);
            document.removeEventListener("selectionchange", onInput, true);
            if (counter && counter.parentElement) counter.parentElement.removeChild(counter);
            if (host && host.style) host.style.position = hostPosition || "";
            counter = null;
            editor = null;
            host = null;
            ctx.removeCss("characterCounter");
        };
    }
};
