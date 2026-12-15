"use strict";
/*
 * RiftCord port of Vencord's CustomRPC plugin (GPL-3.0-or-later).
 *
 * Builds one activity from your settings and sends it to Discord with the
 * local event LOCAL_ACTIVITY_UPDATE - the same event Vencord dispatches.
 * Nothing leaves your computer except what Discord itself sends when you show
 * an activity; no external service is called.
 *
 * Vencord also rewrites Discord's profile code so your own buttons show. That
 * needs a source patch, which RiftCord does not do, so your buttons show to
 * other people and not to you, as before.
 *
 * RiftCord extras: options refreshSeconds, clearOnStop and logActivity, and
 * RiftCord.customRPC.preview() / .refresh() in the DevTools console.
 */

// Activity flag 1 << 0 opens the activity up to be shown.
const ACTIVITY_FLAGS = 1;

// Field names from Vencord's first version, kept so an old settings file works.
const LEGACY_KEYS = [
    "appID", "appName", "details", "detailsURL", "state", "stateURL",
    "type", "streamLink", "timestampMode", "startTime", "endTime",
    "imageBig", "imageBigURL", "imageBigTooltip", "imageSmall",
    "imageSmallURL", "imageSmallTooltip", "buttonOneText", "buttonOneURL",
    "buttonTwoText", "buttonTwoURL", "partySize", "partyMaxSize"
];

/** Vencord stores the timestamp mode as a number, but a hand edit may use words. */
function timestampMode(value) {
    if (typeof value === "number") return value;
    const text = String(value || "").toLowerCase();
    if (text === "now") return 1;
    if (text === "time") return 2;
    if (text === "custom") return 3;
    return 0;
}

function activityType(value) {
    const number = Number(value);
    return Number.isFinite(number) ? number : 0;
}

/** The profile the user picked, or the old flat settings, or nothing. */
function currentProfile(ctx) {
    const list = ctx.option("profiles", []);
    if (Array.isArray(list) && list.length > 0) {
        const wanted = ctx.option("selectedProfileId", "");
        return list.find(profile => profile && profile.id === wanted) || list[0];
    }

    const legacy = {};
    for (const key of LEGACY_KEYS) {
        const value = ctx.option(key, undefined);
        if (value !== undefined) legacy[key] = value;
    }
    return Object.keys(legacy).length > 0 ? legacy : null;
}

/** Ask Discord for the image key of an application asset. */
async function assetKey(ctx, appId, key) {
    const utils =
        ctx.webpack.findByProps("fetchAssetIds") ||
        ctx.webpack.findByProps("getAssetIds");
    if (!utils) return null;
    try {
        const ids = await utils.fetchAssetIds(appId, [key]);
        return ids && ids[0] ? ids[0] : null;
    } catch (error) {
        ctx.log("customRPC: image key failed:", String(error));
        return null;
    }
}

async function buildActivity(ctx, profile) {
    if (!profile || !profile.appName) return null;

    const appId = profile.appID || "0";
    const type = activityType(profile.type);
    const activity = {
        application_id: appId,
        name: profile.appName,
        details: profile.details,
        state: profile.state,
        type,
        flags: ACTIVITY_FLAGS
    };

    if (type === 1 && profile.streamLink) activity.url = profile.streamLink;

    const mode = timestampMode(profile.timestampMode);
    if (mode === 1) {
        activity.timestamps = { start: Date.now() };
    } else if (mode === 2) {
        const now = new Date();
        const sinceMidnight = (now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds()) * 1000;
        activity.timestamps = { start: Date.now() - sinceMidnight };
    } else if (mode === 3) {
        if (profile.startTime || profile.endTime) {
            activity.timestamps = {};
            if (profile.startTime) activity.timestamps.start = Number(profile.startTime);
            if (profile.endTime) activity.timestamps.end = Number(profile.endTime);
        }
    }

    if (profile.detailsURL) activity.details_url = profile.detailsURL;
    if (profile.stateURL) activity.state_url = profile.stateURL;

    if (profile.buttonOneText) {
        activity.buttons = [profile.buttonOneText, profile.buttonTwoText].filter(Boolean);
        activity.metadata = {
            button_urls: [profile.buttonOneURL, profile.buttonTwoURL].filter(Boolean)
        };
    }

    if (profile.imageBig) {
        activity.assets = {
            large_image: await assetKey(ctx, appId, profile.imageBig),
            large_text: profile.imageBigTooltip || undefined,
            large_url: profile.imageBigURL || undefined
        };
    }
    if (profile.imageSmall) {
        activity.assets = {
            ...(activity.assets || {}),
            small_image: await assetKey(ctx, appId, profile.imageSmall),
            small_text: profile.imageSmallTooltip || undefined,
            small_url: profile.imageSmallURL || undefined
        };
    }

    if (profile.partySize && profile.partyMaxSize) {
        activity.party = { size: [Number(profile.partySize), Number(profile.partyMaxSize)] };
    }

    for (const key of Object.keys(activity)) {
        if (key === "type") continue;
        const value = activity[key];
        if (!value || (value.length === 0)) delete activity[key];
    }
    return activity;
}

