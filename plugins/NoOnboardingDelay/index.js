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
 *
 * Extra over Vencord:
 *   - `targetDelayMs` (3000): the delay that gets cut, if a build uses another.
 *   - `extraCoverSelectors` (empty): more CSS selectors that count as cover.
 *   - `onlyFirst` (off): cut the delay only the first time the cover opens.
 *   - While a delay is cut, <html> gets the class `riftcord-onboarding-fast`
 *     so a theme can style the cover; the class is removed on stop.
 */

const DEFAULT_DELAY = 3000;

// The cover, the welcome card and the little countdown that Discord draws.
const COVER_SELECTORS = [
    '[class*="onboarding"]',
    '[class*="welcomeCard"]',
    '[class*="coverContainer"]',
    '[class*="onboardingCover"]'
];

module.exports = {
    name: "noOnboardingDelay",
    displayName: "NoOnboardingDelay",
    description: "Skips the three second wait before the server welcome screen lets you start.",
    authors: ["nekohaxx", "RiftCord"],

    start(ctx) {
        let said = false;
        let cuts = 0;

        const targetDelay = () => {
            const number = Number(ctx.option("targetDelayMs", DEFAULT_DELAY));
            return Number.isFinite(number) && number > 0 ? number : DEFAULT_DELAY;
        };
        const onlyFirst = () => !!ctx.option("onlyFirst", false);
        const extraSelectors = () => {
            const raw = String(ctx.option("extraCoverSelectors", "") || "");
            return raw
                .split(",")
                .map(part => part.trim())
                .filter(Boolean);
        };

        const coverIsOpen = () => {
            try {
                const selectors = COVER_SELECTORS.concat(extraSelectors());
                return selectors.some(selector => document.querySelector(selector));
            } catch {
                return false;
            }
        };

        ctx.waitFor(
            () => typeof window.setTimeout === "function" && document.body,
            () => {
                ctx.patch(window, "setTimeout", {
                    instead(args, callOriginal) {
                        if (
                            args.length >= 2 &&
                            Number(args[1]) === targetDelay() &&
                            coverIsOpen() &&
                            !(onlyFirst() && cuts > 0)
                        ) {
                            cuts++;
                            if (document.documentElement) {
                                document.documentElement.classList.add("riftcord-onboarding-fast");
                            }
                            if (!said) {
                                said = true;
                                ctx.log("noOnboardingDelay: onboarding delay cut from", targetDelay(), "ms to 0 ms");
                            }
                            return callOriginal(args[0], 0, ...args.slice(2));
                        }
                        return callOriginal(...args);
                    }
                });
            },
            { interval: 200 }
        );

        return () => {
            if (document.documentElement) {
                document.documentElement.classList.remove("riftcord-onboarding-fast");
            }
        };
    }
};
