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
//
// RiftCord extras: `trustedHostsList` (empty = trust every host, as today)
// limits the pass to the hosts you name, and `warnOnExecutableLinks` (off)
// adds a new behaviour: a confirm box before a link to a file that can run a
// program (.exe, .msi, .bat, .cmd, .ps1, .scr, .com, .vbs) opens.

module.exports = {
    name: "alwaysTrust",
    displayName: "AlwaysTrust",
    description: "Removes the untrusted domain popup when opening links.",
    authors: ["zt", "Trwy", "RiftCord port"],

    start(ctx) {
        const domain = ctx.option("domain", true) !== false;
        const file = ctx.option("file", true) !== false;

        const trusted = () =>
            String(ctx.option("trustedHostsList", "") || "")
                .split(/[\s,]+/)
                .filter(Boolean);
        const warnExecutables = () => !!ctx.option("warnOnExecutableLinks", false);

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
                    ctx.patch(store, "isTrustedDomain", {
                        instead(args) {
                            const list = trusted();
                            if (list.length === 0) return true;
                            const host = String(args[0] || "").toLowerCase();
                            return list.some(entry => {
                                const wanted = entry
                                    .toLowerCase()
                                    .replace(/^https?:\/\//, "")
                                    .replace(/\/.*$/, "");
                                return host === wanted || host.endsWith("." + wanted);
                            });
                        }
                    });
                    ctx.log("alwaysTrust: link domain check now passes");
                } catch (error) {
                    ctx.log("alwaysTrust: cannot patch isTrustedDomain:", String(error));
                }
            },
            {
                interval: 250,
                onTimeout: () => ctx.log("alwaysTrust: MaskedLinkStore not found, plugin stays off")
            }
        );

        // New in RiftCord: a confirm box before a link that can run a program.
        const EXECUTABLE = /\.(exe|msi|bat|cmd|ps1|scr|com|vbs)(\?|#|$)/i;

        function onLinkClick(event) {
            if (!warnExecutables()) return;
            const target = event.target;
            if (!target || !target.closest) return;
            const link = target.closest("a[href]");
            if (!link) return;
            const href = link.getAttribute("href") || "";
            if (!/^https?:\/\//i.test(href)) return;
            if (!EXECUTABLE.test(href)) return;
            event.preventDefault();
            event.stopPropagation();
            const ok =
                typeof window.confirm === "function"
                    ? window.confirm(
                          "This link points to a file that can run a program:\n\n" + href + "\n\nOpen it?"
                      )
                    : false;
            if (ok) window.open(href, "_blank", "noopener");
            else ctx.log("alwaysTrust: blocked a link to an executable file:", href);
        }

        document.addEventListener("click", onLinkClick, true);

        if (file) {
            ctx.log("alwaysTrust: the suspicious file popup lives inside a Discord helper that RiftCord cannot reach yet, so it is unchanged");
        }

        return () => {
            stop();
            document.removeEventListener("click", onLinkClick, true);
        };
    }
};
