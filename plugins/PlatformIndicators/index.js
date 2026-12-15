"use strict";
/*
 * RiftCord port of Vencord's PlatformIndicators plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord adds badges to the member list, to profiles and inside messages.
 * RiftCord has no badge API, so the icons are added as DOM nodes:
 *   * next to each name in the member list (option "list")
 *   * next to the author name of each message (option "messages")
 * The icon, the colour and the tooltip follow Vencord.
 *
 * RiftCord extras (not in Vencord): `iconSize` sets the icon size (12 to 24),
 * `showTooltip` turns the hover text on or off, `refreshMs` sets how often the
 * icons are re-checked, and `copyIdOnClick` copies the user's id when an icon
 * row is clicked.
 */

const STYLE_ID = "platformIndicators";
const MARK = "data-riftcord-platform";
const REFRESH_MS = 2000;

const ICONS = {
    desktop: {
        viewBox: "0 0 24 24",
        path: "M4 2.5c-1.103 0-2 .897-2 2v11c0 1.104.897 2 2 2h7v2H7v2h10v-2h-4v-2h7c1.103 0 2-.896 2-2v-11c0-1.103-.897-2-2-2H4Zm16 2v9H4v-9h16Z"
    },
    web: {
        viewBox: "0 0 24 24",
        path: "M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2Zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93Zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39Z"
    },
    mobile: {
        viewBox: "0 0 1000 1500",
        path: "M187 0h626c103 0 187 84 187 187v1126c0 103-84 187-187 187H187C84 1500 0 1416 0 1313V187C0 84 84 0 187 0Zm-62 1000h750V250H125Zm375 125c-69 0-125 56-125 125s56 125 125 125 125-56 125-125-56-125-125-125Z"
    },
    embedded: {
        viewBox: "0 0 24 24",
        path: "M3.06 20.4q-1.53 0-2.37-1.065T.06 16.74l1.26-9q.27-1.8 1.605-2.97T6.06 3.6h11.88q1.8 0 3.135 1.17t1.605 2.97l1.26 9q.21 1.53-.63 2.595T20.94 20.4q-.63 0-1.17-.225T18.78 19.5l-2.7-2.7H7.92l-2.7 2.7q-.45.45-.99.675t-1.17.225Zm14.94-7.2q.51 0 .855-.345T19.2 12q0-.51-.345-.855T18 10.8q-.51 0-.855.345T16.8 12q0 .51.345.855T18 13.2Zm-2.4-3.6q.51 0 .855-.345T16.8 8.4q0-.51-.345-.855T15.6 7.2q-.51 0-.855.345T14.4 8.4q0 .51.345.855T15.6 9.6ZM6.9 13.2h1.8v-2.1h2.1v-1.8h-2.1v-2.1h-1.8v2.1h-2.1v1.8h2.1v2.1Z"
    },
    vr: {
        viewBox: "0 4 24 16",
        path: "M8.46 8.64a1 1 0 0 1 1 1c0 .44-.3.8-.72.92l-.11.07c-.08.06-.2.19-.2.41a.99.99 0 0 1-.98.86h-.06a1 1 0 0 1-.94-1.05l.02-.32c.05-1.06.92-1.9 1.99-1.9ZM15.55 5a5.5 5.5 0 0 1 5.15 3.67h.3a2 2 0 0 1 2 2v3.18a2 2 0 0 1-2 1.99h-.2A4.54 4.54 0 0 1 16.55 19a4.45 4.45 0 0 1-3.6-1.83 1.2 1.2 0 0 0-1.9 0 4.44 4.44 0 0 1-3.9 1.82 4.54 4.54 0 0 1-3.94-3.15H3a2 2 0 0 1-2-2v-3.18c0-1.1.9-1.99 2-1.99h.3A5.5 5.5 0 0 1 8.46 5h7.09Z"
    }
};

const STATUS_COLOURS = {
    online: "#23a55a",
    idle: "#f0b232",
    dnd: "#f23f43",
    offline: "#80848e",
    streaming: "#593695",
    invisible: "#80848e"
};

const CSS = `
.riftcord-platform-indicators{display:inline-flex;gap:2px;align-items:center;vertical-align:top;margin-left:4px}
.riftcord-platform-indicators svg{display:block}
`;

function tooltipFor(platform) {
    if (platform === "embedded") return "Embedded (Console or Game)";
    if (platform === "vr") return "VR";
    return platform.charAt(0).toUpperCase() + platform.slice(1);
}

function makeIcon(platform, status, size, showTooltip) {
    const spec = ICONS[platform] || ICONS.desktop;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", spec.viewBox);
    svg.setAttribute("width", String(size));
    svg.setAttribute("height", String(size));
    svg.setAttribute("fill", STATUS_COLOURS[status] || STATUS_COLOURS.offline);
    svg.style.marginLeft = "1px";
    if (showTooltip) {
        const title = document.createElementNS("http://www.w3.org/2000/svg", "title");
        title.textContent = tooltipFor(platform);
        svg.append(title);
    }
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", spec.path);
    svg.append(path);
    return svg;
}