module.exports = {
    name: "customRPC",
    displayName: "CustomRPC",
    description: "Shows a custom Rich Presence activity from your settings, with images, buttons and timers.",
    authors: ["captain", "AutumnVN", "nin0dev", "c0nnorgg"],

    start(ctx) {
        let revision = 0;
        let lastSignature = null;
        let timer = null;
        let stopWait = null;

        const refreshSeconds = Math.max(5, Math.min(3600, Number(ctx.option("refreshSeconds", 20)) || 20));
        const clearOnStop = ctx.option("clearOnStop", true) !== false;
        const logActivity = ctx.option("logActivity", true) !== false;

        function publish(activity) {
            const dispatcher = ctx.webpack.findByProps("dispatch", "subscribe", "register");
            if (!dispatcher) {
                ctx.log("customRPC: Discord's dispatcher is missing, plugin off");
                return;
            }
            try {
                dispatcher.dispatch({
                    type: "LOCAL_ACTIVITY_UPDATE",
                    socketId: "CustomRPC",
                    activity: activity || null
                });
            } catch (error) {
                ctx.log("customRPC: dispatch failed:", String(error));
            }
        }

        async function refresh(force) {
            const current = ++revision;
            const enabled = !!ctx.option("enablePresence", true);
            const profile = currentProfile(ctx);

            if (!enabled || !profile) {
                if (force || lastSignature !== null) {
                    lastSignature = null;
                    publish(null);
                }
                return;
            }

            const signature = JSON.stringify([profile, enabled]);
            if (!force && signature === lastSignature) return;
            lastSignature = signature;

            let activity = null;
            try {
                activity = await buildActivity(ctx, profile);
            } catch (error) {
                ctx.log("customRPC: cannot build the activity:", String(error));
            }

            // A newer refresh won while the image keys were fetched.
            if (current !== revision) return;
            publish(activity);
            if (logActivity) ctx.log("customRPC: activity set to", activity && activity.name);
        }

        // RiftCord extra: RiftCord.customRPC.preview() builds the activity that
        // would be sent, and .refresh() sends it again now. Both are removed
        // when the plugin stops.
        const api = {
            preview: async () => {
                const profile = currentProfile(ctx);
                return profile ? buildActivity(ctx, profile) : null;
            },
            refresh: () => refresh(true)
        };
        const host = typeof globalThis !== "undefined" ? globalThis : window;
        const holder = host.RiftCord && typeof host.RiftCord === "object" ? host.RiftCord : (host.RiftCord = {});
        const hadApi = Object.prototype.hasOwnProperty.call(holder, "customRPC");
        const oldApi = holder.customRPC;
        holder.customRPC = api;

        const stopTimeout = ctx.waitFor(
            () => ctx.webpack.findByProps("dispatch", "subscribe", "register"),
            () => {
                refresh(true);
                // Discord starts a session later than the plugin. Publish again
                // when that happens, and when the settings text changes.
                timer = setInterval(() => refresh(false), refreshSeconds * 1000);
            },
            { interval: 500, timeout: 90_000 }
        );
        stopWait = stopTimeout;

        return () => {
            if (stopWait) stopWait();
            if (timer) clearInterval(timer);
            revision++;
            if (clearOnStop) publish(null);
            if (hadApi) holder.customRPC = oldApi;
            else delete holder.customRPC;
            ctx.log("customRPC: activity cleared");
        };
    }
};
