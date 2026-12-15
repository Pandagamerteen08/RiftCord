"use strict";
/*
 * RiftCord VoiceChannelInProfile. Ported from Vencord's UserVoiceShow plugin
 * (src/plugins/userVoiceShow, GPL-3.0-or-later, by Nuckyz and LordElias).
 *
 * Vencord adds a React decoration to the member list, the message header and
 * the profile popout. RiftCord has no decoration API, so this port puts the
 * same speaker icon into the DOM next to the name, and reads the voice state
 * from Discord's VoiceStateStore.
 *
 * Options kept from Vencord: showInUserProfileModal, showInMemberList,
 * showInMessages (all true by default).
 *
 * Click once to open the channel, click twice to join it.
 *
 * RiftCord extras: `iconSize` (12-24 px), `showMemberList` (names in the
 * tooltip), `showMemberCount` (count in the tooltip) and `altClickCopiesLink`
 * (Alt+click copies the channel link to the clipboard).
 */

const SVG_NS = "http://www.w3.org/2000/svg";
const MARK = "riftcordUvs";
const KEY = "uvsKey";

const CSS = [
    '[data-riftcord-uvs] { display: inline-flex; align-items: center; justify-content: center;',
    "color: var(--interactive-icon-default); cursor: pointer; margin-left: 4px; vertical-align: middle; }",
    '[data-riftcord-uvs]:hover { color: var(--interactive-icon-hover); }',
    '[data-riftcord-uvs="profile"] { transform: translateY(1.5px); }'
].join("");

const ICONS = {
    speaker: [
        "M12 3a1 1 0 0 0-1-1h-.06a1 1 0 0 0-.74.32L5.92 7H3a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h2.92l4.28 4.68a1 1 0 0 0 .74.32H11a1 1 0 0 0 1-1V3ZM15.1 20.75c-.58.14-1.1-.33-1.1-.92v-.03c0-.5.37-.92.85-1.05a7 7 0 0 0 0-13.5A1.11 1.11 0 0 1 14 4.2v-.03c0-.6.52-1.06 1.1-.92a9 9 0 0 1 0 17.5Z"
    ],
    muted: [
        "m2.7 22.7 20-20a1 1 0 0 0-1.4-1.4l-20 20a1 1 0 1 0 1.4 1.4ZM10.8 17.32c-.21.21-.1.58.2.62V20H9a1 1 0 1 0 0 2h6a1 1 0 1 0 0-2h-2v-2.06A8 8 0 0 0 20 10a1 1 0 0 0-2 0c0 1.45-.52 2.79-1.38 3.83l-.02.02A5.99 5.99 0 0 1 12.32 16a.52.52 0 0 0-.34.15l-1.18 1.18ZM15.36 4.52c.15-.15.19-.38.08-.56A4 4 0 0 0 8 6v4c0 .3.03.58.1.86.07.34.49.43.74.18l6.52-6.52ZM5.06 13.98c.16.28.53.31.75.09l.75-.75c.16-.16.19-.4.08-.61A5.97 5.97 0 0 1 6 10a1 1 0 0 0-2 0c0 1.45.39 2.81 1.06 3.98Z"
    ],
    deaf: [
        "M22.7 2.7a1 1 0 0 0-1.4-1.4l-20 20a1 1 0 1 0 1.4 1.4l20-20ZM17.06 2.94a.48.48 0 0 0-.11-.77A11 11 0 0 0 2.18 16.94c.14.3.53.35.76.12l3.2-3.2c.25-.25.15-.68-.2-.76a5 5 0 0 0-1.02-.1H3.05a9 9 0 0 1 12.66-9.2c.2.09.44.05.59-.1l.76-.76ZM20.2 8.28a.52.52 0 0 1 .1-.58l.76-.76a.48.48 0 0 1 .77.11 11 11 0 0 1-4.5 14.57c-1.27.71-2.73.23-3.55-.74a3.1 3.1 0 0 1-.17-3.78l1.38-1.97a5 5 0 0 1 4.1-2.13h1.86a9.1 9.1 0 0 0-.75-4.72ZM10.1 17.9c.25-.25.65-.18.74.14a3.1 3.1 0 0 1-.62 2.84 2.85 2.85 0 0 1-3.55.74.16.16 0 0 1-.04-.25l3.48-3.48Z"
    ],
    locked: [
        "M16 4h.5v-.5a2.5 2.5 0 0 1 5 0V4h.5a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-6a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Zm4-.5V4h-2v-.5a1 1 0 1 1 2 0Z",
        "M11 2a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1h-.06a1 1 0 0 1-.74-.32L5.92 17H3a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h2.92l4.28-4.68a1 1 0 0 1 .74-.32H11ZM20.5 12c-.28 0-.5.22-.52.5a7 7 0 0 1-5.13 6.25c-.48.13-.85.55-.85 1.05v.03c0 .6.52 1.06 1.1.92a9 9 0 0 0 6.89-8.25.48.48 0 0 0-.49-.5h-1ZM16.5 12c-.28 0-.5.23-.54.5a3 3 0 0 1-1.33 2.02c-.35.23-.63.6-.63 1.02v.14c0 .63.59 1.1 1.16.83a5 5 0 0 0 2.82-4.01c.02-.28-.2-.5-.48-.5h-1Z"
    ]
};

