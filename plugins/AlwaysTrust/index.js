"use strict";
// Port of Vencord's AlwaysTrust (GPL-3.0-or-later). This file is GPL-3.0-or-later.
//
// Vencord rewrites Discord's source: MaskedLinkStore.isTrustedDomain returns
// true, and the download check returns null.
//
// RiftCord cannot rewrite source. It patches the isTrustedDomain function on
// the store object instead, which covers the untrusted domain popup. The file
// check lives inside a helper that is not reachable from outside, so that half
// only writes a log line.

module.exports = {
    name: "alwaysTrust",
    displayName: "AlwaysTrust",
    description: "Removes the untrusted domain popup when opening links.",
    authors: ["zt", "Trwy", "RiftCord port"],

    start(ctx) {
        const domain = ctx.option("domain", true) !== false;
        const file = ctx.option("file", true) !== false;

        if (!domain && !file) {
            ctx.log("alwaysTrust: both options are off, nothing to do");
            return;
        }

        const stop = ctx.waitFor(
            () => {
                if (!domain) return false;
                return ctx.webpack.find(
                    exports =>
                        exports &&
                        typeof exports.isTrustedDomain === "function" &&
                        typeof exports.isTrustedDomain !== "undefined"
                );
            },
            store => {
                try {
                    ctx.patch(store, "isTrustedDomain", { instead: () => true });
                    ctx.log("alwaysTrust: link domain check now always passes");
                } catch (error) {
                    ctx.log("alwaysTrust: cannot patch isTrustedDomain:", String(error));
                }
            },
            {
                interval: 250,
                onTimeout: () => ctx.log("alwaysTrust: MaskedLinkStore not found, plugin stays off")
            }
        );

        if (file) {
            ctx.log("alwaysTrust: the suspicious file popup lives inside a Discord helper that RiftCord cannot reach yet, so it is unchanged");
        }

        return () => stop();
    }
};
