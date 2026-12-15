"use strict";
// Port of Vencord's AccountPanelServerProfile (GPL-3.0-or-later).
//
// Vencord replaces the profile popout component so a right click on your own
// account panel can open your profile in the current server.
//
// RiftCord cannot replace that component. What it can do is press the thing
// Discord already has: clicking yourself in the member list opens your server
// profile. So a right click on the account panel (or a left click, when
// "prioritizeServerProfile" is on) opens that member row, and Discord draws its
// own popout. If the member list is closed, one log line says so.
//
// RiftCord extras: middle click opens the same server profile
// (`openOnMiddleClick`, off by default), and a new `rightClickOpensProfile`
// option (on by default) can turn the right-click path off.

const ACCOUNT_PANEL =
    '[class*="panels_"] [class*="avatarWrapper"], [class*="accountProfile"], [class*="accountPanel"]';

module.exports = {
    name: "accountPanelServerProfile",
    displayName: "AccountPanelServerProfile",
    description: "Right click your account panel to open your profile in the current server.",
    authors: ["Nuckyz", "relitrix", "Vendicated and Vencord contributors", "RiftCord"],

    start(ctx) {
        let userStore = null;
        let channelStore = null;

        /** [node, type, handler] for every listener this plugin added. */
        const listening = [];

        const prioritize = () => !!ctx.option("prioritizeServerProfile", false);
        const middle = () => !!ctx.option("openOnMiddleClick", false);
        const rightClick = () => ctx.option("rightClickOpensProfile", true) !== false;

        function myId() {
            try {
                if (userStore) {
                    const user = userStore.getCurrentUser();
                    if (user && user.id) return user.id;
                }
            } catch {
                // Fall through to the id in the DOM.
            }
            const img = document.querySelector('[class*="avatarWrapper"] img[src*="/avatars/"]');
            const match = img && /\/avatars\/(\d+)\//.exec(img.getAttribute("src") || "");
            return match ? match[1] : null;
        }

        function inGuild() {
            try {
                const channelId = channelStore && channelStore.getChannelId ? channelStore.getChannelId() : null;
                if (!channelId) return false;
                const store = ctx.webpack.findByProps("getChannel", "getChannels");
                const channel = store && store.getChannel(channelId);
                return !!(channel && channel.guild_id);
            } catch {
                return false;
            }
        }

        /** Click your own row in the member list, which opens the server profile. */
        function openServerProfile() {
            const id = myId();
            if (!id) {
                ctx.log("accountPanelServerProfile: cannot tell your user id, plugin does nothing");
                return false;
            }
            if (!inGuild()) {
                ctx.log("accountPanelServerProfile: this is not a server channel, nothing to show");
                return false;
            }

            const row =
                document.querySelector('[data-list-item-id="members-' + id + '"]') ||
                document.querySelector('[class*="members_"] [data-list-item-id*="' + id + '"]');

            if (!row) {
                ctx.log("accountPanelServerProfile: open the member list, then try again");
                return false;
            }

            const clickable =
                row.querySelector('[class*="member_"] [class*="avatar"], [role="button"], img') || row;
            clickable.click();
            ctx.log("accountPanelServerProfile: opened your server profile");
            return true;
        }

        function watch(node) {
            if (!node || node.__riftcordAccountPanel) return;
            node.__riftcordAccountPanel = true;

            const onContext = event => {
                if (!rightClick()) return;
                // Right click: the server profile, as Vencord's menu item.
                event.preventDefault();
                event.stopPropagation();
                openServerProfile();
            };

            const onClick = event => {
                if (!prioritize()) return;
                if (!openServerProfile()) return;
                event.preventDefault();
                event.stopPropagation();
            };

            const onMiddle = event => {
                if (!middle()) return;
                if (event.button !== 1) return;
                if (!openServerProfile()) return;
                event.preventDefault();
                event.stopPropagation();
            };

            node.addEventListener("contextmenu", onContext, true);
            node.addEventListener("click", onClick, true);
            node.addEventListener("auxclick", onMiddle, true);
            listening.push(
                [node, "contextmenu", onContext],
                [node, "click", onClick],
                [node, "auxclick", onMiddle]
            );
        }

        const observer = new MutationObserver(() => {
            for (const node of document.querySelectorAll(ACCOUNT_PANEL)) watch(node);
        });

        ctx.waitFor(
            () => document.body,
            () => {
                userStore = ctx.webpack.findByProps("getCurrentUser", "getUser") || null;
                channelStore = ctx.webpack.findByProps("getChannelId", "getLastSelectedChannelId") || null;

                observer.observe(document.body, { childList: true, subtree: true });
                for (const node of document.querySelectorAll(ACCOUNT_PANEL)) watch(node);
                ctx.log("accountPanelServerProfile ready");
            },
            {
                interval: 200,
                onTimeout: () => ctx.log("accountPanelServerProfile: account panel not found")
            }
        );

        return () => {
            observer.disconnect();
            for (const [node, type, handler] of listening) {
                try {
                    node.removeEventListener(type, handler, true);
                } catch {
                    // The node may already be gone.
                }
                delete node.__riftcordAccountPanel;
            }
            listening.length = 0;
            ctx.log("accountPanelServerProfile off");
        };
    }
};