/** Replace the icon row for one element, or add it. */
function draw(ctx, host, statusMap, userId, cfg) {
    const platforms = Object.keys(statusMap || {});
    const key = platforms.map(name => name + ":" + statusMap[name]).join(",");
    const existing = host.querySelector(":scope > .riftcord-platform-indicators");

    if (!platforms.length) {
        if (existing) existing.remove();
        return;
    }
    if (existing && existing.getAttribute("data-key") === key) return;
    if (existing) existing.remove();

    const row = document.createElement("span");
    row.className = "riftcord-platform-indicators";
    row.setAttribute("data-key", key);
    for (const platform of platforms) {
        row.appendChild(makeIcon(platform, statusMap[platform], cfg.size, cfg.showTooltip));
    }
    if (cfg.copyIdOnClick && userId) {
        row.title = "Click to copy this user's ID";
        row.style.cursor = "pointer";
        row.addEventListener("click", event => {
            event.preventDefault();
            event.stopPropagation();
            try {
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(userId);
                }
                ctx.log("platformIndicators: copied user id", userId);
            } catch (error) {
                ctx.log("platformIndicators: copy failed", String(error));
            }
        });
    }
    host.appendChild(row);
}

module.exports = {
    name: "platformIndicators",
    displayName: "PlatformIndicators",
    description: "Shows which platform a user is on (desktop, mobile, web) next to names.",
    authors: ["kemo", "TheSun", "Nuckyz", "Vendicated"],

    start(ctx) {
        const webpack = ctx.webpack;
        let timer = null;
        let stopped = false;

        const cfg = {
            size: Math.min(24, Math.max(12, Number(ctx.option("iconSize", 14)) || 14)),
            showTooltip: !!ctx.option("showTooltip", true),
            copyIdOnClick: !!ctx.option("copyIdOnClick", true)
        };
        const refreshMs = Math.min(60_000, Math.max(500, Number(ctx.option("refreshMs", REFRESH_MS)) || REFRESH_MS));

        ctx.css(STYLE_ID, CSS);

        const scan = () => {
            if (stopped) return;

            const PresenceStore = webpack.findByProps("getClientStatus", "getStatus");
            const UserStore = webpack.findByProps("getUser", "getCurrentUser");
            const AuthStore = webpack.findByProps("getId", "getToken");
            const SessionsStore = webpack.findByProps("getSessions");
            const MessageStore = webpack.findByProps("getMessage", "getMessages");
            if (!PresenceStore || !UserStore) return;

            const myId = AuthStore && typeof AuthStore.getId === "function" ? AuthStore.getId() : null;

            // Own account: Discord only reports the full client list in the
            // sessions store, so read that instead of the presence.
            const ownStatuses = () => {
                if (!SessionsStore) return {};
                let sessions;
                try {
                    sessions = SessionsStore.getSessions();
                } catch {
                    return {};
                }
                if (!sessions || typeof sessions !== "object") return {};
                const out = {};
                for (const session of Object.values(sessions)) {
                    const client = session && session.clientInfo && session.clientInfo.client;
                    if (client && client !== "unknown") out[client] = session.status;
                }
                return out;
            };

            const statusesFor = userId => {
                if (userId === myId) return ownStatuses();
                const user = UserStore.getUser(userId);
                if (user && user.bot) return {};
                try {
                    return PresenceStore.getClientStatus(userId) || {};
                } catch {
                    return {};
                }
            };

            if (ctx.option("list", true)) {
                for (const node of document.querySelectorAll('[data-list-item-id^="members___"]')) {
                    const userId = node.getAttribute("data-list-item-id").slice("members___".length);
                    if (!userId) continue;
                    const target = node.querySelector('[class*="name"]') || node;
                    if (target) draw(ctx, target, statusesFor(userId), userId, cfg);
                }
            }

            if (ctx.option("messages", true) && MessageStore) {
                for (const node of document.querySelectorAll('li[id^="chat-messages-"]')) {
                    const id = node.id.slice("chat-messages-".length);
                    const split = id.lastIndexOf("-");
                    if (split < 0) continue;
                    const channelId = id.slice(0, split);
                    const messageId = id.slice(split + 1);

                    let message;
                    try {
                        message = MessageStore.getMessage(channelId, messageId);
                    } catch {
                        message = null;
                    }
                    if (!message || !message.author) continue;

                    const header = node.querySelector("h3");
                    if (!header) continue;
                    draw(ctx, header, statusesFor(message.author.id), message.author.id, cfg);
                }
            }

        };

        // One pass at once, then keep the icons in step with status changes.
        timer = setInterval(() => {
            try {
                scan();
            } catch (error) {
                ctx.log("platform scan failed:", String(error));
            }
        }, refreshMs);

        try {
            scan();
        } catch (error) {
            ctx.log("platform scan failed:", String(error));
        }

        if (ctx.option("colorMobileIndicator", true)) {
            ctx.log("colorMobileIndicator is kept in the settings file; the avatar colour cannot be patched yet.");
        }

        return () => {
            stopped = true;
            if (timer) clearInterval(timer);
            for (const row of document.querySelectorAll(".riftcord-platform-indicators")) row.remove();
            ctx.removeCss(STYLE_ID);
        };
    }
};
