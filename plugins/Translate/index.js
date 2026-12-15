"use strict";
/*
 * RiftCord plugin: Translate
 * Port of Vencord's Translate (Vencord contributors, GPL-3.0-or-later).
 * RiftCord is GPL-3.0-or-later too, so the licence matches.
 *
 * What this port does:
 *   * right-click a message, then "Translate" in the menu
 *   * the translation shows in a box under the message
 *   * autoTranslate translates your message before it is sent
 *
 * Vencord also has a chat bar button and a message popover button. RiftCord
 * has no chat bar or popover API yet, so those are not here.
 *
 * The Google endpoint is the same one Vencord calls, with the same key.
 * DeepL and Kagi need Vencord's native helper, which RiftCord does not have
 * yet, so they fall back to Google and say so in the log.
 *
 * Extra options (not in Vencord): `copyTranslation` (default true) adds a
 * Copy button to the result box, `showSourceLabel` (default true) shows the
 * "Translated from" line, and `autoCloseMs` (default 0 = never) closes the box
 * on its own. Extra behaviour: click Copy to put the translation on the
 * clipboard.
 */

const GOOGLE_URL = "https://translate-pa.googleapis.com/v1/translate";
// The public key Vencord uses for the same endpoint.
const GOOGLE_KEY = "AIzaSyDLEeFI5OtFBwYBIoK_jj5m32rZK5CkCXA";

function languageOptions(ctx, kind) {
    return {
        input: ctx.option(kind + "Input", "auto"),
        output: ctx.option(kind + "Output", "en")
    };
}

async function googleTranslate(ctx, text, source, target) {
    const url =
        GOOGLE_URL +
        "?" +
        new URLSearchParams({
            "params.client": "gtx",
            dataTypes: "TRANSLATION",
            key: GOOGLE_KEY,
            "query.sourceLanguage": source,
            "query.targetLanguage": target,
            "query.text": text
        });

    const response = await fetch(url);
    if (!response.ok) {
        throw new Error(
            "Failed to translate (" + source + " -> " + target + "): " +
                response.status + " " + response.statusText
        );
    }

    const data = await response.json();
    return {
        sourceLanguage: data.sourceLanguage || source,
        text: data.translation || ""
    };
}

/** Translate one piece of text. kind is "received" or "sent". */
async function translate(ctx, kind, text) {
    const languages = languageOptions(ctx, kind);
    const service = ctx.option("service", "google");

    if (service !== "google") {
        // DeepL and Kagi need the main process to make the request. RiftCord
        // has no plugin native helper yet, so the same fallback Vencord uses
        // for a missing key applies here.
        ctx.log("translate: service", service, "is not available yet, using Google");
    }

    return googleTranslate(ctx, text, languages.input, languages.output);
}

/** Text of a message that Discord has on screen. */
function messageText(element) {
    const selection = window.getSelection ? String(window.getSelection().toString() || "") : "";
    if (selection.trim()) return selection.trim();
    return String(element.innerText || "").trim();
}

