"use strict";
/*
 * RiftCord port of Vencord's VolumeBooster plugin (src/plugins/volumeBooster),
 * GPL-3.0-or-later.
 *
 * Discord's volume sliders stop at 200 (it is "100%" twice). This plugin
 * raises the slider maximum to 200 * multiplier, so a value above 200 can be
 * set and Discord's own audio code makes the stream louder. The same trick as
 * Vencord's first two patches, done on the DOM because RiftCord does not rewrite
 * Discord's JavaScript.
 *
 * Note: the extra gain-node path Vencord uses for the browser build (vesktop,
 * web) is not needed on Electron and is not ported.
 *
 * RiftCord extras: `maxCap` (hard cap in percent, 0 = none), and
 * `doubleClickReset` with `resetValue` (double-click a boosted slider to set it
 * back to that value, 100 by default).
 */

const STYLE = "riftcord-volumeBooster";
const MARK = "data-riftcord-volume-boosted";

module.exports = {
    name: "volumeBooster",
    displayName: "VolumeBooster",
    description: "Lets user and stream volume go above 200 percent.",
    authors: ["Nuckyz", "sadan", "RiftCord"],

    start(ctx) {
        /** input element -> the max it had before we touched it */
        const touched = new Map();

        const multiplier = () => {
            const value = Number(ctx.option("multiplier", 2));
            return Number.isFinite(value) && value > 1 ? value : 1;
        };

        /** The highest value a slider may take, after the hard cap. */
        const topValue = () => {
            let top = Math.round(200 * multiplier());
            const cap = Number(ctx.option("maxCap", 0));
            if (Number.isFinite(cap) && cap > 0) top = Math.min(top, Math.round(cap));
            return Math.max(100, top);
        };

        const looksLikeVolume = input => {
            if (input.getAttribute("aria-label") && /volume/i.test(input.getAttribute("aria-label"))) {
                return true;
            }
            let element = input.parentElement;
            for (let depth = 0; depth < 4 && element; depth++, element = element.parentElement) {
                const label = element.getAttribute && element.getAttribute("aria-label");
                if (label && /volume/i.test(label)) return true;

                if (/volume/i.test(String(element.className || ""))) return true;

                const text = (element.textContent || "").trim();
                if (text.length < 80 && /volume/i.test(text)) return true;
            }
            return false;
        };

        const apply = () => {
            const top = topValue();
            for (const input of document.querySelectorAll('input[type="range"]')) {
                const current = Number(input.max);
                if (!touched.has(input)) {
                    if (!looksLikeVolume(input)) continue;
                    if (current !== 100 && current !== 200) continue;
                    touched.set(input, input.max);
                    input.setAttribute(MARK, "1");
                }
                if (Number(input.max) < top) input.max = String(top);
            }
        };

        const restore = () => {
            for (const [input, max] of touched) {
                try {
                    input.max = max;
                    input.removeAttribute(MARK);
                } catch {
                    /* the slider is gone */
                }
            }
            touched.clear();
        };

        // RiftCord extra: double-click a boosted slider to reset it.
        const onDoubleClick = event => {
            if (!ctx.option("doubleClickReset", true)) return;
            const target = event.target;
            if (!target || target.tagName !== "INPUT" || target.type !== "range") return;
            if (!target.hasAttribute(MARK)) return;
            const wanted = Number(ctx.option("resetValue", 100));
            const value = Number.isFinite(wanted) ? wanted : 100;
            const max = Number(target.max) || 200;
            target.value = String(Math.min(max, Math.max(Number(target.min) || 0, value)));
            target.dispatchEvent(new Event("input", { bubbles: true }));
            target.dispatchEvent(new Event("change", { bubbles: true }));
            event.preventDefault();
            event.stopPropagation();
            ctx.log("volumeBooster: slider reset to", target.value);
        };
        document.addEventListener("dblclick", onDoubleClick, true);

        // A style hook, so a raised slider is easy to spot in devtools.
        ctx.css(STYLE, "input[" + MARK + "]{}\n");

        apply();
        const scan = setInterval(apply, 1500);

        return () => {
            clearInterval(scan);
            document.removeEventListener("dblclick", onDoubleClick, true);
            restore();
            ctx.removeCss(STYLE);
        };
    }
};
