"use strict";
/*
 * RiftCord port of Vencord's NoPendingCount (GPL-3.0-or-later).
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord patches three small functions inside Discord's stores, so the red
 * numbers for friend requests, message requests and Nitro offers read 0.
 *
 * RiftCord patches the same store functions on the module object, which is
 * enough for the first two. The Nitro offer number is computed inside one
 * component, not in a store, so a patch there would need the code rewrite; the
 * offer helper function is patched where the build exposes it, and otherwise
 * the plugin says so in one log line.
 *
 * The message requests badge is hidden with CSS instead of forcing the count
 * to 0, so Discord keeps the tab visible when you have no requests. That is
 * one small improvement over Vencord, which has to add a second patch for it.
 */

function logOnce(ctx, key, text) {
    if (!logOnce.seen) logOnce.seen = new Set();
    if (logOnce.seen.has(key)) return;
    logOnce.seen.add(key);
    ctx.log(text);
}

module.exports = {
    name: "noPendingCount",
    displayName: "NoPendingCount",
    description: "Hides the red numbers for friend requests, message requests and Nitro offers.",
    authors: ["amia", "RiftCord"],

    start(ctx) {
        const hideFriends = () => !!ctx.option("hideFriendRequestsCount", true);
        const hideMessages = () => !!ctx.option("hideMessageRequestsCount", true);
        const hideOffers = () => !!ctx.option("hidePremiumOffersCount", true);

        // Friend requests: the store function the top-left badge reads.
        if (hideFriends()) {
            ctx.waitFor(
                () => ctx.webpack.findByProps("getPendingCount"),
                store => {
                    try {
                        ctx.patch(store, "getPendingCount", { instead: () => 0 });
                        ctx.log("pending friend request count hidden");
                    } catch (error) {
                        ctx.log("noPendingCount: cannot patch getPendingCount:", String(error));
                    }
                },
                { interval: 500, timeout: 30_000 }
            );
        }

        // Nitro offers: the helper that counts unacknowledged offers. Discord
        // moves this often, so a missing module is not an error.
        if (hideOffers()) {
            ctx.waitFor(
                () => ctx.webpack.findByProps("getUnacknowledgedOffers"),
                helper => {
                    try {
                        ctx.patch(helper, "getUnacknowledgedOffers", {
                            after(args, result) {
                                return Array.isArray(result) ? [] : 0;
                            }
                        });
                        ctx.log("Nitro offer count hidden");
                    } catch (error) {
                        ctx.log("noPendingCount: cannot patch getUnacknowledgedOffers:", String(error));
                    }
                },
                {
                    interval: 500,
                    timeout: 30_000,
                    onTimeout: () =>
                        logOnce(ctx, "offers", "noPendingCount: the Nitro offer count is drawn inside a component, so it stays visible in this build")
                }
            );
        }

        // Message requests: hide the badge, keep the tab and its badge logic.
        if (hideMessages()) {
            ctx.css(
                "noPendingCount",
                [
                    '[class*="messageRequests"] [class*="numberBadge"],',
                    '[class*="messageRequests"] [class*="badge"],',
                    '[class*="messageRequests"] [class*="mention"]',
                    "{display:none!important}"
                ].join("")
            );
            ctx.log("pending message request badge hidden");
        }

        return () => ctx.removeCss("noPendingCount");
    }
};
