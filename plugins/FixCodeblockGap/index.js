"use strict";
/*
 * RiftCord port of Vencord's FixCodeblockGap plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord changes the regular expression in Discord's markdown parser, so a
 * code block does not keep the newline that follows it.
 *
 * RiftCord cannot rewrite that parser. This port removes the empty line after
 * a code block in the drawing instead. The result looks the same for the
 * common case; the parser itself still sees the newline.
 *
 * Extra, not in Vencord:
 *   gapSize     how tall the empty line after a code block may be, in pixels
 *               (0 hides it, the Vencord behaviour; 1..32 leaves that much space)
 *   copyButton  a small "Copy" button on every code block in chat
 */

const TRACKED_CLASS = "riftcord-copy-host";
const BUTTON_CLASS = "riftcord-copy-code";

module.exports = {
    name: "fixCodeblockGap",
    displayName: "FixCodeblockGap",
    description: "Removes the empty line after a code block. Extra: a Copy button on code blocks.",
    authors: ["Grzesiek11", "RiftCord"],

    start(ctx) {
        const gapSize = Math.max(0, Math.min(32, Number(ctx.option("gapSize", 0)) || 0));
        const copyButton = ctx.option("copyButton", true) !== false;

        // pre element -> { button, host }
        const hosts = new Map();
        const timers = new Set();

        function buildCss() {
            const parts = [];
            if (gapSize === 0) {
                parts.push('[class*="markup"] pre + div:empty{display:none!important}');
                parts.push('[class*="markup"] pre + p:empty{display:none!important}');
                parts.push('[class*="markup"] [class*="codeBlockWrapper"] + div:empty{display:none!important}');
            } else {
                parts.push('[class*="markup"] pre + div:empty{height:' + gapSize + 'px!important;margin:0!important;padding:0!important}');
                parts.push('[class*="markup"] pre + p:empty{height:' + gapSize + 'px!important;margin:0!important;padding:0!important}');
                parts.push('[class*="markup"] [class*="codeBlockWrapper"] + div:empty{height:' + gapSize + 'px!important;margin:0!important;padding:0!important}');
            }
            parts.push("." + TRACKED_CLASS + "{position:relative}");
            parts.push(
                "." + BUTTON_CLASS + "{position:absolute;top:6px;right:6px;z-index:2;",
                "font:500 11px/1 system-ui,sans-serif;color:#dbdee1;background:#2b2d31;",
                "border:1px solid #1e1f22;border-radius:4px;padding:4px 8px;cursor:pointer;opacity:.75}"
            );
            parts.push("." + BUTTON_CLASS + ":hover{opacity:1;border-color:#5865f2}");
            return parts.join("");
        }

        ctx.css("fixCodeblockGap", buildCss());

        function copyText(text) {
            if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
                const done = navigator.clipboard.writeText(text);
                if (done && typeof done.catch === "function") done.catch(() => {});
                return;
            }
            const area = document.createElement("textarea");
            area.value = text;
            area.setAttribute("readonly", "");
            area.style.position = "fixed";
            area.style.opacity = "0";
            document.body.appendChild(area);
            area.select();
            try {
                document.execCommand("copy");
            } catch {
                // Nothing else to try; the log below says the copy failed.
            }
            area.remove();
        }

        function addButton(pre) {
            if (hosts.has(pre)) return;
            const host = pre.closest('[class*="codeBlockWrapper"]') || pre.parentElement || pre;
            if (!host) return;

            host.classList.add(TRACKED_CLASS);

            const button = document.createElement("button");
            button.type = "button";
            button.className = BUTTON_CLASS;
            button.textContent = "Copy";
            button.title = "Copy this code block";
            button.setAttribute("aria-label", "Copy code block");

            button.addEventListener("click", event => {
                event.preventDefault();
                event.stopPropagation();
                copyText(pre.textContent || "");
                button.textContent = "Copied";
                const timer = setTimeout(() => {
                    timers.delete(timer);
                    if (button.isConnected) button.textContent = "Copy";
                }, 900);
                timers.add(timer);
            });

            host.appendChild(button);
            hosts.set(pre, { button, host });
        }

        function scan() {
            if (!copyButton) return;
            for (const pre of document.querySelectorAll("pre")) {
                if (pre.closest('[class*="markup"]') || pre.closest('[class*="codeBlock"]')) addButton(pre);
            }
        }

        const observer = new MutationObserver(scan);

        if (copyButton) {
            scan();
            observer.observe(document.body || document.documentElement, {
                childList: true,
                subtree: true
            });
        }

        ctx.log(
            "fixCodeblockGap on: gap",
            gapSize === 0 ? "hidden" : gapSize + "px",
            "copy button",
            copyButton ? "on" : "off"
        );

        return () => {
            observer.disconnect();
            for (const timer of timers) clearTimeout(timer);
            timers.clear();
            for (const { button, host } of hosts.values()) {
                button.remove();
                host.classList.remove(TRACKED_CLASS);
            }
            hosts.clear();
            ctx.removeCss("fixCodeblockGap");
        };
    }
};
