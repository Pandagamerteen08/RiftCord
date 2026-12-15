"use strict";
/*
 * RiftCord port of Vencord's VcNarrator plugin (src/plugins/vcNarrator),
 * GPL-3.0-or-later.
 *
 * Speaks a short sentence when someone joins, leaves or moves voice channel,
 * and when you mute or deafen yourself. It uses the operating system's own
 * narrator through window.speechSynthesis.
 *
 * The spoken sentences come from <dataDir>/vcNarrator/strings.json. That file
 * is written with the defaults on first start, so it can be edited in place.
 *
 * RiftCord extras: `pitch` (0.5-2), `quietWhenDeafened` (do not speak while
 * you are deafened), `repeatDelayMs` (skip the same sentence repeated within
 * that time), and a test helper `RiftCord.vcNarrator.test()` that speaks the
 * join sentence once so you can hear the chosen voice.
 */

const fs = require("fs");
const path = require("path");

const DEFAULTS = {
    voice: "",
    volume: 1,
    rate: 1,
    sayOwnName: false,
    latinOnly: false,
    joinMessage: "{{USER}} joined",
    leaveMessage: "{{USER}} left",
    moveMessage: "{{USER}} moved to {{CHANNEL}}",
    muteMessage: "{{USER}} muted",
    unmuteMessage: "{{USER}} unmuted",
    deafenMessage: "{{USER}} deafened",
    undeafenMessage: "{{USER}} undeafened"
};

function readStrings(ctx) {
    const file = path.join(ctx.dataDir, "vcNarrator", "strings.json");
    try {
        if (!fs.existsSync(file)) {
            fs.mkdirSync(path.dirname(file), { recursive: true });
            fs.writeFileSync(file, JSON.stringify(DEFAULTS, null, 2) + "\n");
            return { ...DEFAULTS };
        }
        const saved = JSON.parse(fs.readFileSync(file, "utf8"));
        return { ...DEFAULTS, ...saved };
    } catch (error) {
        ctx.log("vcNarrator: cannot read strings.json:", String(error));
        return { ...DEFAULTS };
    }
}

