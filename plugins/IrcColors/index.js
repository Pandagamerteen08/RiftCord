"use strict";
/*
 * Port of Vencord's ircColors (GPL-3.0-or-later).
 *
 * Vencord replaces the colour Discord passes to the message component.
 * RiftCord colours the author name in the page instead. The colour comes from
 * a hash of the user id and the seed, so one user always has one colour.
 *
 * Vencord uses xxhash64. This port uses FNV-1a (64 bit), so the exact colours
 * differ from Vencord while the behaviour is the same.
 *
 * RiftCord extras: `excludeUsers` leaves chosen users unpainted, `bold` makes
 * the colour bolder, `scanDelayMs` sets the rescan delay, and a right click on
 * a coloured name copies its colour to the clipboard.
 */

const MARK = "riftcord-irc";

function hashColor(id, seed, lightness, saturation) {
    const key = String(id) + String(seed);
    let hash;
    try {
        let value = 14695981039346656037n;
        for (let index = 0; index < key.length; index++) {
            value ^= BigInt(key.charCodeAt(index));
            value = (value * 1099511628211n) & 0xffffffffffffffffn;
        }
        hash = Number(value % 360n);
    } catch {
        // No BigInt: good enough, just a different colour set.
        let value = 0;
        for (let index = 0; index < key.length; index++) {
            value = (value * 31 + key.charCodeAt(index)) % 360;
        }
        hash = value;
    }
    return "hsl(" + hash + ", " + saturation + "%, " + lightness + "%)";
}

function userIdFromAvatar(element) {
    const image = element.querySelector("img[src]");
    if (!image) return null;
    const match = /\/(?:avatars|users)\/(\d+)\//.exec(image.src);
    return match ? match[1] : null;
}

/** Read the user id from a message author name or a member list row. */
function userIdOf(element) {
    const id = element.id || "";
    const fromMessage = /^message-username-(\d+)$/.exec(id);
    if (fromMessage) return fromMessage[1];

    const row = element.closest('[data-list-item-id^="members-"]');
    if (row) {
        const match = /^members-(\d+)/.exec(row.getAttribute("data-list-item-id") || "");
        if (match) return match[1];
        return userIdFromAvatar(row);
    }

    const link = element.closest('a[href^="/users/"], a[href*="/users/"]');
    if (link) {
        const match = /\/users\/(\d+)/.exec(link.getAttribute("href") || "");
        if (match) return match[1];
    }
    return null;
}

function isDirectMessage() {
    return !document.querySelector('[class*="membersWrap"], [data-list-id="members"]');
}

module.exports = {
    name: "ircColors",
    displayName: "IrcColors",
    description: "Gives every user a unique username colour in chat, like an IRC client.",
    authors: ["Grzesiek11", "jamesbt365", "RiftCord"],

    start(ctx) {
        const lightness = Math.min(100, Math.max(0, Number(ctx.option("lightness", 70))));
        const saturation = Math.min(100, Math.max(0, Number(ctx.option("saturation", 100))));
        const seed = String(ctx.option("seed", "") || "");
        const memberListColors = !!ctx.option("memberListColors", true);
        const onlyWithoutColor = !!ctx.option("applyColorOnlyToUsersWithoutColor", false);
        const onlyInDms = !!ctx.option("applyColorOnlyInDms", false);
        const excludeUsers = String(ctx.option("excludeUsers", "") || "")
            .split(/[\s,]+/)
            .filter(Boolean);
        const bold = !!ctx.option("bold", false);
        const scanDelayMs = Math.max(30, Number(ctx.option("scanDelayMs", 150)) || 150);

        ctx.css(
            "ircColors",
            [
                "." + MARK + "{color:var(--riftcord-irc-color)!important;",
                "-webkit-text-fill-color:var(--riftcord-irc-color)!important;",
                "background-image:none!important;-webkit-background-clip:border-box!important}",
                bold ? "." + MARK + "{font-weight:700!important}" : ""
            ].join("")
        );

        const selector = memberListColors
            ? '[id^="message-username-"], [data-list-item-id^="members-"] [class*="username"], [data-list-item-id^="members-"] [class*="name"]'
            : '[id^="message-username-"]';

        function paint(element) {
            if (!element || element.classList.contains(MARK)) return;
            const userId = userIdOf(element);
            if (!userId) return;
            if (excludeUsers.includes(userId)) return;

            if (onlyInDms && !isDirectMessage()) return;

            if (onlyWithoutColor) {
                const style = getComputedStyle(element);
                const gradient = style.backgroundImage && style.backgroundImage !== "none";
                const ownColor = style.color && style.color !== "rgb(255, 255, 255)";
                if (gradient || ownColor) return;
            }

            element.style.setProperty(
                "--riftcord-irc-color",
                hashColor(userId, seed, lightness, saturation)
            );
            element.classList.add(MARK);
        }

        function scan(root) {
            if (!root || root.nodeType !== 1) return;
            if (root.matches && root.matches(selector)) paint(root);
            if (root.querySelectorAll) {
                for (const element of root.querySelectorAll(selector)) paint(element);
            }
        }

        let pending = new Set();
        let timer = null;

        function flush() {
            timer = null;
            const nodes = pending;
            pending = new Set();
            for (const node of nodes) scan(node);
        }

        function schedule(node) {
            pending.add(node);
            if (timer) return;
            timer = setTimeout(flush, scanDelayMs);
        }

        const onContextMenu = event => {
            const target = event.target && event.target.closest ? event.target.closest("." + MARK) : null;
            if (!target) return;
            const value = target.style.getPropertyValue("--riftcord-irc-color");
            if (!value) return;
            event.preventDefault();
            try {
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    Promise.resolve(navigator.clipboard.writeText(value)).then(
                        () => ctx.log("ircColors: copied", value),
                        () => ctx.log("ircColors: copy failed, colour is", value)
                    );
                    return;
                }
            } catch {
                // Fall through to the log line.
            }
            ctx.log("ircColors: colour is", value);
        };
        document.addEventListener("contextmenu", onContextMenu, true);

        const observer = new MutationObserver(records => {
            for (const record of records) {
                for (const node of record.addedNodes) {
                    if (node.nodeType === 1) schedule(node);
                }
            }
        });
        observer.observe(document.body || document.documentElement, {
            childList: true,
            subtree: true
        });

        scan(document.body);

        return () => {
            observer.disconnect();
            document.removeEventListener("contextmenu", onContextMenu, true);
            if (timer) clearTimeout(timer);
            for (const element of document.querySelectorAll("." + MARK)) {
                element.style.removeProperty("--riftcord-irc-color");
                element.classList.remove(MARK);
            }
            ctx.removeCss("ircColors");
        };
    }
};
