"use strict";
/*
 * RiftCord port of Vencord's ShowHiddenChannels plugin.
 * Vencord: src/plugins/showHiddenChannels (BigDuck, AverageReactEnjoyer, D3SOX,
 * Ven, Nuckyz, Nickyux, Rini).
 * GPL-3.0-or-later. See LICENSE.
 *
 * What it does: hidden channels stay in the channel list instead of vanishing,
 * so you can see that they exist and, for voice channels, who is connected.
 *
 * How, and why it differs from Vencord: Vencord rewrites the source of
 * Discord's channel list module to skip the permission check. RiftCord has no
 * source rewriter, so it patches Discord's own `PermissionStore.can` and lets
 * the VIEW_CHANNEL check pass for channels that match the filter. That puts the
 * channel back in the list, but Discord still refuses to open it, so the
 * channel shows the "no access" screen when you click it. Vencord's lock icon
 * and muted style need the same source rewrite, so they are not here yet.
 *
 * RiftCord extras (not in Vencord):
 *   options: `skipCategories` (leave category rows hidden), `markInList`
 *            (tag the revealed channel rows so it is clear why they are
 *            there) and `markText` (the small word in that tag).
 *   behaviour: the revealed rows get a real tag in the channel list, and
 *            `RiftCord.hiddenChannels.revealed()` lists what was revealed.
 */

const FILTER_ALL = 0;
const FILTER_VOICE = 1;
const FILTER_VOICE_WITH_USERS = 2;
const CATEGORY = 4;

module.exports = {
    name: "showHiddenChannels",
    displayName: "HiddenChannels",
    description: "Shows hidden channels in the channel list and who is connected to them.",
    authors: [
        "BigDuck",
        "AverageReactEnjoyer",
        "D3SOX",
        "Vendicated",
        "Nuckyz",
        "Nickyux",
        "Rini",
        "RiftCord"
    ],

    start(ctx) {
        const CSS_ID = "showHiddenChannels";
        const shown = new Set();
        const marked = new Set();
        let patched = null;
        let markTimer = null;

        ctx.css(
            CSS_ID,
            `
            /* Mark a revealed channel, so it is clear why it is in the list. */
            [data-list-item-id^="channels___"].riftcord-hidden::after{
                content:attr(data-riftcord-mark);margin-left:6px;font-size:10px;
                letter-spacing:.04em;text-transform:uppercase;color:#f0b232;opacity:.9}
            [data-list-item-id^="channels___"].riftcord-hidden{opacity:.92}
            `
        );

        function loadStores() {
            const PermissionStore =
                ctx.webpack.findByProps("can", "canBasicChannel") ||
                ctx.webpack.findByProps("can", "computePermissions");
            const ChannelStore =
                ctx.webpack.findByProps("getChannel", "getSortedGuildChannelIds") ||
                ctx.webpack.findByProps("getChannel", "hasChannel");
            const PermissionsBits = ctx.webpack.findByProps("ADMINISTRATOR", "VIEW_CHANNEL");
            if (!PermissionStore || !ChannelStore || !PermissionsBits) return null;
            return { PermissionStore, ChannelStore, PermissionsBits };
        }

        function filter() {
            const raw = ctx.option("channelFilter", FILTER_ALL);
            const value = typeof raw === "number" ? raw : Number(raw);
            return Number.isFinite(value) ? value : FILTER_ALL;
        }

        function hasUsers(channelId) {
            const VoiceStateStore = ctx.webpack.findByProps(
                "getVoiceStatesForChannel",
                "getVoiceState"
            );
            if (!VoiceStateStore) return false;
            try {
                const states = VoiceStateStore.getVoiceStatesForChannel(channelId);
                return !!states && Object.keys(states).length > 0;
            } catch {
                return false;
            }
        }

        function isVocal(channel) {
            const type = channel && channel.type;
            // 2 = guild voice, 13 = guild stage voice
            return type === 2 || type === 13;
        }

        function wanted(channel) {
            const mode = filter();
            if (!channel.guild_id) return false;
            // Extra: a category row can stay hidden if the user asks for it.
            if (ctx.option("skipCategories", false) && channel.type === CATEGORY) return false;
            if (mode === FILTER_ALL) return true;
            if (!isVocal(channel)) return false;
            if (mode === FILTER_VOICE) return true;
            return hasUsers(channel.id);
        }

        function clearMarks() {
            for (const row of marked) {
                try {
                    row.classList.remove("riftcord-hidden");
                    delete row.dataset.riftcordMark;
                } catch {
                    // The row may be gone already.
                }
            }
            marked.clear();
        }

        /** Extra: tag revealed channel rows in the channel list. */
        function markRows() {
            if (!ctx.option("markInList", true)) {
                clearMarks();
                return;
            }
            const text = String(ctx.option("markText", "hidden") || "hidden");
            for (const row of document.querySelectorAll('[data-list-item-id^="channels___"]')) {
                const listId = row.getAttribute("data-list-item-id") || "";
                const rowId = listId.slice("channels___".length);
                if (!shown.has(rowId)) continue;
                if (!row.classList.contains("riftcord-hidden")) {
                    row.classList.add("riftcord-hidden");
                    row.dataset.riftcordMark = text.slice(0, 16);
                    marked.add(row);
                }
            }
        }

        function scheduleMarks() {
            if (markTimer) return;
            markTimer = setTimeout(() => {
                markTimer = null;
                try {
                    markRows();
                } catch (error) {
                    ctx.log("showHiddenChannels: mark failed:", String(error));
                }
            }, 300);
        }

        function startPatching(found) {
            const { PermissionStore, PermissionsBits } = found;
            const view = bitsOf(PermissionsBits.VIEW_CHANNEL);
            let inside = false;

            function bitsOf(value) {
                if (typeof value === "bigint") return value;
                if (typeof value === "number") return BigInt(value);
                try {
                    return BigInt(value);
                } catch {
                    return 0n;
                }
            }

            patched = ctx.patch(PermissionStore, "can", {
                after(args, result) {
                    if (result === true || inside) return;
                    const permission = args[0];
                    const channel = args[1];
                    if (!channel || typeof channel !== "object" || !channel.guild_id) return;
                    if (bitsOf(permission) !== view) return;
                    if (!wanted(channel)) return;

                    // Remember the channel so the CSS marker can find it.
                    shown.add(channel.id);
                    scheduleMarks();
                    return true;
                }
            });

            ctx.log("showHiddenChannels: patched PermissionStore.can");
            void inside;
        }

        ctx.log("showHiddenChannels: waiting for Discord stores");

        ctx.waitFor(
            () => loadStores(),
            found => {
                try {
                    startPatching(found);
                } catch (error) {
                    ctx.log("showHiddenChannels failed:", String(error));
                }
            }
        );

        // Extra: a small console helper that lists what was revealed.
        const root = typeof window === "object" ? window : null;
        if (root) {
            if (!root.RiftCord) root.RiftCord = {};
            root.RiftCord.hiddenChannels = {
                revealed: () => [...shown],
                count: () => shown.size
            };
        }

        return () => {
            if (patched) {
                patched();
                patched = null;
            }
            if (markTimer) clearTimeout(markTimer);
            clearMarks();
            shown.clear();
            ctx.removeCss(CSS_ID);
            if (root && root.RiftCord) delete root.RiftCord.hiddenChannels;
        };
    }
};