const VIEW_CHANNEL = 1024n;
const VOICE_TYPES = [1, 2, 3, 13];

module.exports = {
    name: "userVoiceShow",
    displayName: "VoiceChannelInProfile",
    description: "Shows a speaker next to a user who is in a voice channel: in the member list, messages and profiles.",
    authors: ["Nuckyz (Vencord)", "LordElias (Vencord)", "RiftCord"],

    start(ctx) {
        let stopped = false;
        let found = {};
        const clickTimers = new Map();

        ctx.css("userVoiceShow", CSS);

        const safe = (fn, fallback) => {
            try {
                const value = fn();
                return value === undefined ? fallback : value;
            } catch {
                return fallback;
            }
        };

        function modules() {
            if (!found.voice) found.voice = ctx.webpack.findByProps("getVoiceStateForUser");
            if (!found.channel) found.channel = ctx.webpack.findByProps("getChannel");
            if (!found.user) found.user = ctx.webpack.findByProps("getCurrentUser", "getUser");
            if (!found.permission) found.permission = ctx.webpack.findByProps("can", "canBasicChannel");
            if (!found.permissions) found.permissions = ctx.webpack.findByProps("VIEW_CHANNEL", "CONNECT");
            if (!found.select) found.select = ctx.webpack.findByProps("selectVoiceChannel");
            if (!found.router) found.router = ctx.webpack.findByProps("transitionToChannel");
            return !!(found.voice && found.channel);
        }

        function userIdFromAvatar(element) {
            const image = element.querySelector('img[src*="/avatars/"], img[src*="/users/"]');
            if (!image) return null;
            const match = /\/avatars\/(\d{17,20})\//.exec(image.src) || /\/users\/(\d{17,20})\//.exec(image.src);
            return match ? match[1] : null;
        }

        function channelName(channel) {
            if (!channel) return "a voice channel";
            if (channel.name) return channel.name;
            return "a voice channel";
        }

        function canSee(channel) {
            if (!found.permission) return true;
            const bits = found.permissions && found.permissions.VIEW_CHANNEL;
            if (bits === undefined) return true;
            try {
                return found.permission.can(bits, channel);
            } catch {
                return true;
            }
        }

        /** What the icon needs to know about one user. */
        function voiceStateOf(userId) {
            const state = safe(() => found.voice.getVoiceStateForUser(userId), null);
            const channelId = state && state.channelId;
            if (!channelId) return null;

            const channel = safe(() => found.channel.getChannel(channelId), null);
            if (!channel) return null;
            if (!VOICE_TYPES.includes(channel.type)) return null;
            if (!canSee(channel)) return null;

            const isDM = channel.type === 1 || channel.type === 3;
            const isMuted = !!(state.mute || state.selfMute);
            const isDeaf = !!(state.deaf || state.selfDeaf);
            const isLocked =
                !isDM &&
                !!found.permission &&
                found.permissions &&
                found.permissions.CONNECT !== undefined &&
                !safe(() => found.permission.can(found.permissions.CONNECT, channel), true);

            return { channelId, channel, isMuted, isDeaf, isLocked };
        }

        function membersOf(channelId) {
            const states = safe(() => found.voice.getVoiceStatesForChannel(channelId), null);
            if (!states) return "";
            const names = [];
            for (const id of Object.keys(states)) {
                const user = found.user && safe(() => found.user.getUser(id), null);
                if (user) names.push(user.globalName || user.username || id);
            }
            return names.join(", ");
        }

        function makeIcon(kind, state, size) {
            const icon = document.createElement("span");
            icon.dataset[MARK] = kind;
            icon.dataset[KEY] =
                state.channelId + ":" + (state.isMuted ? "m" : "") + (state.isDeaf ? "d" : "") + (state.isLocked ? "l" : "");
            icon.setAttribute("role", "button");

            const name = state.isLocked ? "locked" : state.isDeaf ? "deaf" : state.isMuted ? "muted" : "speaker";
            const svg = document.createElementNS(SVG_NS, "svg");
            svg.setAttribute("width", String(size));
            svg.setAttribute("height", String(size));
            svg.setAttribute("viewBox", "0 0 24 24");
            svg.setAttribute("fill", "currentColor");
            for (const d of ICONS[name]) {
                const path = document.createElementNS(SVG_NS, "path");
                path.setAttribute("d", d);
                svg.appendChild(path);
            }
            icon.appendChild(svg);

            const inChannel = membersOf(state.channelId);
            const showMembers = !!ctx.option("showMemberList", true);
            const showCount = !!ctx.option("showMemberCount", true);
            icon.title =
                "In voice: " + channelName(state.channel) +
                (inChannel && showCount ? " (" + inChannel.split(", ").length + ")" : "") +
                (inChannel && showMembers ? "\n" + inChannel : "");

            icon.addEventListener("click", event => {
                event.preventDefault();
                event.stopPropagation();

                // RiftCord extra: Alt+click copies the channel link.
                if (event.altKey && ctx.option("altClickCopiesLink", true)) {
                    const guildId = (state.channel && state.channel.guild_id) || "@me";
                    const link = "https://discord.com/channels/" + guildId + "/" + state.channelId;
                    try {
                        if (navigator.clipboard && navigator.clipboard.writeText) {
                            navigator.clipboard.writeText(link)
                                .then(() => ctx.log("userVoiceShow: link copied"))
                                .catch(() => ctx.log("userVoiceShow: link", link));
                        } else {
                            ctx.log("userVoiceShow: link", link);
                        }
                    } catch {
                        ctx.log("userVoiceShow: link", link);
                    }
                    return;
                }

                if (event.detail > 1) {
                    const previous = clickTimers.get(state.channelId);
                    if (previous) clearTimeout(previous);
                    clickTimers.delete(state.channelId);
                    if (state.isLocked) {
                        ctx.log("userVoiceShow: cannot join", channelName(state.channel));
                        return;
                    }
                    if (found.select) found.select.selectVoiceChannel(state.channelId);
                    return;
                }

                const timer = setTimeout(() => {
                    clickTimers.delete(state.channelId);
                    if (found.router && found.router.transitionToChannel) {
                        found.router.transitionToChannel(state.channelId);
                    }
                }, 250);
                clickTimers.set(state.channelId, timer);
            });

            return icon;
        }

        /** Put the icon in the container, or take it away when the user left. */
        function render(container, userId, kind, insert, size) {
            const existing = container.querySelector('[data-riftcord-uvs]');
            const state = userId ? voiceStateOf(userId) : null;

            if (!state) {
                if (existing) existing.remove();
                return;
            }

            const key =
                state.channelId + ":" + (state.isMuted ? "m" : "") + (state.isDeaf ? "d" : "") + (state.isLocked ? "l" : "");
            if (existing && existing.dataset[KEY] === key) return;
            if (existing) existing.remove();

            const icon = makeIcon(kind, state, size);
            insert(icon);
        }

        // RiftCord extra: size of the icon, in pixels.
        function iconSize() {
            const value = Number(ctx.option("iconSize", 16));
            return Number.isFinite(value) ? Math.min(24, Math.max(12, Math.round(value))) : 16;
        }

        function markMembers() {
            const items = document.querySelectorAll('[data-list-item-id^="members-"]');
            for (const item of items) {
                const id = item.dataset.listItemId || "";
                const userId = /(\d{17,20})$/.exec(id);
                if (!userId) continue;
                const name = item.querySelector('[class*="username"], [class*="name"]');
                if (!name || !name.parentElement) continue;
                render(item, userId[1], "member", icon => name.parentElement.appendChild(icon), iconSize());
            }
        }

        function markMessages() {
            const messages = document.querySelectorAll('[data-list-item-id^="chat-messages"]');
            for (const message of messages) {
                const userId = userIdFromAvatar(message);
                const name = message.querySelector('[id^="message-username-"]');
                if (!userId || !name || !name.parentElement) continue;
                render(
                    message,
                    userId,
                    "message",
                    icon => name.parentElement.insertBefore(icon, name.nextSibling),
                    iconSize() + 4
                );
            }
        }

        function markProfiles() {
            const profiles = document.querySelectorAll(
                '[class*="userPopout"], [class*="userProfileModal"], [class*="profilePanel"]'
            );
            for (const profile of profiles) {
                const userId = userIdFromAvatar(profile);
                if (!userId) continue;
                const name = profile.querySelector('[class*="nickname"], [class*="userTagUsername"]');
                if (!name) continue;
                render(profile, userId, "profile", icon => name.appendChild(icon), iconSize());
            }
        }

        const scan = () => {
            if (stopped || !document.body) return;
            if (!modules()) return;
            try {
                if (ctx.option("showInMemberList", true)) markMembers();
                if (ctx.option("showInMessages", true)) markMessages();
                if (ctx.option("showInUserProfileModal", true)) markProfiles();
            } catch (error) {
                ctx.log("userVoiceShow: scan failed:", String(error));
            }
        };

        const timer = setInterval(scan, 1000);
        const observer = new MutationObserver(() => scan());
        const startObserver = () => {
            if (stopped) return;
            observer.observe(document.body, { childList: true, subtree: true });
        };

        ctx.waitFor(() => document.body, () => {
            scan();
            startObserver();
        }, { timeout: 30_000 });

        setTimeout(scan, 2000);

        return () => {
            stopped = true;
            clearInterval(timer);
            observer.disconnect();
            for (const timerId of clickTimers.values()) clearTimeout(timerId);
            clickTimers.clear();
            for (const icon of document.querySelectorAll("[data-riftcord-uvs]")) icon.remove();
            ctx.removeCss("userVoiceShow");
        };
    }
};
