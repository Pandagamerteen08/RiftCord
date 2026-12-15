"use strict";
/*
 * RiftCord port of Vencord's PictureInPicture.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord adds a button to the media accessory row by rewriting the component
 * source. RiftCord puts a small button over the video itself and uses the same
 * trick Vencord uses: a hidden clone of the video goes into the picture-in-
 * picture window, so Discord's own player is not disturbed. When the small
 * window closes, the original video goes on from the same moment.
 *
 * RiftCord extras (not in Vencord): `showButton` hides the button when false,
 * `muted` starts the small window without sound, and a double-click on a video
 * opens picture in picture without the button at all.
 */

const BUTTON = "riftcord-pip-button";

module.exports = {
    name: "pictureInPicture",
    displayName: "PictureInPicture",
    description: "Adds a picture in picture button to videos and clips, next to the picture.",
    authors: ["Lumap"],

    start(ctx) {
        if (!("pictureInPictureEnabled" in document)) {
            ctx.log("pictureInPicture: this window has no picture in picture, plugin does nothing");
            return;
        }

        const seen = new WeakSet();
        const buttons = [];
        const clones = [];
        const doubleClicks = [];
        const showButton = !!ctx.option("showButton", true);
        const startMuted = !!ctx.option("muted", false);

        ctx.css(
            "pictureInPicture",
            [
                "." + BUTTON + "{position:absolute;top:8px;right:8px;z-index:2;display:flex;",
                "align-items:center;justify-content:center;width:28px;height:28px;padding:0;",
                "border:0;border-radius:4px;cursor:pointer;opacity:.7;color:var(--interactive-icon-default,#dbdee1);",
                "background:rgba(0,0,0,.45);transition:opacity .15s ease}",
                "." + BUTTON + ":hover{opacity:1;color:var(--interactive-icon-hover,#fff);",
                "background:var(--background-mod-subtle,rgba(0,0,0,.7))}"
            ].join("")
        );

        function isAttachmentVideo(video) {
            const src = video.currentSrc || video.src || "";
            // A voice call video is a blob URL. A clip or attachment is a URL.
            return /^https?:/i.test(src);
        }

        function cleanupClone(clone, video) {
            let cleaned = false;
            return () => {
                if (cleaned) return;
                cleaned = true;
                const time = clone.currentTime;
                clone.onloadedmetadata = null;
                clone.onleavepictureinpicture = null;
                try {
                    clone.pause();
                } catch {
                    // The clone may already be gone.
                }
                clone.removeAttribute("src");
                try {
                    clone.load();
                } catch {
                    // Loading cancels nothing else here.
                }
                clone.remove();
                const index = clones.indexOf(clone);
                if (index >= 0) clones.splice(index, 1);

                if (video.isConnected) {
                    try {
                        video.currentTime = time;
                        const playing = video.play();
                        if (playing && typeof playing.catch === "function") playing.catch(() => {});
                    } catch {
                        // A paused original is fine.
                    }
                }
            };
        }

        function open(ctx2, video) {
            if (!document.pictureInPictureEnabled) {
                ctx2.log("pictureInPicture: this window does not allow picture in picture");
                return;
            }

            const clone = video.cloneNode(true);
            clone.loop = !!ctx2.option("loop", true);
            clone.muted = startMuted;
            clone.style.display = "none";
            document.body.appendChild(clone);
            clones.push(clone);

            const cleanup = cleanupClone(clone, video);
            clone.onleavepictureinpicture = cleanup;

            const launch = async () => {
                try {
                    clone.currentTime = video.currentTime;
                    video.pause();
                    await clone.play();
                    await clone.requestPictureInPicture();
                    ctx2.log("pictureInPicture: opened");
                } catch (error) {
                    ctx2.log("pictureInPicture: could not open the small window:", String(error));
                    cleanup();
                }
            };

            if (clone.readyState >= 1) launch();
            else clone.onloadedmetadata = launch;
        }

        function addButton(video) {
            if (seen.has(video)) return;
            const parent = video.parentElement;
            if (!parent) return;
            seen.add(video);

            if (showButton) {
                const position = window.getComputedStyle(parent).position;
                if (position === "static") parent.style.position = "relative";

                const button = document.createElement("button");
                button.type = "button";
                button.className = BUTTON;
                button.title = "Toggle picture in picture";
                button.setAttribute("aria-label", "Toggle picture in picture");
                button.innerHTML =
                    '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">' +
                    '<path fill="currentColor" d="M21 3a1 1 0 0 1 1 1v7h-2V5H4v14h6v2H3a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h18z' +
                    'm0 10a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-8a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1h8zm-1 2h-6v4h6v-4z"/></svg>';
                button.addEventListener("click", event => {
                    event.preventDefault();
                    event.stopPropagation();
                    open(ctx, video);
                });

                parent.appendChild(button);
                buttons.push(button);
            }

            // Double-click works even when the button is hidden.
            const onDoubleClick = event => {
                event.preventDefault();
                open(ctx, video);
            };
            video.addEventListener("dblclick", onDoubleClick);
            doubleClicks.push([video, onDoubleClick]);
        }

        function scan() {
            for (const video of document.querySelectorAll("video")) {
                if (!isAttachmentVideo(video)) continue;
                addButton(video);
            }
        }

        let timer = null;
        const observer = new MutationObserver(() => {
            if (timer) return;
            timer = setTimeout(() => {
                timer = null;
                scan();
            }, 300);
        });

        observer.observe(document.body || document.documentElement, { childList: true, subtree: true });
        scan();

        return () => {
            observer.disconnect();
            if (timer) clearTimeout(timer);
            for (const [video, handler] of doubleClicks) video.removeEventListener("dblclick", handler);
            doubleClicks.length = 0;
            for (const button of buttons) button.remove();
            buttons.length = 0;
            for (const clone of clones) {
                try {
                    clone.remove();
                } catch {
                    // Already gone.
                }
            }
            clones.length = 0;
            ctx.removeCss("pictureInPicture");
        };
    }
};
