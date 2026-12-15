"use strict";
/*
 * RiftCord port of Vencord's DisableCallIdle.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord rewrites the voice connection source, so the idle timer never starts
 * and the idle handler never runs. RiftCord finds the class that owns
 * `handleIdleUpdate` and makes that one method do nothing, which stops both
 * "moved to the AFK channel" and "call ended because it was idle".
 */

// The voice connection class, found by the method only it has.
function findConnection(ctx) {
    const modules = ctx.webpack.modules();
    for (const id of Object.keys(modules)) {
        const exports = modules[id] && modules[id].exports;
        if (!exports) continue;

        const candidates = [exports, exports.default, exports.Z, exports.ZP, exports.A];
        for (const candidate of candidates) {
            if (!candidate || !candidate.prototype) continue;
            if (typeof candidate.prototype.handleIdleUpdate === "function") return candidate;
        }
    }
    return null;
}

module.exports = {
    name: "disableCallIdle",
    displayName: "DisableCallIdle",
    description: "Stops Discord moving you to the AFK channel or ending a quiet call after three minutes.",
    authors: ["Nuckyz", "RiftCord"],

    start(ctx) {
        let patched = 0;

        const stopWait = ctx.waitFor(
            () => findConnection(ctx),
            Connection => {
                // The one that matters: no AFK move, no idle disconnect.
                ctx.patch(Connection.prototype, "handleIdleUpdate", { instead: () => undefined });
                patched++;

                // Discord has used more than one name for the timer call over
                // time. Patch the ones that exist and skip the rest.
                for (const name of ["updateIdle", "startIdleTimeout", "setIdleTimer"]) {
                    if (typeof Connection.prototype[name] === "function") {
                        ctx.patch(Connection.prototype, name, { instead: () => undefined });
                        patched++;
                    }
                }

                // A timer that is already running must not fire once.
                try {
                    const timer = Connection.prototype.idleTimeout;
                    if (timer && typeof timer.stop === "function") timer.stop();
                } catch {
                    // No timer yet. Nothing to stop.
                }

                ctx.log("disableCallIdle: idle handling off,", patched, "methods");
            },
            {
                interval: 500,
                onTimeout: () => ctx.log("disableCallIdle: voice connection class not found, plugin stays off")
            }
        );

        return () => {
            stopWait();
            ctx.log("disableCallIdle off");
        };
    }
};
