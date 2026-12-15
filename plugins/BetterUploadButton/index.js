"use strict";
/*
 * RiftCord port of Vencord's BetterUploadButton plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord swaps the attach button's props: one click uploads, right click opens
 * the menu. RiftCord cannot replace React props, so it works on the DOM:
 *   - a plain click on the attach button presses Discord's hidden file input
 *   - a right click on it sends one normal click, which opens the menu
 * If Discord keeps no file input in the chat bar, the click logs one line and
 * the normal menu opens instead.
 *
 * RiftCord extras (not in Vencord):
 *   - highlightOnDrag: the chat area gets a dashed outline while files are
 *     dragged over the window, so it is clear where to drop them.
 *   - middleClickUpload: a middle click on the attach button opens the file
 *     picker too.
 */

const ATTACH = '[class*="attachButton"]';

const CSS = [
    "body.riftcord-attach-drag [class*=\"messagesWrapper\"],",
    "body.riftcord-attach-drag [class*=\"chatContent\"]{",
    "outline:2px dashed #5865f2;outline-offset:-6px;border-radius:8px}"
].join("");

module.exports = {
    name: "betterUploadButton",
    displayName: "BetterUploadButton",
    description: "A single click opens the file picker on the upload button; a right click opens the menu.",
    authors: ["fawn", "Vendicated", "RiftCord"],

    start(ctx) {
        let warned = false;
        const highlightOnDrag = ctx.option("highlightOnDrag", true) !== false;
        const middleClickUpload = ctx.option("middleClickUpload", false) === true;

        ctx.css("betterUploadButton", CSS);

        /** Find Discord's file input for the chat bar. */
        function fileInput() {
            const inputs = document.querySelectorAll('input[type="file"]');
            return inputs.length > 0 ? inputs[inputs.length - 1] : null;
        }

        /** Open the picker, or warn once when Discord has no file input. */
        function pickFile(event) {
            const input = fileInput();
            if (!input) {
                if (!warned) {
                    warned = true;
                    ctx.log("betterUploadButton: no file input in the chat bar, Discord's menu opens instead");
                }
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            input.click();
        }

        const onClick = event => {
            // Our own synthetic click from the right-click path. Let Discord see it.
            if (event.__riftcordSynthetic) return;

            const button = event.target && event.target.closest && event.target.closest(ATTACH);
            if (!button) return;
            pickFile(event);
        };

        const onAuxClick = event => {
            if (!middleClickUpload || event.button !== 1) return;
            const button = event.target && event.target.closest && event.target.closest(ATTACH);
            if (!button) return;
            pickFile(event);
        };

        const onContextMenu = event => {
            const button = event.target && event.target.closest && event.target.closest(ATTACH);
            if (!button) return;

            event.preventDefault();
            event.stopPropagation();

            // One normal click on the button opens Discord's attachment menu.
            const click = new MouseEvent("click", { bubbles: true, cancelable: true });
            click.__riftcordSynthetic = true;
            button.dispatchEvent(click);
        };

        // --- Extra: highlight the chat while files are dragged over it --------

        const setDrag = on => {
            if (!document.body) return;
            document.body.classList.toggle("riftcord-attach-drag", on);
        };

        const hasFiles = event => {
            const types = event.dataTransfer && event.dataTransfer.types;
            if (!types) return false;
            for (const type of types) {
                if (type === "Files") return true;
            }
            return false;
        };

        const onDragOver = event => {
            if (event.defaultPrevented || !hasFiles(event)) return;
            setDrag(true);
        };

        const onDragLeave = event => {
            if (!event.relatedTarget) setDrag(false);
        };

        const onDrop = () => setDrag(false);

        // Capture, so the click is handled before Discord's own React listener.
        document.addEventListener("click", onClick, true);
        document.addEventListener("auxclick", onAuxClick, true);
        document.addEventListener("contextmenu", onContextMenu, true);
        if (highlightOnDrag) {
            document.addEventListener("dragover", onDragOver, true);
            document.addEventListener("dragleave", onDragLeave, true);
            document.addEventListener("drop", onDrop, true);
        }

        return () => {
            document.removeEventListener("click", onClick, true);
            document.removeEventListener("auxclick", onAuxClick, true);
            document.removeEventListener("contextmenu", onContextMenu, true);
            document.removeEventListener("dragover", onDragOver, true);
            document.removeEventListener("dragleave", onDragLeave, true);
            document.removeEventListener("drop", onDrop, true);
            setDrag(false);
            ctx.removeCss("betterUploadButton");
        };
    }
};
