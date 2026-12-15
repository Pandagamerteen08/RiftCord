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
 *   --avatar-url-128 ... 4096    on avatar pictures, for theme use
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
            for (const size of AVATAR_SIZES) {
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

        scanAll();
        // Discord renders in steps, so a few passes catch what arrives late.
        scanTimer = setInterval(scanAll, 1000);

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
        };
    }
};
