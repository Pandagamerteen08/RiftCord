"use strict";
/*
 * RiftCord plugin: AutoDndWhilePlaying
 * Port of Vencord's autoDndWhilePlaying.discordDesktop (Vencord contributors,
 * GPL-3.0-or-later).
 *
 * Vencord listens to RUNNING_GAMES_CHANGE and changes your status. RiftCord
 * finds the same setting object in Discord's module cache: every user setting
 * in that module carries userSettingsAPIGroup and userSettingsAPIName.
 *
 * Extra over Vencord:
 *   * `ignoreChannels` - while you are looking at one of these channel ids (or
 *     writing in it), the status is left alone.
 *   * `restoreDelayMs` - wait this long after the last game stops before the
 *     old status comes back (a quick game switch does not flicker it).
 *   * `respectManualChange` - if you set a status by hand while a game runs,
 *     that status is kept and wins over the saved one when the game stops.
 *   * RiftCord.autoDndWhilePlaying.state() shows what the plugin is doing.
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

/** The channel the user is writing in right now, if Discord tells us. */
function currentChannelId(ctx) {
    try {
        const selected = ctx.webpack.findByProps("getChannelId", "getVoiceChannelId");
        if (selected && typeof selected.getChannelId === "function") {
            return selected.getChannelId() || null;
        }
    } catch {
        // Fall through to null.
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
        let lastSetByUs = null;
        let gamesRunning = 0;
        let busy = false;
        let restoreTimer = null;
        let watchTimer = null;

        // New options.
        const ignoreChannels = String(ctx.option("ignoreChannels", "") || "")
            .split(/[\s,]+/)
            .filter(Boolean);
        const restoreDelayMs = Math.max(0, Math.min(60_000, Number(ctx.option("restoreDelayMs", 0)) || 0));
        const respectManualChange = ctx.option("respectManualChange", false) === true;

        function readStatus() {
            const value = setting.getSetting();
            lastStatus = value;
            return value;
        }

        async function setStatus(status) {
            lastStatus = status;
            lastSetByUs = status;
            await setting.updateSetting(status);
        }

        function channelIgnored() {
            if (ignoreChannels.length === 0) return false;
            const channel = currentChannelId(ctx);
            return !!channel && ignoreChannels.includes(channel);
        }

        async function handle(event) {
            if (busy) return;
            busy = true;
            try {
                const games = (event && event.games) || [];
                const target = ctx.option("statusToSet", "dnd");
                const current = readStatus();
                gamesRunning = games.length;

                if (games.length > 0) {
                    if (restoreTimer) {
                        clearTimeout(restoreTimer);
                        restoreTimer = null;
                    }
                    if (channelIgnored()) return;
                    // Do not touch an invisible status: the user hid on purpose.
                    if (current !== target && current !== "invisible") {
                        savedStatus = current;
                        await setStatus(target);
                        ctx.log("AutoDndWhilePlaying:", games.length, "game(s) running, status set to", target);
                    }
                } else {
                    scheduleRestore();
                }
            } catch (error) {
                ctx.log("AutoDndWhilePlaying failed:", String(error));
            } finally {
                busy = false;
            }
        }

        function scheduleRestore() {
            if (!savedStatus) return;
            if (restoreTimer) return;
            const run = async () => {
                restoreTimer = null;
                if (gamesRunning > 0 || !savedStatus) return;
                const restore = savedStatus;
                savedStatus = null;
                try {
                    if (readStatus() !== restore) {
                        await setStatus(restore);
                        ctx.log("AutoDndWhilePlaying: games stopped, status back to", restore);
                    }
                } catch (error) {
                    ctx.log("AutoDndWhilePlaying: cannot restore status:", String(error));
                }
            };
            if (restoreDelayMs === 0) run();
            else restoreTimer = setTimeout(run, restoreDelayMs);
        }

        // New behaviour: if the user changes the status by hand while a game
        // runs, remember that status instead of the older saved one.
        function watchManualChange() {
            if (!respectManualChange || !setting || !savedStatus) return;
            const current = readStatus();
            if (current !== lastSetByUs && current !== savedStatus) {
                savedStatus = current;
                ctx.log("AutoDndWhilePlaying: manual status kept:", current);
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
                    if (respectManualChange) watchTimer = setInterval(watchManualChange, 2000);
                    ctx.log("AutoDndWhilePlaying: waiting for games");
                } catch (error) {
                    ctx.log("AutoDndWhilePlaying: cannot listen for games:", String(error));
                }

                try {
                    globalThis.RiftCord = globalThis.RiftCord || {};
                    globalThis.RiftCord.autoDndWhilePlaying = {
                        state: () => ({ savedStatus, lastStatus, gamesRunning, manualKept: respectManualChange })
                    };
                } catch {
                    // Console helper only.
                }
            },
            { interval: 500, timeout: 120_000 }
        );

        return () => {
            stopWait();
            if (watchTimer) clearInterval(watchTimer);
            if (restoreTimer) clearTimeout(restoreTimer);
            if (dispatcher && gameHandler) {
                try {
                    dispatcher.unsubscribe("RUNNING_GAMES_CHANGE", gameHandler);
                } catch (error) {
                    ctx.log("AutoDndWhilePlaying: unsubscribe failed:", String(error));
                }
            }
            try {
                if (globalThis.RiftCord) delete globalThis.RiftCord.autoDndWhilePlaying;
            } catch {
                // Nothing to undo.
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
