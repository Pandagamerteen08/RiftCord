"use strict";
// Port of Vencord's ReverseImageSearch plugin (GPL-3.0-or-later).
//
// Vencord adds a "Search Image" submenu to Discord's image and message menus.
// RiftCord cannot add menu items, so a right-click on a picture opens a small
// RiftCord panel with the same engines. The engines and URLs are Vencord's.
// No setting in Vencord, so none here.

const ENGINES = {
    Google: "https://lens.google.com/uploadbyurl?url=",
    Yandex: "https://yandex.com/images/search?rpt=imageview&url=",
    SauceNAO: "https://saucenao.com/search.php?url=",
    IQDB: "https://iqdb.org/?url=",
    Bing: "https://www.bing.com/images/search?view=detailv2&iss=sbi&q=imgurl:",
    TinEye: "https://www.tineye.com/search?url=",
    ImgOps: "https://imgops.com/start?url="
};

const PANEL_ID = "riftcord-menu-reverseImageSearch";

function closePanel() {
    const old = document.getElementById(PANEL_ID);
    if (old) old.remove();
}

function openInBrowser(url) {
    window.open(url, "_blank", "noopener,noreferrer");
}

function showPanel(items, x, y) {
    closePanel();

    const box = document.createElement("div");
    box.id = PANEL_ID;
    box.className = "riftcord-image-panel";

    const head = document.createElement("div");
    head.className = "riftcord-image-head";
    head.textContent = "Search Image";
    box.appendChild(head);

    for (const item of items) {
        const row = document.createElement("button");
        row.type = "button";
        row.className = "riftcord-image-item";
        row.textContent = item.label;
        row.addEventListener("click", () => {
            for (const url of item.urls) openInBrowser(url);
            closePanel();
        });
        box.appendChild(row);
    }

    document.body.appendChild(box);

    const rect = box.getBoundingClientRect();
    box.style.left = Math.max(6, Math.min(x, window.innerWidth - rect.width - 6)) + "px";
    box.style.top = Math.max(6, Math.min(y, window.innerHeight - rect.height - 6)) + "px";

    const away = event => {
        if (!box.contains(event.target)) {
            closePanel();
            document.removeEventListener("mousedown", away, true);
        }
    };
    const escape = event => {
        if (event.key === "Escape") {
            closePanel();
            document.removeEventListener("keydown", escape, true);
        }
    };
    setTimeout(() => {
        document.addEventListener("mousedown", away, true);
        document.addEventListener("keydown", escape, true);
    }, 0);
}

/** The picture under the pointer, if the click is on one. */
function imageAt(target) {
    if (!target || typeof target.closest !== "function") return null;
    const img = target.closest("img");
    if (!img) return null;
    const src = img.getAttribute("src") || "";
    if (!/^https?:\/\//i.test(src)) return null;
    return src;
}

module.exports = {
    name: "reverseImageSearch",
    displayName: "ReverseImageSearch",
    description: "Right-click a picture to search for it on Google Lens, Yandex, SauceNAO and more.",
    authors: ["Ven", "Nuckyz", "RiftCord"],

    start(ctx) {
        ctx.css(
            "reverseImageSearch",
            [
                ".riftcord-image-panel{position:fixed;z-index:2147483000;min-width:170px;padding:6px;",
                "background:#111214;border:1px solid #2b2d31;border-radius:8px;",
                "box-shadow:0 8px 24px rgba(0,0,0,.55);font:14px/1.35 system-ui,sans-serif;color:#dbdee1}",
                ".riftcord-image-head{font-size:11px;font-weight:700;letter-spacing:.4px;",
                "text-transform:uppercase;color:#949ba4;padding:4px 8px 6px}",
                ".riftcord-image-item{display:block;width:100%;text-align:left;background:none;",
                "border:0;border-radius:4px;color:#dbdee1;font:14px/1.35 system-ui,sans-serif;",
                "padding:6px 8px;cursor:pointer}",
                ".riftcord-image-item:hover{background:#5865f2;color:#fff}"
            ].join("")
        );

        const onContextMenu = event => {
            if (event.target && event.target.closest && event.target.closest("#" + PANEL_ID)) return;

            const src = imageAt(event.target);
            if (!src) return;

            const encoded = encodeURIComponent(src);
            const items = Object.keys(ENGINES).map(engine => ({
                label: engine,
                urls: [ENGINES[engine] + encoded]
            }));
            items.push({
                label: "All",
                urls: Object.keys(ENGINES).map(engine => ENGINES[engine] + encoded)
            });

            event.preventDefault();
            event.stopPropagation();
            showPanel(items, event.clientX, event.clientY);
        };

        document.addEventListener("contextmenu", onContextMenu, true);

        return () => {
            document.removeEventListener("contextmenu", onContextMenu, true);
            closePanel();
            ctx.removeCss("reverseImageSearch");
        };
    }
};
