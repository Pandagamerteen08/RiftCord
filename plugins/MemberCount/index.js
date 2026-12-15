"use strict";
/*
 * RiftCord port of Vencord's MemberCount (GPL-3.0-or-later).
 *
 * Vencord adds a React component to the member list header and to the server
 * tooltip. RiftCord has no React component patch, so it adds a small row to the
 * top of the member list and keeps the numbers in step with Discord's stores.
 *
 * Discord modules: GuildMemberCountStore, VoiceStateStore, PermissionStore,
 * SelectedGuildStore, SelectedChannelStore and the Flux dispatcher.
 *
 * RiftCord extras beyond Vencord:
 *  - `hideWhenZero` (false): hide the row when Discord reports 0 members.
 *  - `shortNumbers` (false): show 1234 as 1.2K.
 *  - `refreshMs` (2000): how often the row is refreshed (500 to 30000).
 *  - New behaviour: click the row to copy a one-line server summary.
 */

const VIEW_CHANNEL = 1n << 10n;
const NUMBER = new Intl.NumberFormat();

const CIRCLE = '<svg viewBox="0 0 24 24" width="18" height="18"><circle cx="12" cy="12" r="8" fill="var(--status-online)"/></svg>';
const RING = '<svg viewBox="0 0 24 24" width="15" height="15"><circle cx="12" cy="12" r="8" fill="none" stroke="var(--interactive-normal)" stroke-width="4"/></svg>';
const MIC =
    '<svg viewBox="0 0 32 32" width="15" height="15" fill="currentColor"><path d="M15.7 3c-2.9 0-5.3 2.4-5.3 5.3v5.4c0 2.9 2.4 5.3 5.3 5.3s5.3-2.4 5.3-5.3V8.3C21 5.4 18.6 3 15.7 3Z"/><path d="M7.7 13.7a1.3 1.3 0 0 0-2.7 0c0 5.2 3.8 9.5 8.7 10.3V27h-2.7a1.3 1.3 0 0 0 0 2.7h8a1.3 1.3 0 0 0 0-2.7H17v-3c4.9-.8 8.7-5.1 8.7-10.3a1.3 1.3 0 0 0-2.7 0 6.9 6.9 0 0 1-13.8 0Z"/></svg>';

