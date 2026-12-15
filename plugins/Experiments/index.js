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
 */

const FLAGS = [];

module.exports = {
    name: "experiments",
    displayName: "Experiments",
    description: "Shows Discord's Experiments tab and the developer-only parts of Discord.",
    authors: ["Megu", "Vendicated", "Nickyux", "BanTheNons", "Nuckyz", "RiftCord"],

    start(ctx) {
        function claim(object, key) {
            try {
                const descriptor = Object.getOwnPropertyDescriptor(object, key);
                if (!descriptor || !descriptor.configurable) return false;
                Object.defineProperty(object, key, {
                    configurable: true,
                    enumerable: true,
                    get: () => (typeof descriptor.value === "function" ? descriptor.value : true)
                });
                FLAGS.push({ object, key, descriptor });
                return true;
            } catch (error) {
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
            { interval: 500, timeout: 30_000 }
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
                ctx.log("experiments: staff check answers true");
            },
            { interval: 500, timeout: 30_000 }
        );

        // What Vencord gets from a source rewrite and RiftCord does not:
        // experiment link embeds, dev://playground links and the installation
        // id warning card. They stay as they are.
        ctx.log("experiments: link embeds and dev:// links still need a source rewrite, so they stay as they are");

        return () => {
            stopFlag();
            stopStaff();
            release();
        };
    }
};
