"use strict";
/*
 * Port of Vencord's jumpToTop (GPL-3.0-or-later).
 *
 * Vencord adds a React button to the channel header. RiftCord cannot add a
 * React child, so it puts a small button in the same toolbar and calls
 * Discord's own jumpToMessage. If that module is not there, it scrolls the
 * message list to the top instead.
 */

const BUTTON_ID = "riftcord-jump-to-top";

module.exports = {
    name: "jumpToTop",
    displayName: "JumpToTop",
    description: "Adds a button to the channel header that jumps to the first message.",
    authors: ["Kaerion", "RiftCord"],

    start(ctx) {
        let actions = null;
        let channelStore = null;

        ctx.css(
            "jumpToTop",
            [
                "#" + BUTTON_ID + "{width:32px;height:32px;display:flex;align-items:center;justify-content:center;",
                "border-radius:4px;color:var(--interactive-normal);cursor:pointer;user-select:none;",
                "font:600 16px/1 system-ui,sans-serif}",
                "#" + BUTTON_ID + ":hover{color:var(--interactive-hover);background:var(--background-modifier-hover)}"
            ].join("")
        );

        ctx.waitFor(
            () => ctx.webpack.findByProps("jumpToMessage") || null,
            module => {
                actions = module;
            },
            { timeout: 120_000 }
        );

        ctx.waitFor(
            () => ctx.webpack.findByProps("getChannel", "getSelectedChannelId") || null,
            store => {
                channelStore = store;
            },
            { timeout: 120_000 }
        );

        function selectedChannelId() {
            if (!channelStore) return null;
            try {
                if (typeof channelStore.getSelectedChannelId === "function") {
                    const id = channelStore.getSelectedChannelId();
                    if (id) return id;
                }
                if (typeof channelStore.getLastSelectedChannelId === "string") {
                    return channelStore.getLastSelectedChannelId;
                }
            } catch {
                // Fall through to the scroll path.
            }
            return null;
        }

        function scrollToTop() {
            const list = document.querySelector('[data-list-id="chat-messages"]');
            const scroller =
                (list && list.closest('[class*="scroller"]')) ||
                document.querySelector('[class*="messagesWrapper"] [class*="scroller"]');
            if (!scroller) {
                ctx.log("jumpToTop: no message list found");
                return;
            }
            scroller.scrollTo({ top: 0, behavior: "instant" });
        }

        function jump() {
            const channelId = selectedChannelId();
            if (actions && channelId) {
                try {
                    actions.jumpToMessage({
                        channelId,
                        messageId: channelId,
                        flash: false,
                        jumpType: "INSTANT"
                    });
                    return;
                } catch (error) {
                    ctx.log("jumpToTop: jumpToMessage failed:", String(error));
                }
            }
            scrollToTop();
        }

        function toolbar() {
            return (
                document.querySelector('[class*="upperContainer"] [class*="toolbar"]') ||
                document.querySelector('[class*="chatContent"] [class*="toolbar"]')
            );
        }

        function ensureButton() {
            const bar = toolbar();
            if (!bar) return;
            if (bar.querySelector("#" + BUTTON_ID)) return;

            const button = document.createElement("div");
            button.id = BUTTON_ID;
            button.setAttribute("role", "button");
            button.setAttribute("tabindex", "0");
            button.title = "Jump to top";
            button.setAttribute("aria-label", "Jump to top");
            button.textContent = "\u2191";
            button.addEventListener("click", event => {
                event.preventDefault();
                jump();
            });
            bar.prepend(button);
        }

        // The header is rebuilt when the channel changes, so the button has to
        // be put back. A light observer is enough; it only looks at children.
        const observer = new MutationObserver(ensureButton);
        observer.observe(document.body || document.documentElement, {
            childList: true,
            subtree: true
        });
        ensureButton();

        return () => {
            observer.disconnect();
            const button = document.getElementById(BUTTON_ID);
            if (button) button.remove();
            ctx.removeCss("jumpToTop");
        };
    }
};
