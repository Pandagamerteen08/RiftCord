"use strict";
/*
 * RiftCord plugin: AutoDndWhilePlaying
 * Port of Vencord's autoDndWhilePlaying.discordDesktop (Vencord contributors,
 * GPL-3.0-or-later). RiftCord is GPL-3.0-or-later too, so the licence matches.
 *
 * Vencord listens to RUNNING_GAMES_CHANGE and changes your status with
 * getUserSetting("status", "status"). RiftCord finds the same setting object
 * in Discord's module cache: every user setting in that module carries
 * userSettingsAPIGroup and userSettingsAPIName, so no module id guessing and
 * no source patching is needed.
 */

/** Find Discord's "status" user setting. */
function findStatusSetting(ctx) {
    let modules;
    try {
        modules = ctx.webpack.findAll(
            e =>
                e &&
                typeof e === "object" &&
                Object.values(e).some(
                    value => value && typeof value === "object" && value.userSettingsAPIGroup
                )
        );
    } catch (error) {
        ctx.log("AutoDndWhilePlaying: cannot read modules:", String(error));
        return null;
    }

    for (const module of modules) {
        let values;
        try {
            values = Object.values(module);
        } catch {
            continue;
        }
        for (const value of values) {
            if (
                value &&
                typeof value === "object" &&
                value.userSettingsAPIGroup === "status" &&
                value.userSettingsAPIName === "status" &&
                typeof value.getSetting === "function" &&
                typeof value.updateSetting === "function"
            ) {
                return value;
            }
        }
    }
    return null;
}

module.exports = {
    name: "autoDndWhilePlaying",
    displayName: "AutoDndWhilePlaying",
    description: "Sets your status while you play a game, and puts the old status back after.",
    authors: ["thororen"],

    start(ctx) {
        let setting = null;
        let dispatcher = null;
        let gameHandler = null;
        let savedStatus = null;
        let lastStatus = null;
        let busy = false;

        function readStatus() {
            const value = setting.getSetting();
            lastStatus = value;
            return value;
        }

        async function setStatus(status) {
            lastStatus = status;
            await setting.updateSetting(status);
        }

        async function handle(event) {
            if (busy) return;
            busy = true;
            try {
                const games = (event && event.games) || [];
                const target = ctx.option("statusToSet", "dnd");
                const current = readStatus();

                if (games.length > 0) {
                    // Do not touch an invisible status: the user hid on purpose.
                    if (current !== target && current !== "invisible") {
                        savedStatus = current;
                        await setStatus(target);
                        ctx.log("AutoDndWhilePlaying:", games.length, "game(s) running, status set to", target);
                    }
                } else if (savedStatus) {
                    const restore = savedStatus;
                    savedStatus = null;
                    if (current !== restore) {
                        await setStatus(restore);
                        ctx.log("AutoDndWhilePlaying: games stopped, status back to", restore);
                    }
                }
            } catch (error) {
                ctx.log("AutoDndWhilePlaying failed:", String(error));
            } finally {
                busy = false;
            }
        }

        const stopWait = ctx.waitFor(
            () => {
                setting = findStatusSetting(ctx) || null;
                dispatcher = ctx.webpack.findByProps("subscribe", "unsubscribe", "dispatch");
                return setting && dispatcher;
            },
            () => {
                try {
                    lastStatus = readStatus();
                } catch (error) {
                    ctx.log("AutoDndWhilePlaying: cannot read the current status:", String(error));
                }

                gameHandler = event => {
                    handle(event);
                };

                try {
                    dispatcher.subscribe("RUNNING_GAMES_CHANGE", gameHandler);
                    ctx.log("AutoDndWhilePlaying: waiting for games");
                } catch (error) {
                    ctx.log("AutoDndWhilePlaying: cannot listen for games:", String(error));
                }
            },
            { interval: 500, timeout: 120_000 }
        );

        return () => {
            stopWait();
            if (dispatcher && gameHandler) {
                try {
                    dispatcher.unsubscribe("RUNNING_GAMES_CHANGE", gameHandler);
                } catch (error) {
                    ctx.log("AutoDndWhilePlaying: unsubscribe failed:", String(error));
                }
            }

            // Put the status back, so stopping the plugin does not leave it on.
            if (savedStatus && setting) {
                const restore = savedStatus;
                savedStatus = null;
                Promise.resolve(setting.updateSetting(restore)).catch(error => {
                    ctx.log("AutoDndWhilePlaying: cannot restore status:", String(error));
                });
            }
        };
    }
};
