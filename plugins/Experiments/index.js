"use strict";
/*
 * RiftCord port of Vencord's Experiments plugin.
 * Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord rewrites Discord's JavaScript so the "isDeveloper" flag is true and
 * the experiment helpers accept a staff account. RiftCord cannot rewrite the
 * source, so it flips the same flags on the objects Discord exposes:
 *
 *   * the object with an "isDeveloper" boolean gets a getter that says true,
 *     which puts the Experiments tab in Discord's developer settings.
 *   * the object with an "isStaff()" function answers true, which lets the
 *     experiment UI show what it would show a Discord employee.
 *
 * It is all local. Discord's servers still decide what an experiment does,
 * and a flag here cannot grant a server-side feature.
 *
 * Extra, not in Vencord:
 *   * `watchMs` - how long to keep looking for the two flags (was fixed at 30 s)
 *   * `logClaimedFlags` - log each flag as it is claimed
 *   * `showStatusHelper` - adds RiftCord.experiments.status() in DevTools, which
 *     lists which flags are claimed and which refused to change
 */

const FLAGS = [];
const FAILED = [];

module.exports = {
    name: "experiments",
    displayName: "Experiments",
    description: "Shows Discord's Experiments tab and the developer-only parts of Discord.",
    authors: ["Megu", "Vendicated", "Nickyux", "BanTheNons", "Nuckyz", "RiftCord"],

    start(ctx) {
        const watchMs = () => {
            const value = Number(ctx.option("watchMs", 30_000));
            if (!Number.isFinite(value)) return 30_000;
            return Math.min(300_000, Math.max(1_000, value));
        };
        const logClaimed = () => !!ctx.option("logClaimedFlags", false);
        const showHelper = () => !!ctx.option("showStatusHelper", true);

        FLAGS.length = 0;
        FAILED.length = 0;

        function claim(object, key) {
            try {
                const descriptor = Object.getOwnPropertyDescriptor(object, key);
                if (!descriptor || !descriptor.configurable) {
                    FAILED.push(key);
                    return false;
                }
                Object.defineProperty(object, key, {
                    configurable: true,
                    enumerable: true,
                    get: () => (typeof descriptor.value === "function" ? descriptor.value : true)
                });
                FLAGS.push({ object, key, descriptor });
                if (logClaimed()) ctx.log("experiments: claimed", key);
                return true;
            } catch (error) {
                FAILED.push(key);
                ctx.log("experiments: cannot claim", key, String(error));
                return false;
            }
        }

        function release() {
            while (FLAGS.length) {
                const { object, key, descriptor } = FLAGS.pop();
                try {
                    Object.defineProperty(object, key, descriptor);
                } catch (error) {
                    ctx.log("experiments: cannot put back", key, String(error));
                }
            }
        }

        // The developer flag. Discord builds it as a getter on a class
        // instance, so one lookup finds it.
        const stopFlag = ctx.waitFor(
            () => ctx.webpack.find(exports => exports && typeof exports.isDeveloper === "boolean"),
            target => {
                if (claim(target, "isDeveloper")) {
                    ctx.log("experiments: developer flag is on, the Experiments tab is open");
                } else {
                    ctx.log("experiments: the developer flag is read-only in this build");
                }
            },
            { interval: 500, timeout: watchMs() }
        );

        // The staff check behind experiment details. A function, not a bool.
        const stopStaff = ctx.waitFor(
            () => ctx.webpack.find(exports => exports && typeof exports.isStaff === "function"),
            target => {
                const original = target.isStaff;
                target.isStaff = function isStaff() {
                    try {
                        return original.apply(this, arguments) || true;
                    } catch {
                        return true;
                    }
                };
                FLAGS.push({
                    object: target,
                    key: "isStaff",
                    descriptor: { configurable: true, writable: true, value: original }
                });
                if (logClaimed()) ctx.log("experiments: claimed isStaff");
                ctx.log("experiments: staff check answers true");
            },
            { interval: 500, timeout: watchMs() }
        );

        // What Vencord gets from a source rewrite and RiftCord does not:
        // experiment link embeds, dev://playground links and the installation
        // id warning card. They stay as they are.
        ctx.log("experiments: link embeds and dev:// links still need a source rewrite, so they stay as they are");

        // Extra: a small DevTools helper that tells you what this plugin changed.
        const helper = {
            status() {
                const claimed = FLAGS.map(flag => flag.key);
                const failed = FAILED.slice();
                console.log("[RiftCord] experiments - claimed:", claimed.join(", ") || "none", "| refused:", failed.join(", ") || "none");
                return { claimed, failed };
            }
        };
        if (showHelper()) {
            window.RiftCord = window.RiftCord || {};
            window.RiftCord.experiments = helper;
        }

        return () => {
            stopFlag();
            stopStaff();
            release();
            if (window.RiftCord && window.RiftCord.experiments === helper) {
                delete window.RiftCord.experiments;
            }
        };
    }
};
