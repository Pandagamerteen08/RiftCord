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
 */

// Discord serves attachments from these two hosts only.
const CDN = /^https:\/\/(cdn\.discordapp\.com|media\.discordapp\.net)\/attachments\//;

/** The link that should download, or null. */
function downloadUrl(anchor) {
    if (!anchor || typeof anchor.href !== "string") return null;
    if (!CDN.test(anchor.href)) return null;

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
        let count = 0;

        const onClick = event => {
            if (event.button !== 0) return;
            if (!event.target || typeof event.target.closest !== "function") return;

            const anchor = event.target.closest("a[href]");
            const url = downloadUrl(anchor);
            if (!url) return;

            event.preventDefault();
            event.stopPropagation();

            const name = fileName(url);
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
                ctx.log("direct download:", name);
            } catch (error) {
                ctx.log("direct download failed:", String(error));
            }
        };

        document.addEventListener("click", onClick, true);

        return () => {
            document.removeEventListener("click", onClick, true);
            if (count) ctx.log("direct downloads taken over:", count);
        };
    }
};
