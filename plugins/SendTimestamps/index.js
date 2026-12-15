"use strict";
// Port of Vencord's sendTimestamps (GPL-3.0-or-later).
//
// Two parts, same as Vencord:
//   1. A backticked time such as `12:30` in a message becomes a Discord
//      timestamp for the next time that clock shows that hour.
//   2. A small "T" button in the chat bar opens a picker that inserts any
//      timestamp in any of Discord's nine formats.
//
// Vencord adds the button through its chat-bar API and the picker through
// Discord's modal. RiftCord draws both with plain DOM, because that API is not
// in this build yet.
//
// Extras beyond Vencord: pickerFormat (the format the picker starts on),
// buttonLabel (text on the chat-bar button), doubleClickInstant (double-click
// the button to insert now), a Copy button in the picker, and
// RiftCord.sendTimestamps.convert(text) / .stamp(seconds, format).

const FORMATS = ["R", "t", "T", "d", "s", "S", "D", "f", "F"];

/** `12:30` -> `<t:1700000000:t>`, next time that clock reads 12:30. */
function parseTime(match) {
    const clean = match.slice(1, -1).replace(/(\d)(AM|PM)$/i, "$1 $2");
    const date = new Date(new Date().toDateString() + " " + clean);
    if (Number.isNaN(date.getTime())) return match;
    if (Date.now() > date.getTime()) date.setDate(date.getDate() + 1);
    return "<t:" + Math.round(date.getTime() / 1000) + ":t>";
}

function stamp(seconds, format) {
    return "<t:" + seconds + (format ? ":" + format : "") + ">";
}

function chatBox() {
    return (
        document.querySelector('[class*="channelTextArea"] [role="textbox"]') ||
        document.querySelector('[class*="channelTextArea"] [contenteditable="true"]') ||
        document.querySelector('[role="textbox"][contenteditable="true"]')
    );
}

function insertIntoChatbox(text) {
    const box = chatBox();
    if (!box) return false;
    box.focus();
    try {
        return document.execCommand("insertText", false, text);
    } catch {
        return false;
    }
}

