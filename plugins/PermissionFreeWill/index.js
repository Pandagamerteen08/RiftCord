"use strict";
/*
 * RiftCord port of Vencord's PermissionFreeWill.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord rewrites two client-side checks so the warnings never appear: the
 * "permission lockout" warning and the onboarding warning. RiftCord cannot
 * rewrite source, so it presses the confirm button of those two dialogs for
 * you. Each one has its own switch, and a switch that is off means the dialog
 * stays and waits for you.
 *
 * Warning, same as Vencord's: a permission overwrite that locks you out of a
 * channel needs an administrator to undo it.
 */

const LOCKOUT = /permission lockout|pretty sure you don'?t want|lock ?out/i;
const ONBOARDING = /onboarding/i;
const ONBOARDING_REASON = /incompatible|threshold|requirement/i;

module.exports = {
    name: "permissionFreeWill",
    displayName: "PermissionFreeWill",
    description: "Removes the client-side channel permission warnings for lockout and onboarding.",
    authors: ["lewisakura"],

    start(ctx) {
        const lockoutOn = () => !!ctx.option("lockout", true);
        const onboardingOn = () => !!ctx.option("onboarding", true);

        const handled = new WeakSet();
        let timer = null;

        /** The filled, coloured button of a Discord dialog, or null. */
        function confirmButton(dialog) {
            const buttons = Array.from(dialog.querySelectorAll("button"));
            for (const button of buttons) {
                const className = typeof button.className === "string" ? button.className : "";
                if (/lookFilled/i.test(className) && /color(Red|Danger|Brand|Green)/i.test(className)) {
                    return button;
                }
            }
            return null;
        }

        function scan() {
            if (!lockoutOn() && !onboardingOn()) return;
            for (const dialog of document.querySelectorAll('[role="dialog"]')) {
                if (handled.has(dialog)) continue;
                const text = dialog.textContent || "";

                const isLockout = lockoutOn() && LOCKOUT.test(text);
                const isOnboarding = onboardingOn() && ONBOARDING.test(text) && ONBOARDING_REASON.test(text);
                if (!isLockout && !isOnboarding) continue;

                const button = confirmButton(dialog);
                if (!button) continue;

                handled.add(dialog);
                ctx.log("permissionFreeWill: confirmed", isLockout ? "the lockout warning" : "the onboarding warning");
                button.click();
            }
        }

        const observer = new MutationObserver(() => {
            if (timer) return;
            timer = setTimeout(() => {
                timer = null;
                scan();
            }, 250);
        });

        observer.observe(document.body || document.documentElement, { childList: true, subtree: true });

        return () => {
            observer.disconnect();
            if (timer) clearTimeout(timer);
        };
    }
};
