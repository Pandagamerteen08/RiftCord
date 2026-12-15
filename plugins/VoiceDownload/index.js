"use strict";
/*
 * RiftCord port of Vencord's VoiceDownload plugin. Original: Vencord,
 * GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord adds a download link inside the voice message player.
 * RiftCord cannot patch that component, so it adds the same link next to the
 * player. In the Discord desktop window the link opens the file in the
 * browser, which is what Vencord does too; the browser saves it.
 *
 * RiftCord extras: `iconSize` (14-32 px), `dimUntilHover` (link is faint until
 * the pointer is on it) and `shiftClickCopies` (Shift+click copies the voice
 * file link to the clipboard instead of opening it).
 */

const LINK_CLASS = "riftcord-voice-download";
const ICON =
    '<svg height="20" width="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' +
    '<path d="M12 2a1 1 0 0 1 1 1v10.59l3.3-3.3a1 1 0 1 1 1.4 1.42l-5 5a1 1 0 0 1-1.4 0l-5-5a1 1 0 1 1 1.4-1.42l3.3 3.3V3a1 1 0 0 1 1-1Z' +
    'M3 20a1 1 0 1 0 0 2h18a1 1 0 1 0 0-2H3Z"/></svg>';

module.exports = {
    name: "voiceDownload",
    displayName: "VoiceDownload",
    description: "Adds a download link to every voice message.",
    authors: ["puv", "RiftCord"],

    start(ctx) {
        const size = (() => {
            const value = Number(ctx.option("iconSize", 20));
            return Number.isFinite(value) ? Math.min(32, Math.max(14, Math.round(value))) : 20;
        })();
        const dimUntilHover = !!ctx.option("dimUntilHover", false);
        const shiftCopies = !!ctx.option("shiftClickCopies", true);

        function addLink(audio) {
            if (audio.dataset.riftcordDownload) return;
            const src = audio.currentSrc || audio.src;
            if (!src) return;
            audio.dataset.riftcordDownload = "1";

            const holder = audio.parentElement || audio;
            const link = document.createElement("a");
            link.className = LINK_CLASS;
            link.href = src;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            link.title = "Download voice message";
            link.setAttribute("aria-label", "Download voice message");
            link.innerHTML = ICON;
            const svg = link.querySelector("svg");
            if (svg) {
                svg.setAttribute("width", String(size));
                svg.setAttribute("height", String(size));
            }
            link.addEventListener("click", event => {
                // Do not press play or open the message menu.
                event.stopPropagation();
                // RiftCord extra: Shift+click copies the file link.
                if (event.shiftKey && shiftCopies) {
                    event.preventDefault();
                    try {
                        if (navigator.clipboard && navigator.clipboard.writeText) {
                            navigator.clipboard.writeText(src)
                                .then(() => ctx.log("voiceDownload: link copied"))
                                .catch(() => ctx.log("voiceDownload: link", src));
                        } else {
                            ctx.log("voiceDownload: link", src);
                        }
                    } catch {
                        ctx.log("voiceDownload: link", src);
                    }
                }
            });

            holder.appendChild(link);
        }

        function scan(root) {
            if (!root || !root.querySelectorAll) return;
            for (const audio of root.querySelectorAll("li[id^=\"chat-messages-\"] audio")) {
                addLink(audio);
            }
        }

        const observer = new MutationObserver(records => {
            for (const record of records) {
                for (const node of record.addedNodes) {
                    if (node.nodeType !== 1) continue;
                    if (node.tagName === "AUDIO") addLink(node);
                    else scan(node);
                }
            }
        });

        ctx.css(
            "voiceDownload",
            [
                "." + LINK_CLASS + "{display:inline-flex;align-items:center;justify-content:center;",
                "width:" + (size + 2) + "px;height:" + (size + 2) + "px;margin-left:4px;",
                "color:var(--interactive-icon-default,#b5bac1);cursor:pointer;vertical-align:middle;",
                dimUntilHover ? "opacity:.4;transition:opacity .12s ease}" : "opacity:1}",
                dimUntilHover ? "." + LINK_CLASS + ":hover,message:hover ." + LINK_CLASS + "{opacity:1}" : "",
                "." + LINK_CLASS + ":hover{color:var(--interactive-icon-active,#dbdee1)}"
            ].join("")
        );

        scan(document);
        observer.observe(document.body || document.documentElement, { childList: true, subtree: true });
        ctx.log("voiceDownload ready");

        return () => {
            observer.disconnect();
            for (const link of document.querySelectorAll("." + LINK_CLASS)) link.remove();
            for (const audio of document.querySelectorAll("audio[data-riftcord-download]")) {
                delete audio.dataset.riftcordDownload;
            }
            ctx.removeCss("voiceDownload");
        };
    }
};
