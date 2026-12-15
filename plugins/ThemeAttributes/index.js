"use strict";
/*
 * RiftCord ThemeAttributes. Ported from Vencord's ThemeAttributes plugin
 * (src/plugins/themeAttributes, GPL-3.0-or-later, by Ven and Board).
 *
 * Vencord rewrites small parts of Discord's JavaScript to add attributes.
 * RiftCord cannot rewrite evaluated modules, so the same attributes are added
 * to the DOM instead, and kept up to date with a MutationObserver.
 *
 * Attributes RiftCord adds:
 *   data-tab-id                  on every tab bar item (settings sidebars and more)
 *   data-author-id               on every chat message
 *   data-author-username         on every chat message
 *   data-is-self                 on every chat message ("true" when it is yours)
 *   data-message-id              on every chat message (extra, not in Vencord)
 *   data-channel-id              on every chat message (extra, not in Vencord)
 *   --avatar-url-128 ... 4096    on avatar pictures, for theme use
 *
 * Extra options (not in Vencord): `avatarSizes` picks which --avatar-url sizes
 * are set (default all six), and `scanIntervalMs` sets how often the safety
 * scan runs (default 1000). Extra behaviour: `RiftCord.themeAttributes.rescan()`
 * and `.count()` in DevTools, both removed when the plugin stops.
 *
 * A theme can use them like this:
 *   [data-author-id="123"] .username { color: red; }
 *   .avatar-wrapper { background-image: var(--avatar-url-512); }
 */

const AVATAR_SIZES = [128, 256, 512, 1024, 2048, 4096];
const MARK = "riftcordThemeAttributes";

module.exports = {
    name: "themeAttributes",
    displayName: "ThemeAttributes",
    description: "Adds data attributes to tabs, messages and avatars so themes can target them.",
    authors: ["Ven (Vencord)", "Board (Vencord)", "RiftCord"],

    start(ctx) {
        let stopped = false;
        let userStore = null;
        let scanTimer = null;

        // Extra options. Their defaults keep the old behaviour exactly.
        const chosenSizes = String(ctx.option("avatarSizes", AVATAR_SIZES.join(",")))
            .split(/[\s,]+/)
            .map(Number)
            .filter(size => AVATAR_SIZES.includes(size));
        const sizes = chosenSizes.length > 0 ? [...new Set(chosenSizes)].sort((a, b) => a - b) : AVATAR_SIZES;
        const scanEvery = Math.max(250, Math.min(10_000, Number(ctx.option("scanIntervalMs", 1000)) || 1000));

        const root = typeof window !== "undefined" ? window : globalThis;
        const hadRoot = Object.prototype.hasOwnProperty.call(root, "RiftCord");
        root.RiftCord = root.RiftCord || {};

        // The user store gives us usernames and the current user id.
        ctx.waitFor(
            () => ctx.webpack.findByProps("getCurrentUser", "getUser"),
            store => {
                userStore = store;
            }
        );

        /** Turn an avatar URL into the --avatar-url-<size> custom properties. */
        function avatarStyles(src) {
            if (typeof src !== "string" || src.startsWith("data:")) return null;
            const out = {};
            for (const size of sizes) {
                out["--avatar-url-" + size] = "url(" + src.replace(/\d+$/, String(size)) + ")";
            }
            return out;
        }

        function markAvatars(root) {
            const images = root.querySelectorAll(
                'img[src*="/avatars/"], img[src*="/users/"], img[src*="/guilds/"][src*="/users/"]'
            );
            for (const image of images) {
                if (image.dataset[MARK + "Avatar"] === image.src) continue;
                const styles = avatarStyles(image.src);
                if (!styles) continue;
                for (const [key, value] of Object.entries(styles)) {
                    image.style.setProperty(key, value);
                }
                image.dataset[MARK + "Avatar"] = image.src;
            }
        }

        function markTabs(root) {
            const tabs = root.querySelectorAll('[role="tab"][id]');
            for (const tab of tabs) {
                if (tab.dataset.tabId === tab.id) continue;
                tab.dataset.tabId = tab.id;
            }
        }

        /** The author id of a message, read from its avatar picture. */
        function authorIdOf(messageElement) {
            const image = messageElement.querySelector('img[src*="/avatars/"], img[src*="/users/"]');
            if (!image) return null;
            const match = /\/avatars\/(\d{17,20})\//.exec(image.src) || /\/users\/(\d{17,20})\//.exec(image.src);
            return match ? match[1] : null;
        }

        function markMessages(root) {
            const messages = root.querySelectorAll('[data-list-item-id^="chat-messages"]');
            for (const message of messages) {
                const authorId = authorIdOf(message);
                if (!authorId) continue;

                const currentUser = userStore && userStore.getCurrentUser && userStore.getCurrentUser();
                const user = userStore && userStore.getUser ? userStore.getUser(authorId) : null;

                message.dataset.authorId = authorId;
                if (user && user.username) message.dataset.authorUsername = user.username;
                message.dataset.isSelf = String(!!currentUser && currentUser.id === authorId);

                // Extra, not in Vencord: the message and channel ids, so a
                // theme can target one message. Read from Discord's own id.
                const ids = /^chat-messages-(\d+)-(\d+)$/.exec(
                    message.getAttribute("data-list-item-id") || ""
                );
                if (ids) {
                    message.dataset.channelId = ids[1];
                    message.dataset.messageId = ids[2];
                }
            }
        }

        function scan(root) {
            if (stopped || !root || root.nodeType !== 1) return;
            markTabs(root);
            markAvatars(root);
            markMessages(root);
        }

        function scanAll() {
            if (stopped || !document.body) return;
            scan(document.body);
        }

        const helper = {
            rescan: () => scanAll(),
            count: () => document.querySelectorAll("[data-message-id]").length
        };
        root.RiftCord.themeAttributes = helper;

        scanAll();
        // Discord renders in steps, so a few passes catch what arrives late.
        scanTimer = setInterval(scanAll, scanEvery);

        const observer = new MutationObserver(records => {
            if (stopped) return;
            for (const record of records) {
                for (const node of record.addedNodes) {
                    if (node.nodeType === 1) scan(node);
                }
            }
        });

        const startObserver = () => {
            if (observer.__started || stopped) return;
            observer.__started = true;
            observer.observe(document.body, { childList: true, subtree: true });
        };

        if (document.body) startObserver();
        else ctx.waitFor(() => document.body, startObserver, { timeout: 30_000 });

        return () => {
            stopped = true;
            observer.disconnect();
            clearInterval(scanTimer);
            if (root.RiftCord) {
                if (root.RiftCord.themeAttributes === helper) delete root.RiftCord.themeAttributes;
                if (!hadRoot && Object.keys(root.RiftCord).length === 0) delete root.RiftCord;
            }
        };
    }
};
