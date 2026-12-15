"use strict";
/*
 * RiftCord port of Vencord's Dearrow plugin (GPL-3.0-or-later).
 *
 * Dearrow is a community service that gives a calmer title and thumbnail for a
 * YouTube video. Vencord patches Discord's embed component. RiftCord cannot
 * replace that component, so it works on the embed that is already on screen:
 * it reads the video id from the embed frame, asks the public Dearrow API, and
 * swaps the visible title text and thumbnail image.
 *
 * Requests go only to sponsor.ajay.app and dearrow-thumb.ajay.app, and only for
 * a video id that is already on your screen.
 */

const EMBED_FRAME = 'iframe[src*="youtube.com/embed/"], iframe[src*="youtube-nocookie.com/embed/"]';
const VIDEO_ID = /\/embed\/([A-Za-z0-9_-]{11})/;

// Vencord's ReplaceElements values.
const REPLACE_ALL = 0;
const TITLES_ONLY = 1;
const THUMBS_ONLY = 2;

function replaceMode(value) {
    if (typeof value === "number") return value;
    const text = String(value || "").toLowerCase();
    if (text === "titles" || text === "titlesonly" || text === "1") return TITLES_ONLY;
    if (text === "thumbnails" || text === "thumbnailsonly" || text === "2") return THUMBS_ONLY;
    return REPLACE_ALL;
}

/** The box Discord draws around a video embed. */
function embedBox(frame) {
    return (
        frame.closest('[class*="embedWrapper"]') ||
        frame.closest('[class*="embedFull"]') ||
        frame.closest('[class*="embed"]') ||
        frame.parentElement
    );
}

/** Discord's title link for a video embed, if it draws one. */
function titleLink(box) {
    if (!box) return null;
    return (
        box.querySelector('a[class*="embedTitle"]') ||
        box.querySelector('a[href*="youtube.com/watch"]') ||
        box.querySelector('a[href*="youtu.be/"]')
    );
}

/** The thumbnail picture Discord shows for a video embed. */
function thumbImage(box) {
    if (!box) return null;
    return (
        box.querySelector('img[src*="ytimg"]') ||
        box.querySelector('img[src*="youtube"]') ||
        box.querySelector('img[class*="thumbnail"]') ||
        box.querySelector("img")
    );
}

module.exports = {
    name: "dearrow",
    displayName: "Dearrow",
    description: "Shows calmer YouTube titles and thumbnails from Dearrow, with a button to switch back.",
    authors: ["Vendicated"],

    start(ctx) {
        // videoId -> { title, thumb } or null
        const branding = new Map();
        // frame -> { videoId, button, original, applied }
        const known = new WeakMap();
        const asked = new Set();

        const mode = replaceMode(ctx.option("replaceElements", REPLACE_ALL));
        const hideButton = !!ctx.option("hideButton", false);
        const byDefault = !!ctx.option("dearrowByDefault", true);

        ctx.css(
            "dearrow",
            [
                ".riftcord-dearrow{all:unset;position:absolute;top:.75rem;right:.75rem;",
                "width:20px;height:20px;cursor:pointer;z-index:2;opacity:.8}",
                ".riftcord-dearrow.off{filter:grayscale(1);opacity:.5}",
                ".riftcord-dearrow:hover{opacity:1}"
            ].join("")
        );

        async function fetchBranding(videoId) {
            if (branding.has(videoId)) return branding.get(videoId);
            branding.set(videoId, null);
            try {
                const response = await fetch(
                    "https://sponsor.ajay.app/api/branding?videoID=" + encodeURIComponent(videoId)
                );
                if (!response.ok) return null;
                const data = await response.json();
                const title = data.titles && data.titles[0];
                const thumb = data.thumbnails && data.thumbnails[0];
                const out = {
                    title:
                        title && typeof title.votes === "number" && title.votes >= 0 && title.title
                            ? String(title.title).replace(/(^|\s)>(\S)/g, "$1$2")
                            : null,
                    thumb:
                        thumb && typeof thumb.votes === "number" && thumb.votes >= 0 && !thumb.original
                            ? "https://dearrow-thumb.ajay.app/api/v1/getThumbnail?videoID=" +
                              encodeURIComponent(videoId) +
                              "&time=" +
                              encodeURIComponent(String(thumb.timestamp))
                            : null
                };
                branding.set(videoId, out.title || out.thumb ? out : null);
                return branding.get(videoId);
            } catch (error) {
                ctx.log("dearrow: request failed:", String(error));
                return null;
            }
        }

        function apply(frame, state, on) {
            const box = embedBox(frame);
            const link = titleLink(box);
            const image = thumbImage(box);
            if (!box) return;

            const data = state.data;
            if (link && data.title && mode !== THUMBS_ONLY) {
                if (!state.original.title) state.original.title = link.textContent;
                link.textContent = on ? data.title : state.original.title;
            }
            if (image && data.thumb && mode !== TITLES_ONLY) {
                if (!state.original.thumb) state.original.thumb = image.src;
                image.src = on ? data.thumb : state.original.thumb;
            }
            state.applied = on;
            if (state.button) state.button.classList.toggle("off", !on);
        }

        async function prepare(frame) {
            if (known.has(frame) && (known.get(frame).applied || known.get(frame).data === null)) return;
            if (asked.has(frame)) return;
            asked.add(frame);

            const match = VIDEO_ID.exec(frame.src || "");
            if (!match) return;
            const videoId = match[1];

            const data = await fetchBranding(videoId);
            if (!data) return;

            const box = embedBox(frame);
            const state = { videoId, data, original: {}, applied: false, button: null };
            known.set(frame, state);

            if (byDefault) apply(frame, state, true);

            if (!hideButton && box) {
                const button = document.createElement("button");
                button.className = "riftcord-dearrow" + (byDefault ? "" : " off");
                button.title = "Toggle Dearrow";
                button.textContent = "D";
                button.addEventListener("click", event => {
                    event.preventDefault();
                    event.stopPropagation();
                    apply(frame, state, !state.applied);
                });
                if (getComputedStyle(box).position === "static") box.style.position = "relative";
                box.appendChild(button);
                state.button = button;
            }
        }

        function scan(root) {
            if (!root || root.nodeType !== 1) return;
            const frames = [];
            if (root.matches && root.matches(EMBED_FRAME)) frames.push(root);
            if (root.querySelectorAll) frames.push(...root.querySelectorAll(EMBED_FRAME));
            for (const frame of frames) {
                prepare(frame).catch(error => ctx.log("dearrow: embed failed:", String(error)));
            }
        }

        const observer = new MutationObserver(records => {
            for (const record of records) {
                for (const node of record.addedNodes) scan(node);
            }
        });
        observer.observe(document.documentElement, { childList: true, subtree: true });
        scan(document.documentElement);

        return () => {
            observer.disconnect();
            for (const frame of document.querySelectorAll(EMBED_FRAME)) {
                const state = known.get(frame);
                if (!state) continue;
                if (state.applied) apply(frame, state, false);
                if (state.button) state.button.remove();
            }
            known.clear && known.clear();
            asked.clear();
            ctx.removeCss("dearrow");
        };
    }
};
