"use strict";
// Port of Vencord's ReplaceGoogleSearch plugin (GPL-3.0-or-later).
//
// Vencord swaps the "Search Google" item inside Discord's message context menu.
// RiftCord cannot add items to Discord's menus, so a right-click with text
// selected opens a small RiftCord panel with the same engines. The settings
// keys are Vencord's, so an imported settings.json keeps working:
//   customEngineName, customEngineURL, replacementEngine
// A plugin never opens a page on its own; the user presses an item.

const ENGINES = {
    Google: "https://www.google.com/search?q=",
    DuckDuckGo: "https://duckduckgo.com/?q=",
    Brave: "https://search.brave.com/search?q=",
    Bing: "https://www.bing.com/search?q=",
    Yahoo: "https://search.yahoo.com/search?p=",
    Yandex: "https://yandex.com/search/?text=",
    GitHub: "https://github.com/search?q=",
    Reddit: "https://www.reddit.com/search?q=",
    Wikipedia: "https://wikipedia.org/w/index.php?search=",
    Startpage: "https://www.startpage.com/sp/search?query=",
    Kagi: "https://kagi.com/search?q="
};

const OFF = "off";
const CUSTOM = "custom";
const PANEL_ID = "riftcord-menu-replaceGoogleSearch";

function closePanel() {
    const old = document.getElementById(PANEL_ID);
    if (old) old.remove();
}

/** Open a URL in the user's browser, never inside Discord. */
function openInBrowser(url) {
    window.open(url, "_blank", "noopener,noreferrer");
}

/**
 * Draw a small panel at the mouse. items: [{ label, url }].
 * The panel closes on a click outside it or on Escape.
 */
function showPanel(ctx, title, items, x, y) {
    closePanel();

    const box = document.createElement("div");
    box.id = PANEL_ID;
    box.className = "riftcord-search-panel";

    const head = document.createElement("div");
    head.className = "riftcord-search-head";
    head.textContent = title;
    box.appendChild(head);

    for (const item of items) {
        const row = document.createElement("button");
        row.type = "button";
        row.className = "riftcord-search-item";
        row.textContent = item.label;
        row.addEventListener("click", () => {
            openInBrowser(item.url);
            closePanel();
        });
        box.appendChild(row);
    }

    document.body.appendChild(box);

    // Keep the panel on screen.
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

module.exports = {
    name: "replaceGoogleSearch",
    displayName: "ReplaceGoogleSearch",
    description: "Searches selected text with Google or another search engine.",
    authors: ["Moxxie", "Ethan", "RiftCord"],

    start(ctx) {
        ctx.css(
            "replaceGoogleSearch",
            [
                ".riftcord-search-panel{position:fixed;z-index:2147483000;min-width:180px;padding:6px;",
                "background:#111214;border:1px solid #2b2d31;border-radius:8px;",
                "box-shadow:0 8px 24px rgba(0,0,0,.55);font:14px/1.35 system-ui,sans-serif;color:#dbdee1}",
                ".riftcord-search-head{font-size:11px;font-weight:700;letter-spacing:.4px;",
                "text-transform:uppercase;color:#949ba4;padding:4px 8px 6px}",
                ".riftcord-search-item{display:block;width:100%;text-align:left;background:none;",
                "border:0;border-radius:4px;color:#dbdee1;font:14px/1.35 system-ui,sans-serif;",
                "padding:6px 8px;cursor:pointer}",
                ".riftcord-search-item:hover{background:#5865f2;color:#fff}"
            ].join("")
        );

        const name = () => String(ctx.option("customEngineName", "") || "").trim();
        const url = () => String(ctx.option("customEngineURL", "") || "").trim();

        /** Every engine the panel may offer, custom one last. */
        const engines = () => {
            const list = { ...ENGINES };
            if (name() && url()) list[name()] = url();
            return list;
        };

        const onContextMenu = event => {
            const selection = window.getSelection ? String(window.getSelection()) : "";
            const text = selection.trim();
            if (!text) return; // No selection: leave Discord's own menu alone.
            if (event.target && event.target.closest && event.target.closest("#" + PANEL_ID)) return;

            const all = engines();
            const choice = String(ctx.option("replacementEngine", OFF) || OFF);

            let items;
            if (choice === OFF) {
                items = Object.keys(all).map(engine => ({
                    label: engine,
                    url: all[engine] + encodeURIComponent(text)
                }));
            } else if (choice === CUSTOM) {
                if (!name() || !url()) return; // Nothing configured: do nothing.
                items = [{ label: "Search with " + name(), url: all[name()] + encodeURIComponent(text) }];
            } else if (all[choice]) {
                items = [{ label: "Search with " + choice, url: all[choice] + encodeURIComponent(text) }];
            } else {
                return;
            }

            event.preventDefault();
            event.stopPropagation();
            showPanel(ctx, choice === OFF ? "Search Text" : "Search", items, event.clientX, event.clientY);
        };

        document.addEventListener("contextmenu", onContextMenu, true);

        return () => {
            document.removeEventListener("contextmenu", onContextMenu, true);
            closePanel();
            ctx.removeCss("replaceGoogleSearch");
        };
    }
};
