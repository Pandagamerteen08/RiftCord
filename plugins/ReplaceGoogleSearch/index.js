"use strict";
// Port of Vencord's ReplaceGoogleSearch plugin (GPL-3.0-or-later).
//
// Vencord swaps the "Search Google" item inside Discord's message context menu.
// RiftCord cannot add items to Discord's menus, so a right-click with text
// selected opens a small RiftCord panel with the same engines. The settings
// keys are Vencord's, so an imported settings.json keeps working:
//   customEngineName, customEngineURL, replacementEngine
// A plugin never opens a page on its own; the user presses an item.
//
// RiftCord extras that Vencord does not have:
//   keepOpen   - keep the panel open after a search (default off)
//   panelWidth - panel width in pixels, 140 to 420 (default 180)
//   Shift+click on an item copies its search link to the clipboard instead of
//   opening the browser.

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

let panelCleanup = null;

function closePanel() {
    if (panelCleanup) {
        const cleanup = panelCleanup;
        panelCleanup = null;
        cleanup();
    }
    const old = document.getElementById(PANEL_ID);
    if (old) old.remove();
}

/** Copy text to the clipboard. Returns false when the browser says no. */
function copyText(text) {
    try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text);
            return true;
        }
    } catch {
        // The caller logs it.
    }
    return false;
}

/** Open a URL in the user's browser, never inside Discord. */
function openInBrowser(url) {
    window.open(url, "_blank", "noopener,noreferrer");
}

/**
 * Draw a small panel at the mouse. items: [{ label, url }].
 * The panel closes on a click outside it or on Escape.
 */
function showPanel(ctx, title, items, x, y, options = {}) {
    closePanel();

    const box = document.createElement("div");
    box.id = PANEL_ID;
    box.className = "riftcord-search-panel";
    box.style.minWidth = (options.width || 180) + "px";

    const head = document.createElement("div");
    head.className = "riftcord-search-head";
    head.textContent = title;
    box.appendChild(head);

    for (const item of items) {
        const row = document.createElement("button");
        row.type = "button";
        row.className = "riftcord-search-item";
        row.textContent = item.label;
        row.addEventListener("click", event => {
            if (event.shiftKey) {
                // RiftCord extra: Shift+click copies the link instead of opening it.
                if (copyText(item.url)) ctx.log("replaceGoogleSearch: copied", item.url);
                else ctx.log("replaceGoogleSearch: clipboard refused, link is", item.url);
            } else {
                openInBrowser(item.url);
            }
            if (!options.keepOpen) closePanel();
        });
        box.appendChild(row);
    }

    document.body.appendChild(box);

    // Keep the panel on screen.
    const rect = box.getBoundingClientRect();
    box.style.left = Math.max(6, Math.min(x, window.innerWidth - rect.width - 6)) + "px";
    box.style.top = Math.max(6, Math.min(y, window.innerHeight - rect.height - 6)) + "px";

    const away = event => {
        if (!box.contains(event.target)) closePanel();
    };
    const escape = event => {
        if (event.key === "Escape") closePanel();
    };
    panelCleanup = () => {
        document.removeEventListener("mousedown", away, true);
        document.removeEventListener("keydown", escape, true);
    };
    setTimeout(() => {
        if (document.getElementById(PANEL_ID) !== box) return;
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

            const width = Math.max(140, Math.min(420, Number(ctx.option("panelWidth", 180)) || 180));
            const keepOpen = !!ctx.option("keepOpen", false);
            showPanel(ctx, choice === OFF ? "Search Text" : "Search", items, event.clientX, event.clientY, {
                width,
                keepOpen
            });
        };

        document.addEventListener("contextmenu", onContextMenu, true);

        return () => {
            document.removeEventListener("contextmenu", onContextMenu, true);
            closePanel();
            ctx.removeCss("replaceGoogleSearch");
        };
    }
};