module.exports = {
    name: "vcNarrator",
    displayName: "VoiceChannelNarrator",
    description: "Speaks when someone joins, leaves or moves voice channel. Sentences can be edited.",
    authors: ["Vendicated", "RiftCord"],

    start(ctx) {
        if (typeof window.speechSynthesis === "undefined") {
            ctx.log("vcNarrator: this system has no speech synthesis, plugin does nothing");
            return;
        }

        const strings = readStrings(ctx);
        let myLastChannelId;
        let unsubscribes = [];
        let lastText = "";
        let lastAt = 0;

        const speak = text => {
            if (!text || window.__OVERLAY__) return;

            // RiftCord extra: do not repeat the same sentence too fast.
            const repeatDelay = Math.max(0, Number(ctx.option("repeatDelayMs", 1500)) || 0);
            const now = Date.now();
            if (text === lastText && now - lastAt < repeatDelay) return;
            lastText = text;
            lastAt = now;

            const utterance = new SpeechSynthesisUtterance(text);
            const wanted = ctx.option("voice", strings.voice);
            const voices = window.speechSynthesis.getVoices();
            const voice = (wanted && voices.find(v => v.voiceURI === wanted)) || voices.find(v => v.default);
            if (voice) utterance.voice = voice;
            utterance.volume = Number(ctx.option("volume", strings.volume)) || 1;
            utterance.rate = Number(ctx.option("rate", strings.rate)) || 1;
            // RiftCord extra: pitch, kept between 0.5 and 2 like the other voices.
            const pitch = Number(ctx.option("pitch", 1));
            utterance.pitch = Number.isFinite(pitch) ? Math.min(2, Math.max(0.5, pitch)) : 1;
            try {
                window.speechSynthesis.speak(utterance);
            } catch (error) {
                ctx.log("vcNarrator: speak failed:", String(error));
            }
        };

        /** RiftCord extra: stay quiet while you are deafened. */
        const quietNow = () => {
            const me = ctx.webpack.findByProps("getCurrentUser", "getUser");
            const voiceStates = ctx.webpack.findByProps("getVoiceStateForChannel");
            const selected = ctx.webpack.findByProps("getVoiceChannelId", "getChannelId");
            if (!ctx.option("quietWhenDeafened", false)) return false;
            if (!me || !voiceStates || !selected) return false;
            try {
                const user = me.getCurrentUser();
                const channelId = selected.getVoiceChannelId();
                if (!user || !channelId) return false;
                const state = voiceStates.getVoiceStateForChannel(channelId);
                return !!(state && (state.deaf || state.selfDeaf));
            } catch {
                return false;
            }
        };

        // RiftCord extra: a test sentence from DevTools.
        const helper = {
            test: () => speak(formatText(
                messageFor("join"),
                "Someone",
                "a voice channel",
                "Someone",
                "Someone"
            ))
        };
        if (window.RiftCord && typeof window.RiftCord === "object") window.RiftCord.vcNarrator = helper;

        const clean = value => {
            const text = typeof value === "string" ? value : "";
            const latinOnly = ctx.option("latinOnly", strings.latinOnly) === true;
            const strip = latinOnly
                ? /[^\p{Script=Latin}\p{Number}\p{Punctuation}\s]/gu
                : /[^\p{Letter}\p{Number}\p{Punctuation}\s]/gu;
            return text.normalize("NFKC").replace(strip, "").replace(/_{2,}/g, "_").trim();
        };

        const formatText = (template, user, channel, displayName, nickname) =>
            String(template || "")
                .replaceAll("{{USER}}", clean(user) || (user ? "Someone" : ""))
                .replaceAll("{{CHANNEL}}", clean(channel) || "channel")
                .replaceAll("{{DISPLAY_NAME}}", clean(displayName) || (displayName ? "Someone" : ""))
                .replaceAll("{{NICKNAME}}", clean(nickname) || (nickname ? "Someone" : ""));

        const typeAndChannel = (state, isMe) => {
            let { channelId, oldChannelId } = state;
            if (isMe && channelId !== myLastChannelId) {
                oldChannelId = myLastChannelId;
                myLastChannelId = channelId;
            }
            if (channelId !== oldChannelId) {
                if (channelId) return [oldChannelId ? "move" : "join", channelId];
                if (oldChannelId) return ["leave", oldChannelId];
            }
            return ["", ""];
        };

        const messageFor = type => ctx.option(type + "Message", strings[type + "Message"]);

        ctx.waitFor(
            () => {
                const flux = ctx.webpack.findByProps("dispatch", "subscribe", "register");
                const users = ctx.webpack.findByProps("getCurrentUser", "getUser");
                const channels = ctx.webpack.findByProps("getChannel", "getDMFromUserId");
                return flux && users && channels ? { flux, users, channels } : null;
            },
            ({ flux, users, channels }) => {
                const selectedChannel = ctx.webpack.findByProps("getVoiceChannelId", "getChannelId");
                const selectedGuild = ctx.webpack.findByProps("getGuildId");
                const members = ctx.webpack.findByProps("getNick");
                const auth = ctx.webpack.findByProps("getSessionId");
                const voiceStates = ctx.webpack.findByProps("getVoiceStateForChannel");

                const nameOf = user =>
                    (user && (user.globalName || user.global_name || user.username)) || "";

                const channelName = id => {
                    try {
                        const channel = channels.getChannel(id);
                        return (channel && channel.name) || "";
                    } catch {
                        return "";
                    }
                };

                const onVoiceState = event => {
                    const states = (event && event.voiceStates) || [];
                    if (!states.length) return;

                    const myGuildId = selectedGuild ? selectedGuild.getGuildId() : undefined;
                    const myChannelId = selectedChannel ? selectedChannel.getVoiceChannelId() : undefined;
                    const me = users.getCurrentUser();
                    if (!me) return;

                    if (myChannelId && channels.getChannel(myChannelId)?.type === 13) return;

                    for (const state of states) {
                        const isMe = state.userId === me.id;
                        if (isMe && auth && state.sessionId && state.sessionId !== auth.getSessionId()) continue;
                        if (!isMe) {
                            if (!myChannelId) continue;
                            if (state.channelId !== myChannelId && state.oldChannelId !== myChannelId) continue;
                        }

                        const [type, id] = typeAndChannel(state, isMe);
                        if (!type) continue;

                        const template = messageFor(type);
                        if (!template) continue;

                        const user =
                            isMe && ctx.option("sayOwnName", strings.sayOwnName) !== true
                                ? ""
                                : users.getUser(state.userId);
                        const userTag = user ? user.username : "";
                        const displayName = user ? nameOf(user) : "";
                        const nickname =
                            user && members && myGuildId
                                ? members.getNick(myGuildId, state.userId) || displayName
                                : displayName;

                        if (quietNow()) continue;
                        speak(formatText(template, userTag, channelName(id), displayName, nickname));
                    }
                };

                const onSelfMute = () => {
                    const channelId = selectedChannel ? selectedChannel.getVoiceChannelId() : undefined;
                    if (!channelId || !voiceStates) return;
                    const state = voiceStates.getVoiceStateForChannel(channelId);
                    if (!state) return;
                    const type = state.mute || state.selfMute ? "unmute" : "mute";
                    speak(formatText(messageFor(type), "", channelName(channelId), "", ""));
                };

                const onSelfDeaf = () => {
                    const channelId = selectedChannel ? selectedChannel.getVoiceChannelId() : undefined;
                    if (!channelId || !voiceStates) return;
                    const state = voiceStates.getVoiceStateForChannel(channelId);
                    if (!state) return;
                    const type = state.deaf || state.selfDeaf ? "undeafen" : "deafen";
                    speak(formatText(messageFor(type), "", channelName(channelId), "", ""));
                };

                try {
                    flux.subscribe("VOICE_STATE_UPDATES", onVoiceState);
                    flux.subscribe("AUDIO_TOGGLE_SELF_MUTE", onSelfMute);
                    flux.subscribe("AUDIO_TOGGLE_SELF_DEAF", onSelfDeaf);
                } catch (error) {
                    ctx.log("vcNarrator: cannot subscribe:", String(error));
                    return;
                }

                unsubscribes = [
                    () => flux.unsubscribe("VOICE_STATE_UPDATES", onVoiceState),
                    () => flux.unsubscribe("AUDIO_TOGGLE_SELF_MUTE", onSelfMute),
                    () => flux.unsubscribe("AUDIO_TOGGLE_SELF_DEAF", onSelfDeaf)
                ];

                if (window.speechSynthesis.getVoices().length === 0) {
                    ctx.log("vcNarrator: no narrator voices installed on this system yet");
                }
            },
            {
                onTimeout: () => ctx.log("vcNarrator: Discord voice stores not found, plugin stays off")
            }
        );

        return () => {
            if (window.RiftCord && window.RiftCord.vcNarrator === helper) delete window.RiftCord.vcNarrator;
            for (const undo of unsubscribes.splice(0)) {
                try {
                    undo();
                } catch {
                    /* already gone */
                }
            }
            try {
                window.speechSynthesis.cancel();
            } catch {
                /* nothing to say */
            }
        };
    }
};
