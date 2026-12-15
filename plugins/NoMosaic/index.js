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

const CSS = [
    // One wrapper per line, one column, no fixed tile height.
    GRIDS.map(name => ROW + " [class*=\"" + name + "\"]").join(",") + "{",
    "display:flex!important;flex-direction:column!important;",
    "grid-template-columns:1fr!important;grid-auto-rows:auto!important;",
    "max-width:100%!important;width:100%!important;height:auto!important;",
    "gap:4px!important;border-radius:4px!important}",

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
    "max-height:min(70vh,720px)!important;object-fit:contain!important;",
    "aspect-ratio:auto!important;border-radius:4px!important}"
].join("");

module.exports = {
    name: "noMosaic",
    displayName: "NoMosaic",
    description: "Shows pictures and videos one under another at full width instead of in a tile grid.",
    authors: ["AutumnVN", "RiftCord"],

    start(ctx) {
        ctx.css("noMosaic", CSS);

        if (ctx.option("inlineVideo", true)) {
            ctx.log("noMosaic: inline video needs a hook inside Discord's attachment code, so videos still open in the viewer");
        }

        return () => ctx.removeCss("noMosaic");
    }
};
