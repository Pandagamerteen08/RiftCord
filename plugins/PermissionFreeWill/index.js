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
 *
 * RiftCord extras (not in Vencord): `delayMs` waits a moment before pressing
 * confirm so the dialog can be read, `showNotice` shows a short chip that
 * names what was confirmed, `logConfirmed` controls the log line, and
 * RiftCord.permissionFreeWill.stats() counts confirmed warnings since start.
 */

const LOCKOUT = /permission lockout|pretty sure you don'?t want|lock ?out/i;
const ONBOARDING = /onboarding/i;
const ONBOARDING_REASON = /incompatible|threshold|requirement/i;

const CSS_ID = "permissionFreeWill";

module.exports = {
    name: "permissionFreeWill",
    displayName: "PermissionFreeWill",
    description: "Removes the client-side channel permission warnings for lockout and onboarding.",
    authors: ["lewisakura"],

    start(ctx) {
        const lockoutOn = () => !!ctx.option("lockout", true);
        const onboardingOn = () => !!ctx.option("onboarding", true);
        const delayMs = () => Math.max(0, Math.min(2000, Number(ctx.option("delayMs", 0)) || 0));
        const showNotice = () => !!ctx.option("showNotice", false);
        const logConfirmed = () => !!ctx.option("logConfirmed", true);

        ctx.css(
            CSS_ID,
            "#riftcord-permfreewill-notice{position:fixed;right:16px;bottom:16px;z-index:2147483002;" +
                "padding:8px 12px;border-radius:8px;background:#313338;color:#dbdee1;" +
                "border:1px solid #1e1f22;font:500 13px/1.2 system-ui,sans-serif;" +
                "box-shadow:0 6px 18px rgba(0,0,0,.45)}"
        );

        const handled = new WeakSet();
        const timers = new Set();
        const counts = { lockout: 0, onboarding: 0 };
        let timer = null;
        let notice = null;

        function clearTimers() {
            for (const id of timers) clearTimeout(id);
            timers.clear();
        }

        function showNoticeChip(kind) {
            if (notice) notice.remove();
            notice = document.createElement("div");
            notice.id = "riftcord-permfreewill-notice";
            notice.textContent =
                kind === "lockout"
                    ? "RiftCord: lockout warning confirmed"
                    : "RiftCord: onboarding warning confirmed";
            document.body.appendChild(notice);
            const id = setTimeout(() => {
                timers.delete(id);
                if (notice) {
                    notice.remove();
                    notice = null;
                }
            }, 2500);
            timers.add(id);
        }

        const helper = {
            stats: () => ({ lockout: counts.lockout, onboarding: counts.onboarding })
        };
        window.RiftCord = window.RiftCord || {};
        window.RiftCord.permissionFreeWill = helper;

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
                const kind = isLockout ? "lockout" : "onboarding";
                const press = () => {
                    if (logConfirmed()) {
                        ctx.log("permissionFreeWill: confirmed", isLockout ? "the lockout warning" : "the onboarding warning");
                    }
                    counts[kind]++;
                    button.click();
                    if (showNotice()) showNoticeChip(kind);
                };
                const wait = delayMs();
                if (wait > 0) {
                    const id = setTimeout(() => {
                        timers.delete(id);
                        press();
                    }, wait);
                    timers.add(id);
                } else {
                    press();
                }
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
            clearTimers();
            if (notice) {
                notice.remove();
                notice = null;
            }
            ctx.removeCss(CSS_ID);
            if (window.RiftCord && window.RiftCord.permissionFreeWill === helper) {
                delete window.RiftCord.permissionFreeWill;
            }
        };
    }
};
