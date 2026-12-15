"use strict";
/*
 * RiftCord port of Vencord's NoMosaic (GPL-3.0-or-later).
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord rewrites two layout expressions in Discord's media code, so a
 * message with several pictures draws them one under another instead of in a
 * mosaic. RiftCord does not rewrite Discord's code, so it sets the same
 * wrappers out with CSS: one column, full width, real image height.
 *
 * Vencord's inlineVideo part needs the same code rewrite (it returns early
 * inside the attachment renderer), so it is not ported. The option is read, so
 * an imported setting is not lost.
 *
 * Extra over Vencord:
 *   - `maxHeightVh` (70) and `gap` (4): the CSS is built from these limits.
 *   - `clickToExpand` (on): double-click a tall picture to see it whole, and
 *     double-click again to go back to the capped height.
 */

// Discord keeps the readable part of a class name and adds a hash after it,
// so a prefix match is the stable way to find these wrappers.
const ROW = 'li[id^="chat-messages-"]';

const GRIDS = [
    "oneByOneGrid",
    "oneByTwoGrid",
    "twoByTwoGrid",
    "threeByThreeGrid",
    "mosaic",
    "imageContainer",
    "mediaMosaic"
];

const ITEMS = ['[class*="imageWrapper"]', '[class*="mosaicItem"]', '[class*="mosaicItemContent"]'];

function buildCss(gap, maxHeightVh) {
    const cap = "max-height:min(" + maxHeightVh + "vh,720px)!important";
    return [
        // One wrapper per line, one column, no fixed tile height.
        GRIDS.map(name => ROW + ' [class*="' + name + '"]').join(",") + "{",
        "display:flex!important;flex-direction:column!important;",
        "grid-template-columns:1fr!important;grid-auto-rows:auto!important;",
        "max-width:100%!important;width:100%!important;height:auto!important;",
        "gap:" + gap + "px!important;border-radius:4px!important}",

        // Each tile takes the full width and stops clipping.
        ITEMS.map(sel => ROW + " " + sel).join(",") + "{",
        "max-width:100%!important;width:100%!important;",
        "height:auto!important;flex:0 0 auto!important;border-radius:4px!important}",

        // Pictures and videos keep their own shape, up to a sane height.
        [
            ROW + ' [class*="imageWrapper"] img',
            ROW + ' [class*="mosaicItem"] img',
            ROW + ' [class*="imageContainer"] img',
            ROW + ' [class*="imageWrapper"] video',
            ROW + ' [class*="imageContainer"] video'
        ].join(",") + "{",
        "width:100%!important;height:auto!important;",
        cap + ";object-fit:contain!important;",
        "aspect-ratio:auto!important;border-radius:4px!important}",

        // A picture the user opened with a double click.
        ROW + " .riftcord-nomosaic-expanded{max-height:none!important}"
    ].join("");
}

function clamp(value, min, max, fallback) {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.min(max, Math.max(min, number));
}

module.exports = {
    name: "noMosaic",
    displayName: "NoMosaic",
    description: "Shows pictures and videos one under another at full width instead of in a tile grid.",
    authors: ["AutumnVN", "RiftCord"],

    start(ctx) {
        const maxHeightVh = clamp(ctx.option("maxHeightVh", 70), 20, 100, 70);
        const gap = clamp(ctx.option("gap", 4), 0, 24, 4);
        const clickToExpand = () => !!ctx.option("clickToExpand", true);

        ctx.css("noMosaic", buildCss(gap, maxHeightVh));

        const onDoubleClick = event => {
            if (!clickToExpand()) return;
            const target = event.target;
            if (!target || target.tagName !== "IMG") return;
            const row = typeof target.closest === "function" ? target.closest(ROW) : null;
            if (!row) return;
            target.classList.toggle("riftcord-nomosaic-expanded");
        };

        document.addEventListener("dblclick", onDoubleClick, true);

        if (ctx.option("inlineVideo", true)) {
            ctx.log("noMosaic: inline video needs a hook inside Discord's attachment code, so videos still open in the viewer");
        }

        return () => {
            document.removeEventListener("dblclick", onDoubleClick, true);
            ctx.removeCss("noMosaic");
        };
    }
};