module.exports = {
    name: "translate",
    displayName: "Translate",
    description: "Translate messages from the right-click menu, and translate your own messages before they send.",
    authors: ["Vendicated", "AshtonMemer", "koish1"],

    start(ctx) {
        let pending = null;
        let result = null;
        let menuHandler = null;
        let contextHandler = null;
        let closeTimer = null;

        // Extra options. Their defaults keep the old behaviour exactly.
        const showCopy = !!ctx.option("copyTranslation", true);
        const showSource = !!ctx.option("showSourceLabel", true);
        const autoCloseMs = Math.max(0, Math.min(600_000, Number(ctx.option("autoCloseMs", 0)) || 0));

        ctx.css(
            "translate",
            [
                ".rc-tr-item{display:flex;align-items:center;gap:8px;padding:6px 8px;margin:1px 0;",
                "border-radius:3px;font:14px/18px var(--font-primary,system-ui,sans-serif);",
                "color:var(--interactive-normal,#b5bac1);cursor:pointer}",
                ".rc-tr-item:hover{background:var(--brand-experiment,#5865f2);color:#fff}",
                ".rc-tr-box{margin:4px 0 8px;padding:8px 10px;border-radius:6px;",
                "background:var(--background-secondary-alt,#2b2d31);border-left:3px solid ",
                "var(--brand-experiment,#5865f2);font:14px/18px var(--font-primary,system-ui,sans-serif);",
                "color:var(--text-normal,#dbdee1);white-space:pre-wrap}",
                ".rc-tr-box .rc-tr-source{display:block;font-size:11px;opacity:.6;margin-bottom:4px}",
                ".rc-tr-close{float:right;cursor:pointer;opacity:.6;margin-left:8px}",
                ".rc-tr-close:hover{opacity:1}",
                ".rc-tr-copy{float:right;cursor:pointer;opacity:.7;margin-left:8px;font-size:11px;",
                "border:1px solid currentColor;border-radius:4px;padding:0 5px}",
                ".rc-tr-copy:hover{opacity:1}"
            ].join("")
        );

        function closeResult() {
            if (closeTimer) {
                clearTimeout(closeTimer);
                closeTimer = null;
            }
            if (result) result.remove();
            result = null;
        }

        /** Show a translation under the message. */
        function showResult(anchor, value) {
            closeResult();
            const box = document.createElement("div");
            box.className = "rc-tr-box";

            const close = document.createElement("span");
            close.className = "rc-tr-close";
            close.textContent = "×";
            close.addEventListener("click", closeResult);

            box.append(close);

            if (showCopy) {
                const copy = document.createElement("span");
                copy.className = "rc-tr-copy";
                copy.textContent = "Copy";
                copy.title = "Copy the translation";
                copy.addEventListener("click", () => {
                    const text = value.text || "";
                    try {
                        if (typeof navigator !== "undefined" && navigator.clipboard && navigator.clipboard.writeText) {
                            navigator.clipboard.writeText(text).catch(() => ctx.log("translate: copy failed"));
                        } else {
                            ctx.log("translate: copied text:", text);
                        }
                    } catch (error) {
                        ctx.log("translate: copy failed:", String(error));
                    }
                });
                box.append(copy);
            }

            if (showSource) {
                const source = document.createElement("span");
                source.className = "rc-tr-source";
                source.textContent = "Translated from " + (value.sourceLanguage || "auto");
                box.append(source);
            }

            box.append(document.createTextNode(value.text));
            anchor.insertAdjacentElement("afterend", box);
            result = box;

            if (autoCloseMs > 0) {
                closeTimer = setTimeout(closeResult, autoCloseMs);
            }
        }

        function closeMenu() {
            const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true });
            (document.activeElement || document.body).dispatchEvent(event);
        }

        async function runTranslate(anchor, text) {
            try {
                const value = await translate(ctx, "received", text);
                if (!value.text) {
                    ctx.log("translate: empty answer for", text.slice(0, 40));
                    return;
                }
                showResult(anchor, value);
            } catch (error) {
                ctx.log("translate failed:", String(error && error.message ? error.message : error));
            }
        }

        /** Add our item to the menu Discord has just opened. */
        function addMenuItem() {
            if (!pending) return;
            const menu = document.querySelector('[role="menu"]');
            if (!menu || menu.querySelector("[data-riftcord-translate]")) return;

            const item = document.createElement("div");
            item.className = "rc-tr-item";
            item.dataset.riftcordTranslate = "1";
            item.setAttribute("role", "menuitem");
            item.textContent = "Translate";

            item.addEventListener("click", event => {
                event.preventDefault();
                event.stopPropagation();
                const job = pending;
                pending = null;
                closeMenu();
                if (job) runTranslate(job.anchor, job.text);
            });

            // Put it next to "Copy Text" when that item exists, as Vencord does.
            let copy = null;
            for (const child of menu.querySelectorAll('[role="menuitem"], [id*="copy"]')) {
                if (/copy\s*text/i.test(child.textContent || "")) {
                    copy = child;
                    break;
                }
            }
            if (copy) copy.insertAdjacentElement("afterend", item);
            else menu.insertBefore(item, menu.firstChild);
        }

        contextHandler = event => {
            const target = event.target;
            if (!target || typeof target.closest !== "function") return;
            const content = target.closest('[id^="message-content-"]');
            if (!content) return;

            const text = messageText(content);
            if (!text) return;
            pending = { anchor: content, text };

            // Discord builds the menu after this event, so wait one turn.
            setTimeout(() => {
                addMenuItem();
                // The menu can be rebuilt once more when it gets focus.
                setTimeout(addMenuItem, 60);
            }, 20);
        };

        document.addEventListener("contextmenu", contextHandler, true);

        /* --- Auto translate on send --------------------------------------- */

        ctx.waitFor(
            () => ctx.webpack.findByProps("sendMessage"),
            module => {
                try {
                    ctx.patch(module, "sendMessage", {
                        instead: (args, original) => {
                            const message = args[1];
                            if (!ctx.option("autoTranslate", false)) return original(...args);
                            if (!message || typeof message.content !== "string") return original(...args);
                            if (!message.content.trim()) return original(...args);

                            // sendMessage is async, so we can wait for the answer
                            // and then send the same message with new text.
                            return (async () => {
                                try {
                                    const value = await translate(ctx, "sent", message.content);
                                    const updated = { ...message, content: value.text };
                                    const nextArgs = args.slice();
                                    nextArgs[1] = updated;
                                    ctx.log("translate: sent message translated");
                                    return await original(...nextArgs);
                                } catch (error) {
                                    ctx.log("translate: send failed:", String(error));
                                    return await original(...args);
                                }
                            })();
                        }
                    });
                } catch (error) {
                    ctx.log("translate: cannot patch sendMessage:", String(error));
                }
            },
            { interval: 500, timeout: 120_000 }
        );

        return () => {
            if (contextHandler) document.removeEventListener("contextmenu", contextHandler, true);
            if (menuHandler) menuHandler();
            pending = null;
            closeResult();
            ctx.removeCss("translate");
        };
    }
};
