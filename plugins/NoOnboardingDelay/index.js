"use strict";
/*
 * RiftCord port of Vencord's NoOnboardingDelay (GPL-3.0-or-later).
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord replaces the number 3000 ("3e3") in the welcome screen code with 0,
 * so the "Start" button of the onboarding cover works at once.
 *
 * RiftCord cannot edit that number, so it shortens the timer instead: while
 * the onboarding cover is on screen, a 3000 ms timeout becomes 0 ms. Every
 * other timeout in Discord is left exactly as it is, and the original
 * setTimeout comes back when the plugin stops.
 */

const COVER_DELAY = 3000;

// The cover, the welcome card and the little countdown that Discord draws.
const COVER_SELECTORS = [
    '[class*="onboarding"]',
    '[class*="welcomeCard"]',
    '[class*="coverContainer"]',
    '[class*="onboardingCover"]'
];

function coverIsOpen() {
    try {
        return COVER_SELECTORS.some(selector => document.querySelector(selector));
    } catch {
        return false;
    }
}

module.exports = {
    name: "noOnboardingDelay",
    displayName: "NoOnboardingDelay",
    description: "Skips the three second wait before the server welcome screen lets you start.",
    authors: ["nekohaxx", "RiftCord"],

    start(ctx) {
        let said = false;

        ctx.waitFor(
            () => typeof window.setTimeout === "function" && document.body,
            () => {
                ctx.patch(window, "setTimeout", {
                    instead(args, callOriginal) {
                        if (args.length >= 2 && Number(args[1]) === COVER_DELAY && coverIsOpen()) {
                            if (!said) {
                                said = true;
                                ctx.log("noOnboardingDelay: onboarding delay cut from 3000 ms to 0 ms");
                            }
                            return callOriginal(args[0], 0, ...args.slice(2));
                        }
                        return callOriginal(...args);
                    }
                });
            },
            { interval: 200 }
        );

        // Nothing to clean up by hand: the patch above is undone on stop.
    }
};
