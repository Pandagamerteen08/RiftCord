"use strict";
/*
 * RiftCord port of Vencord's CopyFileContents plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord patches Discord's text preview component and adds a copy button next
 * to it. A component patch is not possible here, so RiftCord adds its own small
 * button next to a text attachment link, and reads the file with fetch when the
 * button is pressed. Only files below the size limit are copied, which is the
 * same idea Vencord uses for a preview.
 *
 * RiftCord additions on top of Vencord:
 *   - `maxSizeKb`: the size limit, 1024 KB by default (Vencord's limit)
 *   - `includeFileName`: put the file name on the first line of the clipboard
 *   - `codeBlock`: wrap the copied text in a markdown code fence
 *   - right-click the copy button to copy the file inside a code fence once,
 *     without changing any setting
 */

const TEXT_FILE = /\.(txt|md|markdown|log|csv|tsv|json|json5|yml|yaml|toml|ini|cfg|conf|xml|html?|css|scss|js|mjs|cjs|jsx|ts|tsx|py|rb|go|rs|java|c|h|cpp|hpp|cs|php|sh|bat|ps1|lua|sql|env|gitignore)$/i;
const DEFAULT_MAX_KB = 1024;

function fileNameFrom(href) {
    try {
        const clean = href.split(/[?#]/)[0];
        const last = clean.split("/").pop() || "";
        return decodeURIComponent(last);
    } catch {
        return href.split(/[?#]/)[0].split("/").pop() || "file";
    }
}

module.exports = {
    name: "copyFileContents",
    displayName: "CopyFileContents",
    description: "Adds a copy button next to text attachments, so their contents land in the clipboard.",
    authors: ["Obsidian", "Nuckyz", "RiftCord"],

    start(ctx) {
        const added = new Set();
        let busy = false;
        const timers = new Set();

        // New RiftCord options. The defaults match the old behaviour.
        const rawKb = Number(ctx.option("maxSizeKb", DEFAULT_MAX_KB));
        const maxKb = Number.isFinite(rawKb) && rawKb > 0 ? Math.min(Math.floor(rawKb), 10240) : DEFAULT_MAX_KB;
        const maxBytes = maxKb * 1024;
        const includeFileName = ctx.option("includeFileName", false) === true;
        const codeBlock = ctx.option("codeBlock", false) === true;

        function later(fn, ms) {
            const id = setTimeout(() => {
                timers.delete(id);
                fn();
            }, ms);
            timers.add(id);
            return id;
        }

        ctx.css(
            "copyFileContents",
            [
                ".riftcord-cfc-button{display:inline-flex;align-items:center;margin-left:6px;padding:1px 5px;",
                "border-radius:3px;border:1px solid rgba(255,255,255,.18);background:rgba(0,0,0,.25);",
                "font:600 10px/14px system-ui,sans-serif;color:#dbdee1;cursor:pointer;user-select:none;",
                "vertical-align:middle}",
                ".riftcord-cfc-button:hover{background:rgba(88,101,242,.35);color:#fff}",
                ".riftcord-cfc-button[data-copied=true]{color:#2dc770}"
            ].join("")
        );

        function copy(text) {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                return navigator.clipboard.writeText(text);
            }
            const area = document.createElement("textarea");
            area.value = text;
            area.style.position = "fixed";
            area.style.opacity = "0";
            document.body.appendChild(area);
            area.select();
            try {
                document.execCommand("copy");
            } finally {
                area.remove();
            }
            return Promise.resolve();
        }

        async function readAndCopy(button, anchor, fenced) {
            if (busy) return;
            busy = true;
            button.dataset.copied = "false";
            button.textContent = "...";
            try {
                const response = await fetch(anchor.href, { credentials: "omit" });
                if (!response.ok) throw new Error("HTTP " + response.status);
                const size = Number(response.headers.get("content-length") || 0);
                if (size > maxBytes) {
                    button.textContent = "too big";
                    ctx.log("copyFileContents: file is over", maxKb, "KB, not copied");
                    return;
                }
                let text = await response.text();
                if (text.length > maxBytes) {
                    button.textContent = "too big";
                    return;
                }

                if (includeFileName) {
                    text = "// " + fileNameFrom(anchor.href) + "\n" + text;
                }
                if (fenced || codeBlock) {
                    text = "```\n" + text.replace(/```/g, "'''") + "\n```";
                }

                await copy(text);
                button.textContent = fenced ? "copied (fenced)" : "copied";
                button.dataset.copied = "true";
                later(() => {
                    button.textContent = "copy";
                    button.dataset.copied = "false";
                }, 2000);
            } catch (error) {
                button.textContent = "copy";
                ctx.log("copyFileContents: cannot read this file:", String(error));
            } finally {
                busy = false;
            }
        }

        function addButtons(root) {
            if (!root || !root.querySelectorAll) return;
            const anchors = root.matches && root.matches("a[href]")
                ? [root, ...root.querySelectorAll("a[href]")]
                : [...root.querySelectorAll("a[href]")];

            for (const anchor of anchors) {
                const href = anchor.getAttribute("href") || "";
                if (!/\/attachments\//.test(href) || !TEXT_FILE.test(href)) continue;
                if (added.has(anchor)) continue;

                const button = document.createElement("span");
                button.className = "riftcord-cfc-button";
                button.textContent = "copy";
                button.title = "Copy file contents. Right-click to copy as a code block.";
                button.setAttribute("role", "button");
                button.addEventListener("click", event => {
                    event.preventDefault();
                    event.stopPropagation();
                    readAndCopy(button, anchor, false);
                });
                // New behaviour: right-click copies the file inside a code fence.
                button.addEventListener("contextmenu", event => {
                    event.preventDefault();
                    event.stopPropagation();
                    readAndCopy(button, anchor, true);
                });

                anchor.insertAdjacentElement("afterend", button);
                added.add(anchor);
                added.add(button);
            }
        }

        const observer = new MutationObserver(records => {
            for (const record of records) {
                for (const node of record.addedNodes) {
                    if (node.nodeType === 1) addButtons(node);
                }
            }
        });

        addButtons(document.body || document.documentElement);
        observer.observe(document.body || document.documentElement, { childList: true, subtree: true });

        return () => {
            observer.disconnect();
            for (const id of timers) clearTimeout(id);
            timers.clear();
            for (const node of added) {
                if (node && node.classList && node.classList.contains("riftcord-cfc-button")) node.remove();
            }
            added.clear();
            ctx.removeCss("copyFileContents");
        };
    }
};
