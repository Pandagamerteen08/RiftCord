"use strict";
/*
 * RiftCord port of Vencord's SilentMessageToggle plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord adds a chat bar button and a pre-send listener that puts "@silent "
 * in front of the message. RiftCord has no chat bar button API, so this port
 * draws its own button over the chat input, and patches Discord's
 * `sendMessage` to add the prefix at the moment the message leaves.
 *
 * Discord modules: the message actions object (sendMessage/editMessage).
 *
 * RiftCord extras: the `prefix` option (text put before the message) and
 * `showToast`, plus a short "sent silently" hint when the prefix is added.
 */

const BUTTON_ID = "riftcord-silent-toggle";

// Speaker with a slash, drawn in Discord's current colour.
const ICON_ON =
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">' +
    '<path d="M18 10.71C15.11 9.85 13 7.17 13 4c0-.31.02-.61.06-.91A6.05 6.05 0 0 0 12 3C8.69 3 6 5.69 6 9v5c0 1.66-1.34 3-3 3v1h18v-1c-1.66 0-3-1.34-3-3v-3.29ZM8.55 19a3.5 3.5 0 0 0 6.9 0H8.55Z"/>' +
    "</svg>";

const ICON_OFF =
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">' +
    '<path d="M18 10.71C15.11 9.85 13 7.17 13 4c0-.31.02-.61.06-.91A6.05 6.05 0 0 0 12 3C8.69 3 6 5.69 6 9v5c0 1.66-1.34 3-3 3v1h18v-1c-1.66 0-3-1.34-3-3v-3.29ZM8.55 19a3.5 3.5 0 0 0 6.9 0H8.55Z"/>' +
    '<path d="m21.18 1.71 1.41 1.41L4.12 21.59l-1.41-1.41L21.18 1.71Z" opacity="1"/>' +
    "</svg>";

module.exports = {
    name: "silentMessageToggle",
    displayName: "SilentMessageToggle",
    description: "Adds a button to the chat bar that sends the next message as a silent message.",
    authors: ["Nuckyz", "CatNoir", "RiftCord"],

    start(ctx) {
        const persistState = !!ctx.option("persistState", false);
        const autoDisable = !!ctx.option("autoDisable", true);
        const prefix = String(ctx.option("prefix", "@silent ")) || "@silent ";
        const showToast = !!ctx.option("showToast", true);

        let enabled = false;
        let saved = false;
        let button = null;
        let mountTimer = null;
        let pollTimer = null;
        let toast = null;
        let toastTimer = null;

        ctx.css(
            "silentMessageToggle",
            [
                "#" + BUTTON_ID + "{position:absolute;right:44px;bottom:9px;z-index:5;",
                "width:26px;height:26px;display:flex;align-items:center;justify-content:center;",
                "border-radius:4px;cursor:pointer;color:var(--interactive-normal,#b5bac1)}",
                "#" + BUTTON_ID + ":hover{color:var(--interactive-hover,#dbdee1);",
                "background:var(--background-modifier-hover,rgba(79,84,92,.16))}",
                "#" + BUTTON_ID + ".silent-on{color:var(--status-danger,#f23f43)}",
                "#riftcord-silent-hint{position:fixed;right:18px;bottom:84px;z-index:2147483000;",
                "padding:4px 10px;border-radius:10px;font:600 12px/16px system-ui,sans-serif;",
                "color:#fff;background:rgba(88,101,242,.92);pointer-events:none}"
            ].join("")
        );

        function render() {
            if (!button) return;
            button.innerHTML = enabled ? ICON_ON : ICON_OFF;
            button.classList.toggle("silent-on", enabled);
            button.title = enabled ? "Silent message on - click to turn off" : "Send the next message as a silent message";
        }

        function setEnabled(value) {
            enabled = !!value;
            if (persistState) saved = enabled;
            render();
        }

        function hint(text) {
            if (!showToast) return;
            if (!toast) {
                toast = document.createElement("div");
                toast.id = "riftcord-silent-hint";
                (document.body || document.documentElement).appendChild(toast);
            }
            toast.textContent = text;
            if (toastTimer) clearTimeout(toastTimer);
            toastTimer = setTimeout(() => {
                if (toast) toast.remove();
                toast = null;
                toastTimer = null;
            }, 1600);
        }

        function chatArea() {
            return (
                document.querySelector('[class*="channelTextArea"]') ||
                document.querySelector('[class*="textArea"]')
            );
        }

        function mount() {
            const area = chatArea();
            if (!area) return false;
            if (!area.querySelector("#" + BUTTON_ID)) {
                if (!button) {
                    button = document.createElement("div");
                    button.id = BUTTON_ID;
                    button.setAttribute("role", "button");
                    button.setAttribute("tabindex", "0");
                    button.addEventListener("click", event => {
                        event.preventDefault();
                        event.stopPropagation();
                        setEnabled(!enabled);
                    });
                }
                area.style.position = area.style.position || "relative";
                area.appendChild(button);
            }
            // A channel switch rebuilds the bar, so keep our state visible.
            render();
            return true;
        }

        // The chat bar is rebuilt on channel change. A slow poll keeps the
        // button in place without a heavy observer on the whole page.
        pollTimer = setInterval(() => {
            if (!mount() && button && button.parentElement) button.remove();
        }, 1000);
        mountTimer = setTimeout(mount, 500);

        const cancelWait = ctx.waitFor(
            () => ctx.webpack.findByProps("sendMessage", "editMessage"),
            actions => {
                ctx.patch(actions, "sendMessage", {
                    before(args) {
                        if (!enabled) return;
                        const message = args[1];
                        if (!message || typeof message.content !== "string") return;
                        if (message.content.length === 0) return;
                        if (!message.content.startsWith(prefix)) {
                            message.content = prefix + message.content;
                            hint("Sent as silent message");
                        }
                        if (autoDisable) setEnabled(false);
                    }
                });
                ctx.log("silentMessageToggle ready");
            },
            {
                interval: 250,
                onTimeout: () => ctx.log("silentMessageToggle: message actions not found, plugin stays off")
            }
        );

        return () => {
            cancelWait();
            if (mountTimer) clearTimeout(mountTimer);
            if (pollTimer) clearInterval(pollTimer);
            if (button && button.parentElement) button.remove();
            button = null;
            if (toastTimer) clearTimeout(toastTimer);
            if (toast) toast.remove();
            toast = null;
            toastTimer = null;
            if (!persistState) saved = false;
            enabled = saved;
            ctx.removeCss("silentMessageToggle");
        };
    }
};
