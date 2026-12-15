"use strict";
// Port of Vencord's SuperReactionTweaks (GPL-3.0-or-later).
//
// Vencord rewrites two lines of Discord's code: the "how many burst reactions
// play at once" limit, and the reaction picker's default burst state.
// RiftCord cannot rewrite code. It does the part that can be done from the
// page: it turns the picker's super reaction toggle on for you. The play
// limit needs Discord's own function, so it is read and logged, not faked.
//
// RiftCord extras: pickerDelayMs, retryAttempts and logEachEnable options,
// RiftCord.superReactionTweaks.stats(), and a retry when the toggle is not
// drawn yet. Every timer is tracked and cleared on stop.

const PICKER = '[class*="emojiPicker"]';
const ONE_LINE = 60_000;

function isSuperLabel(text) {
    return typeof text === "string" && /super\s*reaction/i.test(text);
}

module.exports = {
    name: "superReactionTweaks",
    displayName: "SuperReactionTweaks",
    description: "Turns Super Reactions on by default in the reaction picker. Keeps the play limit options.",
    authors: ["FieryFlames", "ant0n", "Vendicated", "RiftCord"],

    start(ctx) {
        let users = null;
        let lastLog = 0;
        let pickersSeen = 0;
        let enabledCount = 0;
        const timers = new Set();

        const delayMs = () => Math.max(0, Math.min(2000, Number(ctx.option("pickerDelayMs", 150)) || 0));
        const retries = () => Math.max(0, Math.min(5, Math.floor(Number(ctx.option("retryAttempts", 0)) || 0)));
        const logEach = () => ctx.option("logEachEnable", true) !== false;

        const premium = () => {
            try {
                if (!users) users = ctx.webpack.findByProps("getCurrentUser", "getUser");
                const me = users && users.getCurrentUser();
                // Same test as Vencord: a non-null premium type.
                return !!(me && me.premiumType != null);
            } catch {
                return false;
            }
        };

        const say = message => {
            const now = Date.now();
            if (now - lastLog < ONE_LINE) return;
            lastLog = now;
            ctx.log(message);
        };

        function schedule(fn, ms) {
            const timer = setTimeout(() => {
                timers.delete(timer);
                fn();
            }, ms);
            timers.add(timer);
        }

        /**
         * Press the picker's super reaction toggle when it is off.
         * Returns true when the toggle was pressed or was already on.
         */
        function enableBurst(picker, attempt) {
            if (!ctx.option("superReactByDefault", true)) return true;
            if (!premium()) {
                say("superReactionTweaks: this account has no premium type, so the picker shows no burst toggle");
                return true;
            }

            const buttons = picker.querySelectorAll("button, [role=\"button\"], [role=\"switch\"]");
            for (const button of buttons) {
                const label =
                    button.getAttribute("aria-label") ||
                    button.getAttribute("title") ||
                    button.textContent ||
                    "";
                if (!isSuperLabel(label)) continue;

                const pressed = button.getAttribute("aria-pressed");
                const checked = button.getAttribute("aria-checked");
                if (pressed === "true" || checked === "true") return true;
                // A toggle with no state is not the one we want.
                if (pressed === null && checked === null) continue;

                button.click();
                enabledCount++;
                if (logEach()) ctx.log("superReactionTweaks: super reaction turned on");
                return true;
            }

            if (attempt < retries()) {
                schedule(() => enableBurst(picker, attempt + 1), delayMs());
                return false;
            }
            say("superReactionTweaks: no super reaction toggle found in the picker");
            return false;
        }

        const observer = new MutationObserver(records => {
            for (const record of records) {
                for (const node of record.addedNodes) {
                    if (node.nodeType !== 1) continue;
                    const picker =
                        node.matches && node.matches(PICKER) ? node : node.querySelector && node.querySelector(PICKER);
                    if (picker) {
                        pickersSeen++;
                        // Discord draws the toggle a moment after the picker.
                        schedule(() => enableBurst(picker, 0), delayMs());
                    }
                }
            }
        });

        observer.observe(document.body || document.documentElement, {
            childList: true,
            subtree: true
        });

        // A small console helper, removed again on stop.
        globalThis.RiftCord = globalThis.RiftCord || {};
        globalThis.RiftCord.superReactionTweaks = {
            stats: () => ({
                pickersSeen,
                enabled: enabledCount,
                pendingTimers: timers.size,
                delayMs: delayMs(),
                retryAttempts: retries()
            })
        };

        // The play limit is a check inside Discord's own burst reaction code.
        const unlimited = !!ctx.option("unlimitedSuperReactionPlaying", false);
        const limit = Number(ctx.option("superReactionPlayingLimit", 20));
        ctx.log(
            "superReactionTweaks ready. Play limit options:",
            unlimited ? "unlimited" : limit,
            "- Discord's own limit still applies, because it lives inside the app code."
        );

        return () => {
            observer.disconnect();
            for (const timer of timers) clearTimeout(timer);
            timers.clear();
            if (globalThis.RiftCord && globalThis.RiftCord.superReactionTweaks) {
                delete globalThis.RiftCord.superReactionTweaks;
            }
        };
    }
};
