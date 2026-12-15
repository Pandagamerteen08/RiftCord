"use strict";
/*
 * RiftCord port of Vencord's FixCodeblockGap plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord changes the regular expression in Discord's markdown parser, so a
 * code block does not keep the newline that follows it.
 *
 * RiftCord cannot rewrite that parser. This port removes the empty line after
 * a code block in the drawing instead. The result looks the same for the
 * common case; the parser itself still sees the newline.
 */

module.exports = {
    name: "fixCodeblockGap",
    displayName: "FixCodeblockGap",
    description: "Removes the empty line between a code block and the text below it.",
    authors: ["Grzesiek11", "RiftCord"],

    start(ctx) {
        ctx.css(
            "fixCodeblockGap",
            [
                // The empty row Discord draws for the trailing newline.
                '[class*="markup"] pre + div:empty',
                '{display:none!important}',
                '[class*="markup"] pre + p:empty',
                '{display:none!important}',
                // Discord wraps the block in a div that keeps a bottom margin.
                '[class*="markup"] [class*="codeBlockWrapper"] + div:empty',
                '{display:none!important}'
            ].join("")
        );

        ctx.log("fixCodeblockGap on: empty line after a code block is hidden (drawing fix, not a parser fix)");

        return () => ctx.removeCss("fixCodeblockGap");
    }
};