module.exports = {
    name: "sendTimestamps",
    displayName: "SendTimestamps",
    description: "Turns `HH:MM` in a message into a Discord timestamp, and adds a small button that inserts any timestamp.",
    authors: ["Ven", "Tyler", "Grzesiek11", "RiftCord port"],

    start(ctx) {
        const replaceContents = !!ctx.option("replaceMessageContents", true);
        const wantedFormat = String(ctx.option("pickerFormat", "f") || "f");
        const pickerFormat = FORMATS.includes(wantedFormat) ? wantedFormat : "f";
        const buttonLabel = String(ctx.option("buttonLabel", "T") || "T").slice(0, 4) || "T";
        const doubleClickInstant = !!ctx.option("doubleClickInstant", false);
        const host = typeof window !== "undefined" ? (window.RiftCord = window.RiftCord || {}) : null;
        const convert = text => String(text || "").replace(/`\d{1,2}:\d{2} ?(?:AM|PM)?`/gi, parseTime);
        if (host) host.sendTimestamps = { convert, stamp };
        let panel = null;
        let button = null;
        let outside = null;

        // --- 1. `HH:MM` in an outgoing message --------------------------------

        if (replaceContents) {
            const stopPatch = ctx.waitFor(
                () => ctx.webpack.findByProps("sendMessage", "editMessage"),
                actions => {
                    try {
                        ctx.patch(actions, "sendMessage", {
                            before(args) {
                                const message = args[1] && typeof args[1] === "object" ? args[1] : args[0];
                                if (!message || typeof message.content !== "string") return;
                                const next = message.content.replace(/`\d{1,2}:\d{2} ?(?:AM|PM)?`/gi, parseTime);
                                if (next !== message.content) message.content = next;
                            }
                        });
                    } catch (error) {
                        ctx.log("sendTimestamps: cannot patch sendMessage:", String(error));
                    }
                },
                { interval: 500 }
            );
            // ctx.patch already undoes the patch; this only stops the wait.
            void stopPatch;
        }

        // --- 2. The picker ---------------------------------------------------

        function closePanel() {
            if (outside) {
                document.removeEventListener("mousedown", outside, true);
                outside = null;
            }
            if (panel) {
                panel.remove();
                panel = null;
            }
        }

        function openPanel(anchor) {
            if (panel) {
                closePanel();
                return;
            }

            const box = document.createElement("div");
            box.className = "riftcord-st-panel";

            const time = document.createElement("input");
            time.type = "datetime-local";
            time.className = "riftcord-st-time";
            const now = new Date(Date.now() - new Date().getTimezoneOffset() * 60000);
            time.value = now.toISOString().slice(0, 16);

            const choice = document.createElement("select");
            choice.className = "riftcord-st-format";
            for (const format of FORMATS) {
                const option = document.createElement("option");
                option.value = format;
                option.textContent = format;
                if (format === pickerFormat) option.selected = true;
                choice.appendChild(option);
            }

            const preview = document.createElement("div");
            preview.className = "riftcord-st-preview";

            const insert = document.createElement("button");
            insert.type = "button";
            insert.textContent = "Insert";

            const copy = document.createElement("button");
            copy.type = "button";
            copy.textContent = "Copy";

            const current = () => {
                const date = time.value ? new Date(time.value) : new Date();
                const seconds = Math.round(date.getTime() / 1000);
                return stamp(seconds, choice.value);
            };
            const showPreview = () => {
                preview.textContent = current();
            };

            insert.addEventListener("click", () => {
                const text = current();
                if (insertIntoChatbox(text + " ")) {
                    closePanel();
                } else {
                    preview.textContent = "Could not reach the chat box. Copy this: " + text;
                }
            });

            copy.addEventListener("click", () => {
                const text = current();
                try {
                    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
                        const written = navigator.clipboard.writeText(text);
                        if (written && typeof written.catch === "function") written.catch(() => {});
                        preview.textContent = "Copied: " + text;
                        return;
                    }
                } catch {
                    // Fall through to the text hint.
                }
                preview.textContent = "Copy not available. Here it is: " + text;
            });

            time.addEventListener("change", showPreview);
            choice.addEventListener("change", showPreview);

            box.append(time, choice, preview, insert, copy);
            document.body.appendChild(box);

            const rect = anchor.getBoundingClientRect();
            box.style.left = Math.max(8, Math.min(window.innerWidth - 320, rect.left - 240)) + "px";
            box.style.bottom = window.innerHeight - rect.top + 8 + "px";

            panel = box;
            showPreview();

            outside = event => {
                if (panel && !panel.contains(event.target) && event.target !== button) closePanel();
            };
            document.addEventListener("mousedown", outside, true);
        }

        function addButton() {
            if (button && document.body.contains(button)) return true;
            const area = document.querySelector('[class*="channelTextArea"]');
            if (!area) return false;

            button = document.createElement("div");
            button.className = "riftcord-st-button";
            button.textContent = buttonLabel;
            button.title = "Insert a timestamp";
            button.setAttribute("role", "button");
            button.addEventListener("click", event => {
                event.preventDefault();
                openPanel(button);
            });
            if (doubleClickInstant) {
                button.addEventListener("dblclick", event => {
                    event.preventDefault();
                    closePanel();
                    const text = stamp(Math.round(Date.now() / 1000), pickerFormat);
                    if (!insertIntoChatbox(text + " ")) {
                        ctx.log("sendTimestamps: double click could not reach the chat box");
                    }
                });
            }
            area.appendChild(button);
            return true;
        }

        ctx.css(
            "sendTimestamps",
            [
                ".riftcord-st-button{position:absolute;right:56px;top:8px;width:24px;height:24px;",
                "border-radius:4px;display:flex;align-items:center;justify-content:center;",
                "font:600 12px/1 system-ui,sans-serif;color:var(--text-default,#dbdee1);",
                "background:rgba(255,255,255,.06);cursor:pointer;z-index:20}",
                ".riftcord-st-button:hover{background:rgba(255,255,255,.12)}",
                ".riftcord-st-panel{position:fixed;z-index:2147483001;width:300px;padding:10px;",
                "border-radius:8px;background:#2b2d31;color:#dbdee1;display:flex;flex-direction:column;",
                "gap:8px;font:500 12px/1.4 system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.4)}",
                ".riftcord-st-time,.riftcord-st-format{background:#1e1f22;color:#dbdee1;border:1px solid #1e1f22;",
                "border-radius:4px;padding:6px;font:inherit}",
                ".riftcord-st-preview{font-family:ui-monospace,monospace;color:#949ba4;word-break:break-all}",
                ".riftcord-st-panel button{background:#5865f2;color:#fff;border:0;border-radius:4px;padding:7px;",
                "font:600 12px/1 system-ui,sans-serif;cursor:pointer}"
            ].join("")
        );

        let queued = false;
        const tryAdd = () => {
            if (queued) return;
            queued = true;
            setTimeout(() => {
                queued = false;
                if (!document.querySelector('[class*="channelTextArea"]')) {
                    if (button) {
                        button.remove();
                        button = null;
                    }
                    return;
                }
                addButton();
            }, 500);
        };

        const observer = new MutationObserver(tryAdd);
        observer.observe(document.body || document.documentElement, { childList: true, subtree: true });
        tryAdd();

        return () => {
            observer.disconnect();
            closePanel();
            if (button) button.remove();
            button = null;
            if (host) delete host.sendTimestamps;
            ctx.removeCss("sendTimestamps");
        };
    }
};
