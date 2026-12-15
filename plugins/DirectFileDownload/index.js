"use strict";
/*
 * RiftCord port of Vencord's DirectFileDownload (desktop).
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord patches Discord's link interceptor, so a file link downloads instead
 * of opening the browser. RiftCord cannot rewrite that function, so it takes
 * the click itself: the click on an attachment link is stopped, and the
 * download is started through a temporary anchor with `download` set. Electron
 * then runs Discord's own download path, which asks where to save the file.
 *
 * Extra over Vencord: `alsoDownloadImages` (image and video links download
 * too), `filePrefix` (text put in front of the saved file name) and
 * `showNotice` (a small chip says what was saved). New behaviour: a right click
 * on an attachment link copies its direct link instead of starting a download.
 */

// Discord serves attachments from these two hosts only.
const CDN = /^https:\/\/(cdn\.discordapp\.com|media\.discordapp\.net)\/attachments\//;
const MEDIA = /\.(png|jpe?g|gif|webp|mp4|webm|mov)(\?|$)/i;

/** The link that should download, or null. */
function downloadUrl(anchor, alsoImages) {
    if (!anchor || typeof anchor.href !== "string") return null;
    if (!CDN.test(anchor.href)) return null;

    if (alsoImages && MEDIA.test(anchor.href)) return anchor.href;

    // Only attachment rows and file previews. A normal CDN link in a message
    // stays a normal link.
    const inside = anchor.closest(
        '[class*="attachment"], [class*="fileWrapper"], [class*="fileNameLink"], [class*="plaintextPreview"]'
    );
    if (!inside && !anchor.hasAttribute("download")) return null;
    return anchor.href;
}

function fileName(url) {
    try {
        const path = decodeURIComponent(url.split("?")[0]);
        return path.split("/").pop() || "file";
    } catch {
        return "file";
    }
}

module.exports = {
    name: "directFileDownload",
    displayName: "DirectFileDownload",
    description: "Downloads attachments straight from Discord instead of opening them in a browser.",
    authors: ["imnotplayinginreallife", "RiftCord"],

    start(ctx) {
        // New options. Defaults keep Vencord's behaviour and file names.
        const alsoImages = !!ctx.option("alsoDownloadImages", false);
        const prefix = String(ctx.option("filePrefix", "") || "");
        const showNotice = !!ctx.option("showNotice", false);

        let count = 0;
        let copied = 0;
        const notices = new Set();
        const timers = new Set();

        function notice(text) {
            if (!showNotice || typeof document === "undefined" || !document.body) return;
            try {
                const chip = document.createElement("div");
                chip.textContent = text;
                chip.style.cssText =
                    "position:fixed;right:14px;bottom:14px;z-index:2147483000;" +
                    "background:#23252b;color:#e6e7ea;border:1px solid #33363d;border-radius:6px;" +
                    "padding:6px 10px;font:12px/1.4 system-ui,sans-serif;pointer-events:none";
                document.body.appendChild(chip);
                notices.add(chip);
                const timer = setTimeout(() => {
                    timers.delete(timer);
                    chip.remove();
                    notices.delete(chip);
                }, 2500);
                timers.add(timer);
            } catch (error) {
                ctx.log("direct download notice failed:", String(error));
            }
        }

        function copyText(text) {
            try {
                if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
                    const done = navigator.clipboard.writeText(text);
                    if (done && typeof done.catch === "function") done.catch(() => {});
                    return true;
                }
            } catch {
                // No clipboard here. Fall through and say so.
            }
            return false;
        }

        const onClick = event => {
            if (event.button !== 0) return;
            if (!event.target || typeof event.target.closest !== "function") return;

            const anchor = event.target.closest("a[href]");
            const url = downloadUrl(anchor, alsoImages);
            if (!url) return;

            event.preventDefault();
            event.stopPropagation();

            const name = prefix + fileName(url);
            try {
                const link = document.createElement("a");
                link.href = url;
                link.download = name;
                link.rel = "noreferrer";
                link.style.display = "none";
                document.body.appendChild(link);
                link.click();
                link.remove();
                count++;
                notice("Saved " + name);
                ctx.log("direct download:", name);
            } catch (error) {
                ctx.log("direct download failed:", String(error));
            }
        };

        // New behaviour: right click copies the direct link, nothing is saved.
        const onContextMenu = event => {
            if (!event.target || typeof event.target.closest !== "function") return;
            const anchor = event.target.closest("a[href]");
            const url = downloadUrl(anchor, alsoImages);
            if (!url) return;

            event.preventDefault();
            event.stopPropagation();
            if (copyText(url)) {
                copied++;
                notice("Copied direct link");
                ctx.log("direct link copied:", fileName(url));
            } else {
                ctx.log("direct link:", url);
            }
        };

        document.addEventListener("click", onClick, true);
        document.addEventListener("contextmenu", onContextMenu, true);

        return () => {
            document.removeEventListener("click", onClick, true);
            document.removeEventListener("contextmenu", onContextMenu, true);
            for (const timer of timers) clearTimeout(timer);
            timers.clear();
            for (const chip of notices) {
                try {
                    chip.remove();
                } catch {
                    // Already gone.
                }
            }
            notices.clear();
            if (count || copied) ctx.log("direct downloads:", count, "links copied:", copied);
        };
    }
};
