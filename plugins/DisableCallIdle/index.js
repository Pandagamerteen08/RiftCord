"use strict";
/*
 * RiftCord port of Vencord's DisableCallIdle.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord rewrites the voice connection source, so the idle timer never starts
 * and the idle handler never runs. RiftCord finds the class that owns
 * `handleIdleUpdate` and makes that one method do nothing, which stops both
 * "moved to the AFK channel" and "call ended because it was idle".
 *
 * Extra over Vencord: each blocked method has its own switch (`blockIdleUpdate`,
 * `blockUpdateIdle`, `blockStartIdleTimeout`, `blockSetIdleTimer`), `logBlocked`
 * writes one line when an idle update is suppressed, and `countBlocked` keeps
 * the number. New behaviour: `RiftCord.disableCallIdle.blocked()` shows how many
 * idle updates were stopped, and `.reset()` clears the count. All switches
 * default to on, so the old behaviour is kept.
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
        // New options. Every one defaults to on, which is what RiftCord did before.
        const blockIdleUpdate = !!ctx.option("blockIdleUpdate", true);
        const blockUpdateIdle = !!ctx.option("blockUpdateIdle", true);
        const blockStartTimer = !!ctx.option("blockStartIdleTimeout", true);
        const blockSetTimer = !!ctx.option("blockSetIdleTimer", true);
        const logBlocked = !!ctx.option("logBlocked", false);

        let patched = 0;
        let blocked = 0;

        const count = () => {
            blocked++;
            if (logBlocked && blocked <= 5) ctx.log("disableCallIdle: idle update blocked, total", blocked);
        };

        // New behaviour: a console helper for the count.
        if (typeof window !== "undefined") {
            window.RiftCord = window.RiftCord || {};
            window.RiftCord.disableCallIdle = {
                blocked: () => blocked,
                reset: () => {
                    blocked = 0;
                },
                patched: () => patched
            };
        }

        const stopWait = ctx.waitFor(
            () => findConnection(ctx),
            Connection => {
                const proto = Connection.prototype;

                // The one that matters: no AFK move, no idle disconnect.
                if (blockIdleUpdate) {
                    ctx.patch(proto, "handleIdleUpdate", {
                        instead: () => {
                            count();
                            return undefined;
                        }
                    });
                    patched++;
                }

                // Discord has used more than one name for the timer call over
                // time. Patch the ones that exist and skip the rest.
                const optional = [
                    ["updateIdle", blockUpdateIdle],
                    ["startIdleTimeout", blockStartTimer],
                    ["setIdleTimer", blockSetTimer]
                ];
                for (const [name, wanted] of optional) {
                    if (wanted && typeof proto[name] === "function") {
                        ctx.patch(proto, name, {
                            instead: () => {
                                count();
                                return undefined;
                            }
                        });
                        patched++;
                    }
                }

                // A timer that is already running must not fire once.
                try {
                    const timer = proto.idleTimeout;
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
            if (typeof window !== "undefined" && window.RiftCord) {
                delete window.RiftCord.disableCallIdle;
            }
            ctx.log("disableCallIdle off, blocked", blocked);
        };
    }
};
