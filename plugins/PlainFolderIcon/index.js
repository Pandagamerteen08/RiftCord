"use strict";
/*
 * RiftCord port of Vencord's PlainFolderIcon plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord adds a class to the folder component so that Discord stops drawing
 * the small guild icons inside a folder. RiftCord cannot rewrite a component,
 * so it does the same with CSS: the preview images inside a folder are hidden,
 * and the folder keeps a plain coloured block, as Vencord's own stylesheet does.
 */

const CSS = [
    // Discord draws the mini guild icons inside this wrapper.
    '[class*="expandedFolderIconWrapper"] img{opacity:0!important}',
    // Vencord's stylesheet gives a plain folder a soft colour instead.
    '[class*="expandedFolderIconWrapper"]{transition:none!important;',
    "background-color:color-mix(in oklab,var(--custom-folder-color,var(--badge-background-default,#5865f2)) 40%,transparent)!important}",
    // The empty wrapper should not look like a hole in a small window.
    '[class*="folderIconWrapper"]{background-color:transparent!important}'
].join("");

module.exports = {
    name: "plainFolderIcon",
    displayName: "PlainFolderIcon",
    description: "Hides the small server icons inside server folders and shows a plain folder instead.",
    authors: ["botato", "RiftCord"],

    start(ctx) {
        ctx.css("plainFolderIcon", CSS);
        ctx.log("plainFolderIcon applied");

        return () => {
            ctx.removeCss("plainFolderIcon");
        };
    }
};
