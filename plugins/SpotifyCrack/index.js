"use strict";
/*
 * RiftCord port of Vencord's SpotifyCrack plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord rewrites Discord's Spotify code with regular expressions:
 *   1. it makes the account look premium, so "Listen Along" works,
 *   2. it returns early from the auto-pause function in a voice channel,
 *   3. it drops the "is idle" test from shouldShowActivity.
 *
 * RiftCord does not rewrite module source, so this port patches the functions
 * on the module objects instead. Each part logs one line when the module is
 * not there, and nothing is faked.
 *
 * Discord modules: the Spotify store (isPremium, shouldShowActivity) and the
 * module that mentions SPOTIFY_AUTO_PAUSED.
 *
 * RiftCord extras: `forcePremium` (turn the premium part off on its own) and
 * `showHelper`, which adds `RiftCord.spotifyCrack.status()` in DevTools with
 * which parts were patched.
 */

module.exports = {
    name: "spotifyCrack",
    displayName: "SpotifyCrack",
    description: "Listen Along without a premium check, no auto-pause in voice, and the activity stays while idle.",
    authors: ["Cyn", "Nuckyz", "RiftCord"],

    start(ctx) {
        const noAutoPause = !!ctx.option("noSpotifyAutoPause", true);
        const keepOnIdle = !!ctx.option("keepSpotifyActivityOnIdle", false);
        const forcePremium = !!ctx.option("forcePremium", true);
        const showHelper = !!ctx.option("showHelper", true);

        const status = { premium: 0, autoPause: 0, idle: false };
        const host = typeof window !== "undefined" ? window : globalThis;
        if (showHelper) {
            host.RiftCord = host.RiftCord || {};
            host.RiftCord.spotifyCrack = {
                status: () => ({
                    premiumStores: status.premium,
                    autoPauseFunctions: status.autoPause,
                    idleKept: status.idle,
                    forcePremium,
                    noAutoPause,
                    keepOnIdle
                })
            };
        }

        const cancels = [];
        let restored = [];

        /* --- 1. Listen Along without the premium check --------------------- */

        function patchPremium() {
            if (!forcePremium) return;
            const candidates = ctx.webpack.findAll(
                module =>
                    module &&
                    typeof module === "object" &&
                    "isPremium" in module &&
                    typeof module.getActiveSocketAndDevice !== "function" &&
                    (typeof module.getPlayerState === "function" ||
                        typeof module.getActivity === "function" ||
                        typeof module.getTrack === "function")
            );

            if (candidates.length === 0) {
                ctx.log("spotifyCrack: no Spotify store with isPremium, the premium part is off");
                return;
            }

            for (const store of candidates) {
                try {
                    const descriptor = Object.getOwnPropertyDescriptor(store, "isPremium");
                    Object.defineProperty(store, "isPremium", {
                        configurable: true,
                        enumerable: true,
                        get: () => true
                    });
                    restored.push(() => {
                        try {
                            if (descriptor) Object.defineProperty(store, "isPremium", descriptor);
                            else delete store.isPremium;
                        } catch {
                            // A frozen store cannot be restored. Discord reload fixes it.
                        }
                    });
                } catch (error) {
                    ctx.log("spotifyCrack: cannot set isPremium:", String(error));
                }
            }
            status.premium = candidates.length;
        }

        /* --- 2. No auto-pause inside a voice channel ---------------------- */

        function patchAutoPause() {
            if (!noAutoPause) return;

            const pause = ctx.webpack.findByCode("SPOTIFY_AUTO_PAUSED");
            if (!pause || typeof pause !== "object") {
                ctx.log("spotifyCrack: auto-pause module not found, that part is off");
                return;
            }

            let found = 0;
            for (const key of Object.keys(pause)) {
                const value = pause[key];
                if (typeof value !== "function") continue;
                let source = "";
                try {
                    source = Function.prototype.toString.call(value);
                } catch {
                    continue;
                }
                if (!source.includes("SPOTIFY_AUTO_PAUSED")) continue;

                const cancel = ctx.patch(pause, key, { before: () => undefined });
                cancels.push(cancel);
                found++;
            }

            status.autoPause = found;
            if (found === 0) {
                ctx.log("spotifyCrack: auto-pause lives inside a component, that part is off");
            } else {
                ctx.log("spotifyCrack: auto-pause blocked in", found, "function(s)");
            }
        }

        /* --- 3. Keep the activity while idle ------------------------------ */

        function patchShouldShowActivity() {
            if (!keepOnIdle) return;

            const store = ctx.webpack.findByProps("shouldShowActivity");
            if (!store || typeof store.shouldShowActivity !== "function") {
                ctx.log("spotifyCrack: shouldShowActivity not found, the idle part is off");
                return;
            }

            const cancel = ctx.patch(store, "shouldShowActivity", {
                instead(args, original) {
                    if (original() === true) return true;
                    // The only reason left for a hidden Spotify card here is
                    // the idle check, so show the card while a track is known.
                    try {
                        const activity =
                            typeof store.getActivity === "function" ? store.getActivity() : null;
                        return !!(activity && activity.name);
                    } catch {
                        return false;
                    }
                }
            });
            cancels.push(cancel);
            status.idle = true;
            ctx.log("spotifyCrack: activity kept while idle");
        }

        const cancelWait = ctx.waitFor(
            () => {
                const store = ctx.webpack.findByProps("shouldShowActivity");
                if (store) return store;
                // Some builds keep the store behind another property pair.
                return ctx.webpack.findByProps("getPlayerState", "getTrack");
            },
            () => {
                patchPremium();
                patchAutoPause();
                patchShouldShowActivity();
            },
            {
                interval: 300,
                onTimeout: () => ctx.log("spotifyCrack: Spotify modules not found, plugin stays off")
            }
        );

        return () => {
            cancelWait();
            for (const cancel of cancels.reverse()) {
                try {
                    cancel();
                } catch {
                    // Nothing to undo twice.
                }
            }
            for (const undo of restored.reverse()) {
                try {
                    undo();
                } catch {
                    // Nothing to undo twice.
                }
            }
            restored = [];
            status.premium = 0;
            status.autoPause = 0;
            status.idle = false;
            if (showHelper && host.RiftCord) {
                try {
                    delete host.RiftCord.spotifyCrack;
                } catch {
                    // Nothing to undo twice.
                }
            }
        };
    }
};
