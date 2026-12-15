"use strict";
/*
 * RiftCord port of Vencord's PlainFolderIcon plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord adds a class to the folder component so that Discord stops drawing
 * the small guild icons inside a folder. RiftCord cannot rewrite a component,
 * so it does the same with CSS: the preview images inside a folder are hidden,
 * and the folder keeps a plain coloured block, as Vencord's own stylesheet does.
 *
 * RiftCord extras (not in Vencord): `folderColor` sets the folder colour,
 * `iconOpacity` sets how faint the hidden icons are, `revealOnHover` shows them
 * again while the mouse is over a folder, and `forceSquare` keeps the block
 * from looking oval.
 */

const CSS = [
    // Discord draws the mini guild icons inside this wrapper.
    '[class*="expandedFolderIconWrapper"] img{transition:opacity .12s ease!important}',
    // Vencord's stylesheet gives a plain folder a soft colour instead.
    '[class*="expandedFolderIconWrapper"]{transition:none!important;',
    "background-color:color-mix(in oklab,var(--custom-folder-color,var(--badge-background-default,#5865f2)) 40%,transparent)!important}",
    // The empty wrapper should not look like a hole in a small window.
    '[class*="folderIconWrapper"]{background-color:transparent!important}'
];

/** Only a hex colour or a plain CSS colour name is allowed into the sheet. */
function safeColor(value) {
    const text = String(value || "").trim();
    if (!text) return "";
    if (/^#[0-9a-fA-F]{3,8}$/.test(text)) return text;
    if (/^[a-zA-Z]{3,20}$/.test(text)) return text.toLowerCase();
    return "";
}

function buildCss(ctx) {
    const opacity = Math.min(1, Math.max(0, Number(ctx.option("iconOpacity", 0)) || 0));
    const color = safeColor(ctx.option("folderColor", ""));
    const revealOnHover = !!ctx.option("revealOnHover", false);
    const forceSquare = !!ctx.option("forceSquare", true);

    const parts = CSS.slice();
    parts.push('[class*="expandedFolderIconWrapper"] img{opacity:' + opacity + '!important}');
    if (color) {
        parts.push('[class*="expandedFolderIconWrapper"]{--custom-folder-color:' + color + '!important}');
    }
    if (revealOnHover) {
        parts.push(
            '[class*="folderIconWrapper"]:hover [class*="expandedFolderIconWrapper"] img,' +
                '[class*="expandedFolderIconWrapper"]:hover img{opacity:1!important}'
        );
    }
    if (forceSquare) {
        parts.push('[class*="expandedFolderIconWrapper"]{border-radius:8px!important}');
    }
    return parts.join("");
}

module.exports = {
    name: "plainFolderIcon",
    displayName: "PlainFolderIcon",
    description: "Hides the small server icons inside server folders and shows a plain folder instead.",
    authors: ["botato", "RiftCord"],

    start(ctx) {
        ctx.css("plainFolderIcon", buildCss(ctx));
        ctx.log("plainFolderIcon applied");

        return () => {
            ctx.removeCss("plainFolderIcon");
        };
    }
};