module.exports = {
    name: "memberCount",
    displayName: "MemberCount",
    description: "Shows online members, total members and members in voice at the top of the member list.",
    authors: ["Vendicated", "Commandtechno", "Apexo", "RiftCord"],

    start(ctx) {
        const showInList = !!ctx.option("memberList", true);
        const showInTooltip = !!ctx.option("toolTip", true);
        const includeVoice = !!ctx.option("voiceActivity", true);
        const hideWhenZero = !!ctx.option("hideWhenZero", false);
        const shortNumbers = !!ctx.option("shortNumbers", false);
        const refreshMs = Math.min(30000, Math.max(500, Number(ctx.option("refreshMs", 2000)) || 2000));

        if (!showInList) {
            // A server tooltip is drawn by Discord from its own component; there
            // is no safe place to add a line from outside. Say so, do nothing.
            ctx.log("memberCount: memberList is off, and the server tooltip cannot be reached, plugin idle");
            return;
        }

        const modules = {};
        const onlineCounts = new Map();
        let host = null;
        let widget = null;
        let stopped = false;
        let stopWaiting = null;
        let lastSummary = "";

        function fmt(value) {
            if (!shortNumbers) return NUMBER.format(value);
            if (value >= 1e6) return (value / 1e6).toFixed(1).replace(/\.0$/, "") + "M";
            if (value >= 1e3) return (value / 1e3).toFixed(1).replace(/\.0$/, "") + "K";
            return String(value);
        }

        function copyText(text) {
            try {
                if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
                    const result = navigator.clipboard.writeText(text);
                    if (result && typeof result.then === "function") {
                        result.then(
                            () => ctx.log("memberCount: copied the summary"),
                            () => ctx.log("memberCount: copy failed")
                        );
                    }
                    return;
                }
            } catch {
                // Fall through to the log line.
            }
            ctx.log("memberCount: clipboard not available; summary:", text);
        }

        function onWidgetClick() {
            if (lastSummary) copyText(lastSummary);
        }

        function find() {
            modules.guildCount = modules.guildCount || ctx.webpack.findByProps("getMemberCount");
            modules.selectedGuild =
                modules.selectedGuild || ctx.webpack.findByProps("getGuildId", "getLastSelectedGuildId");
            modules.selectedChannel =
                modules.selectedChannel || ctx.webpack.findByProps("getChannelId", "getLastSelectedChannelId");
            modules.voiceState =
                modules.voiceState || ctx.webpack.findByProps("getVoiceStates", "getVoiceStateForUser");
            modules.channel = modules.channel || ctx.webpack.findByProps("getChannel", "getChannels");
            modules.permissions = modules.permissions || ctx.webpack.findByProps("can", "canBasicChannel");
            return !!(modules.guildCount && modules.selectedGuild);
        }

        function guildIdNow() {
            try {
                const direct = modules.selectedGuild ? modules.selectedGuild.getGuildId() : null;
                if (direct) return direct;
                const channelId = modules.selectedChannel ? modules.selectedChannel.getChannelId() : null;
                const channel = channelId && modules.channel ? modules.channel.getChannel(channelId) : null;
                return (channel && channel.guild_id) || null;
            } catch {
                return null;
            }
        }

        function makeWidget() {
            const row = document.createElement("div");
            row.className = "riftcord-mc";
            row.innerHTML =
                '<span class="mc-pair" title="online in this channel">' +
                CIRCLE +
                '<span class="mc-online">?</span></span>' +
                '<span class="mc-pair" title="total server members">' +
                RING +
                '<span class="mc-total">?</span></span>' +
                '<span class="mc-pair mc-voice" title="members in voice">' +
                MIC +
                '<span class="mc-voice-count">0</span></span>';
            row.addEventListener("click", onWidgetClick);
            return row;
        }

        /** The scroll box that holds the member list, or null when it is closed. */
        function listHost() {
            const wrap = document.querySelector('div[class*="membersWrap"]');
            if (!wrap) return null;
            for (const child of wrap.children) {
                if (child.nodeType === 1) return child;
            }
            return null;
        }

        function voiceCount(guildId) {
            if (!includeVoice || !guildId || !modules.voiceState) return 0;
            let active = 0;
            try {
                const states = modules.voiceState.getVoiceStates(guildId) || {};
                for (const state of Object.values(states)) {
                    if (!state || !state.channelId) continue;
                    if (state.selfStream && !state.channelId) continue;
                    const channel = modules.channel ? modules.channel.getChannel(state.channelId) : null;
                    // Without a permission store, count it: better a number than none.
                    if (channel && modules.permissions && typeof modules.permissions.can === "function") {
                        let allowed = true;
                        try {
                            allowed = modules.permissions.can(VIEW_CHANNEL, channel);
                        } catch {
                            allowed = true;
                        }
                        if (!allowed) continue;
                    }
                    active++;
                }
            } catch {
                return 0;
            }
            return active;
        }

        function update() {
            if (stopped || !find()) return;

            const guildId = guildIdNow();
            if (!guildId) {
                if (widget) widget.style.display = "none";
                return;
            }

            const nextHost = listHost();
            if (nextHost !== host) {
                host = nextHost;
                widget = null;
                if (host) {
                    const existing = host.querySelector(":scope > .riftcord-mc");
                    widget = existing || null;
                }
            }
            if (!host) return;

            if (!widget) {
                widget = makeWidget();
                host.insertBefore(widget, host.firstChild);
            }
            widget.style.display = "";

            let total = null;
            try {
                total = modules.guildCount.getMemberCount(guildId);
            } catch {
                total = null;
            }
            if (total == null || (hideWhenZero && total === 0)) {
                widget.style.display = "none";
                return;
            }

            // Discord tells us the online number through member list events.
            // Before the first one arrives, show "?" as Vencord does.
            const online = onlineCounts.has(guildId) ? onlineCounts.get(guildId) : null;

            const inVoice = voiceCount(guildId);
            widget.querySelector(".mc-online").textContent = online == null ? "?" : fmt(online);
            widget.querySelector(".mc-total").textContent = fmt(total);
            widget.querySelector(".mc-voice-count").textContent = fmt(inVoice);
            widget.querySelector(".mc-voice").style.display = inVoice > 0 ? "" : "none";
            widget.title =
                (online == null ? "online unknown" : NUMBER.format(online) + " online") +
                ", " +
                NUMBER.format(total) +
                " total, " +
                NUMBER.format(inVoice) +
                " in voice - click to copy";
            lastSummary =
                NUMBER.format(total) +
                " members, " +
                (online == null ? "unknown online" : NUMBER.format(online) + " online") +
                ", " +
                NUMBER.format(inVoice) +
                " in voice";
        }

        ctx.css(
            "memberCount",
            [
                ".riftcord-mc{display:flex;align-items:center;justify-content:center;gap:.85em;",
                "padding:8px 8px 0;font-size:12px;line-height:16px;color:var(--header-secondary);",
                "border-bottom:1px solid var(--background-modifier-accent);margin-bottom:4px;cursor:pointer}",
                ".riftcord-mc .mc-pair{display:flex;align-items:center;gap:.35em}",
                ".riftcord-mc .mc-online{color:var(--status-online)}",
                ".riftcord-mc .mc-total{color:var(--text-normal)}",
                ".riftcord-mc .mc-voice{color:var(--text-normal)}"
            ].join("")
        );

        // Online counts come from the member list events, as in Vencord's own
        // OnlineMemberCountStore.
        stopWaiting = ctx.waitFor(
            () => ctx.webpack.findByProps("dispatch", "subscribe", "register"),
            dispatcher => {
                try {
                    ctx.patch(dispatcher, "dispatch", {
                        after(args) {
                            const event = args[0];
                            if (!event || typeof event.type !== "string") return;
                            try {
                                if (event.type === "GUILD_MEMBER_LIST_UPDATE" && Array.isArray(event.groups)) {
                                    let sum = 0;
                                    for (const group of event.groups) {
                                        if (group && group.id !== "offline") sum += group.count || 0;
                                    }
                                    onlineCounts.set(event.guildId, sum);
                                } else if (event.type === "ONLINE_GUILD_MEMBER_COUNT_UPDATE") {
                                    onlineCounts.set(event.guildId, event.count);
                                } else if (event.type === "CHANNEL_SELECT" || event.type === "GUILD_SELECT") {
                                    update();
                                }
                            } catch {
                                // A weird event must not break Discord.
                            }
                        }
                    });
                } catch (error) {
                    ctx.log("memberCount: cannot patch the dispatcher:", String(error));
                }
            },
            { interval: 250 }
        );

        // The member list is redrawn often and lives in the page, so a light
        // poll keeps the row in place. It stops with the plugin.
        const timer = setInterval(update, refreshMs);
        if (document.body) update();

        ctx.log("memberCount ready; tooltip line", showInTooltip ? "not available from a plugin" : "off");

        return () => {
            stopped = true;
            clearInterval(timer);
            if (stopWaiting) stopWaiting();
            if (widget) widget.remove();
            widget = null;
            host = null;
            lastSummary = "";
            ctx.removeCss("memberCount");
        };
    }
};
