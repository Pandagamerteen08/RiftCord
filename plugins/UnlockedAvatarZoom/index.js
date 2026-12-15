"use strict";
/*
 * Port of Vencord's UnlockedAvatarZoom (GPL-3.0-or-later).
 * Original author: nakoyasha and Vencord contributors.
 *
 * Vencord rewrites `maxValue:<n>` inside Discord's avatar crop modal. RiftCord
 * has no source rewrite, so it raises the limit of the slider Discord draws in
 * that modal, and puts the old limit back when the plugin stops.
 *
 * Extra options and behaviour (not in Vencord): minZoom, stepSize, showValue.
 * showValue adds a small readout under the slider with the current zoom.
 */

const OLD_MAX = "data-riftcord-zoom-old";
const OLD_MIN = "data-riftcord-min-old";
const OLD_STEP = "data-riftcord-step-old";

// A crop modal holds a picture, a crop frame and one slider. The class names
// keep a readable prefix when Discord adds a hash to the end.
function isCropDialog(dialog) {
    if (!dialog.querySelector('[class*="crop"], [class*="media"], [class*="image"]')) return false;
    return !!dialog.querySelector('input[type="range"], [role="slider"]');
}

module.exports = {
    name: "unlockedAvatarZoom",
    displayName: "UnlockedAvatarZoom",
    description: "Lets the avatar crop slider zoom in further than Discord allows.",
    authors: ["nakoyasha", "Vendicated and Vencord contributors", "RiftCord"],

    start(ctx) {
        const limit = Math.max(2, Math.min(16, Number(ctx.option("zoomMultiplier", 4)) || 4));
        const minZoom = Math.max(1, Math.min(limit - 1, Number(ctx.option("minZoom", 1)) || 1));
        const stepSize = Math.max(0, Math.min(1, Number(ctx.option("stepSize", 0)) || 0));
        const showValue = !!ctx.option("showValue", false);
        const changed = new Set();
        const labels = new WeakMap();
        const sliderListeners = new WeakMap();

        function attachLabel(slider) {
            if (slider.tagName !== "INPUT") return;
            let label = labels.get(slider);
            if (!label || !label.isConnected) {
                label = document.createElement("div");
                label.className = "riftcord-zoom-label";
                label.style.cssText = "font-size:11px;color:var(--text-muted,#949ba4);margin-top:2px";
                slider.insertAdjacentElement("afterend", label);
                labels.set(slider, label);
                const onInput = () => {
                    label.textContent = Number(slider.value || 1).toFixed(1) + "x";
                };
                slider.addEventListener("input", onInput);
                sliderListeners.set(slider, onInput);
            }
            label.textContent = Number(slider.value || 1).toFixed(1) + "x";
        }

        function raise(dialog) {
            for (const slider of dialog.querySelectorAll('input[type="range"]')) {
                if (slider.getAttribute(OLD_MAX) === null) {
                    slider.setAttribute(OLD_MAX, slider.max || "");
                }
                if (slider.max !== String(limit)) slider.max = String(limit);
                if (slider.getAttribute(OLD_MIN) === null) {
                    slider.setAttribute(OLD_MIN, slider.min || "");
                }
                if (slider.min !== String(minZoom)) slider.min = String(minZoom);
                if (stepSize > 0) {
                    if (slider.getAttribute(OLD_STEP) === null) {
                        slider.setAttribute(OLD_STEP, slider.step || "");
                    }
                    if (slider.step !== String(stepSize)) slider.step = String(stepSize);
                }
                changed.add(slider);
                if (showValue) attachLabel(slider);
            }

            // Some builds draw the slider as a div with ARIA values.
            for (const slider of dialog.querySelectorAll('[role="slider"][aria-valuemax]')) {
                if (slider.getAttribute(OLD_MAX) === null) {
                    slider.setAttribute(OLD_MAX, slider.getAttribute("aria-valuemax") || "");
                }
                if (slider.getAttribute("aria-valuemax") !== String(limit)) {
                    slider.setAttribute("aria-valuemax", String(limit));
                }
                changed.add(slider);
            }
        }

        function scan() {
            try {
                for (const dialog of document.querySelectorAll('[role="dialog"]')) {
                    if (isCropDialog(dialog)) raise(dialog);
                }
            } catch (error) {
                ctx.log("unlockedAvatarZoom scan failed:", String(error));
            }
        }

        const observer = new MutationObserver(scan);
        observer.observe(document.body || document.documentElement, {
            childList: true,
            subtree: true
        });
        scan();

        ctx.log("unlockedAvatarZoom: zoom limit is", limit);

        return () => {
            observer.disconnect();
            for (const slider of changed) {
                const label = labels.get(slider);
                if (label) label.remove();
                const onInput = sliderListeners.get(slider);
                if (onInput) slider.removeEventListener("input", onInput);

                const old = slider.getAttribute(OLD_MAX);
                if (old !== null) {
                    if (slider.tagName === "INPUT") slider.max = old;
                    else slider.setAttribute("aria-valuemax", old);
                    slider.removeAttribute(OLD_MAX);
                }
                const oldMin = slider.getAttribute(OLD_MIN);
                if (oldMin !== null) {
                    if (slider.tagName === "INPUT") slider.min = oldMin;
                    slider.removeAttribute(OLD_MIN);
                }
                const oldStep = slider.getAttribute(OLD_STEP);
                if (oldStep !== null) {
                    if (slider.tagName === "INPUT") slider.step = oldStep;
                    slider.removeAttribute(OLD_STEP);
                }
            }
            changed.clear();
        };
    }
};
