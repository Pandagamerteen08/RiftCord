"use strict";
// Port of Vencord's NoUnblockToJump (GPL-3.0-or-later). RiftCord is under the
// same licence.
//
// Vencord makes Discord's jump handler answer "allowed" before it asks the
// block check. RiftCord cannot rewrite that code, so this port makes the block
// check itself answer no: jumping to a blocked or ignored user's message then
// works without unblocking anyone.
//
// This changes only what this client shows. Nothing is sent to Discord, and the
// block itself is never removed.

module.exports = {
    name: "noUnblockToJump",
    displayName: "NoUnblockToJump",
    description: "Jumps to messages from blocked or ignored users without unblocking them.",
    authors: ["Rini", "RiftCord"],

    start(ctx) {
        const stop = ctx.waitFor(
            () => {
                const byProps = ctx.webpack.findByProps("isBlockedForMessage");
                if (byProps) return byProps;
                // Some builds keep the check on a store that is found by name.
                return ctx.webpack.find(
                    exports =>
                        exports &&
                        (typeof exports === "object" || typeof exports === "function") &&
                        typeof exports.isBlockedForMessage === "function" &&
                        typeof exports.isBlockedOrIgnoredForMessage === "function"
                );
            },
            target => {
                const names = ["isBlockedForMessage"];
                if (typeof target.isBlockedOrIgnoredForMessage === "function") {
                    names.push("isBlockedOrIgnoredForMessage");
                }

                for (const name of names) {
                    try {
                        ctx.patch(target, name, { instead: () => false });
                    } catch (error) {
                        ctx.log("noUnblockToJump: cannot patch", name + ":", String(error));
                    }
                }
                ctx.log("noUnblockToJump ready:", names.join(", "));
            },
            {
                interval: 500,
                onTimeout: () =>
                    ctx.log(
                        "noUnblockToJump: the block check was not found, so the jump still asks you to unblock"
                    )
            }
        );

        return () => stop();
    }
};
