"use strict";
// Port of Vencord's AlwaysAnimate (GPL-3.0-or-later).
//
// Vencord rewrites Discord's bundled code and forces every `canAnimate:` flag
// to true. RiftCord does not rewrite Discord's source, so this port goes for
// the two causes it can reach from outside:
//   1. the system "reduce motion" preference, which Discord reads through
//      window.matchMedia("(prefers-reduced-motion: reduce)")
//   2. Discord's own reduced-motion hook, if the build exports it under a name
//      we can find
// Emoji, avatars, banners and gradient roles all read one of those two.

module.exports = {
    name: "alwaysAnimate",
    displayName: "AlwaysAnimate",
    description: "Animates avatars, emoji and banners even when the system asks for reduced motion.",
    authors: ["Vendicated and Vencord contributors", "RiftCord"],
    start(ctx) {
        // --- 1. Reduced motion off, for the page and for every later call ---

        // A MediaQueryList stand-in. Discord only reads `matches` and subscribes.
        function list(query, matches) {
            const noop = () => {};
            return {
                matches,
                media: String(query),
                onchange: null,
                addEventListener: noop,
                removeEventListener: noop,
                addListener: noop,
                removeListener: noop,
                dispatchEvent: () => false
            };
        }

        ctx.patch(window, "matchMedia", {
            instead(args, original) {
                const query = args[0];
                const real = original(query);
                if (!/prefers-reduced-motion/i.test(String(query))) return real;
                // Discord asks for "reduce" and "no-preference"; both must say
                // "no reduced motion".
                return list(query, false);
            }
        });

        // --- 2. Discord's own hook, when it exists --------------------------

        ctx.waitFor(
            () => {
                const hooks = ctx.webpack.findByProps("useReducedMotion");
                return hooks && typeof hooks.useReducedMotion === "function" ? hooks : null;
            },
            hooks => {
                try {
                    ctx.patch(hooks, "useReducedMotion", {
                        instead() {
                            return false;
                        }
                    });
                    ctx.log("alwaysAnimate: Discord's reduced-motion hook is off");
                } catch (error) {
                    ctx.log("alwaysAnimate: cannot patch the hook,", String(error));
                }
            },
            { interval: 500, timeout: 20_000 }
        );

        // A hook for theme authors, so a theme can target the state.
        const root = document.documentElement;
        root.dataset.riftcordAnimate = "always";

        ctx.log("alwaysAnimate ready: reduced motion is ignored");

        return () => {
            delete root.dataset.riftcordAnimate;
        };
    }
};
