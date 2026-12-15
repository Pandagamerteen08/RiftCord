"use strict";
/*
 * RiftCord port of Vencord's VencordToolbox plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord adds a titlebar button with a popout full of plugin shortcuts.
 * RiftCord keeps the idea: one button in the corner opens a small panel with
 * the actions a user needs often, plus the list of plugins that are on.
 *
 * The panel is made of plain page elements, so it works without Discord's
 * React components, and it is removed again when the plugin stops.
 *
 * RiftCord extras: panel width, the side the button sits on, a title you
 * choose, a filter box for the plugin list, and a short "Copied log path"
 * state on the copy button.
 */

const BUTTON_ID = "riftcord-toolbox-button";
const PANEL_ID = "riftcord-toolbox-panel";

module.exports = {
    name: "vencordToolbox",
    displayName: "VencordToolbox",
    description: "Adds a toolbox button with quick actions (settings, data folder, reload) and the list of plugins that are on.",
    authors: ["Vendicated", "AutumnVN", "RiftCord"],

    start(ctx) {
        const widthPx = clamp(Number(ctx.option("widthPx", 230)), 180, 360);
        const buttonSide = String(ctx.option("buttonSide", "left")) === "right" ? "right" : "left";
        const showFilter = !!ctx.option("showFilter", true);
        const titleText = String(ctx.option("titleText", "RiftCord toolbox") || "RiftCord toolbox");
        const showCopiedHint = !!ctx.option("showCopiedHint", true);

        let panel = null;
        const timers = new Set();
        let filter = "";

        function clamp(value, min, max) {
            if (!Number.isFinite(value)) return min;
            return Math.min(max, Math.max(min, value));
        }

        function enabledPlugins() {
            const file = ctx.path.join(ctx.dataDir, "settings", "settings.json");
            try {
                const store = JSON.parse(ctx.fs.readFileSync(file, "utf8"));
                const plugins = (store && store.plugins) || {};
                return Object.keys(plugins)
                    .filter(name => plugins[name] && plugins[name].enabled)
                    .sort();
            } catch (error) {
                ctx.log("vencordToolbox: cannot read settings.json:", String(error));
                return [];
            }
        }

        function action(label, onClick) {
            const row = document.createElement("button");
            row.className = "riftcord-toolbox-action";
            row.type = "button";
            row.textContent = label;
            row.addEventListener("click", onClick);
            return row;
        }

        function buildPanel() {
            const box = document.createElement("div");
            box.id = PANEL_ID;

            const title = document.createElement("div");
            title.className = "riftcord-toolbox-title";
            title.textContent = titleText;
            box.appendChild(title);

            const native = window.RiftCordNative;
            if (native) {
                box.appendChild(
                    action("RiftCord settings", () => {
                        if (typeof window.__riftcordOpenSettings === "function") {
                            window.__riftcordOpenSettings();
                        } else {
                            native.openSettings();
                        }
                    })
                );
                box.appendChild(action("Open data folder", () => native.showDataFolder()));
                box.appendChild(action("Reload Discord", () => native.reload("discord")));
            }

            const copyPath = action("Copy log path", () => {
                const target = ctx.path.join(ctx.dataDir, "logs", "riftcord.log");
                try {
                    if (navigator.clipboard) {
                        navigator.clipboard.writeText(target);
                    }
                    ctx.log("vencordToolbox: log path", target);
                    if (showCopiedHint) {
                        const old = copyPath.textContent;
                        copyPath.textContent = "Copied log path";
                        const id = setTimeout(() => {
                            timers.delete(id);
                            copyPath.textContent = old;
                        }, 1400);
                        timers.add(id);
                    }
                } catch (error) {
                    ctx.log("vencordToolbox: copy failed:", String(error));
                }
            });
            box.appendChild(copyPath);

            if (!!ctx.option("showPluginMenu", true)) {
                const plugins = enabledPlugins();
                const heading = document.createElement("div");
                heading.className = "riftcord-toolbox-heading";
                heading.textContent = plugins.length
                    ? "Plugins on (" + plugins.length + ")"
                    : "No plugin is on";
                box.appendChild(heading);

                const list = document.createElement("div");
                list.className = "riftcord-toolbox-list";
                const rows = [];
                for (const name of plugins) {
                    const row = document.createElement("span");
                    row.textContent = name;
                    rows.push(row);
                    list.appendChild(row);
                }

                box.appendChild(list);
                if (showFilter && plugins.length > 4) {
                    const search = document.createElement("input");
                    search.className = "riftcord-toolbox-filter";
                    search.type = "text";
                    search.placeholder = "Filter plugins";
                    search.value = filter;
                    const applyFilter = () => {
                        filter = search.value.trim().toLowerCase();
                        for (const row of rows) {
                            const hit = !filter || row.textContent.toLowerCase().includes(filter);
                            row.style.display = hit ? "" : "none";
                        }
                    };
                    search.addEventListener("input", applyFilter);
                    applyFilter();
                    box.insertBefore(search, list);
                }
            }

            return box;
        }

        function close() {
            if (!panel) return;
            panel.remove();
            panel = null;
        }

        function toggle(button) {
            if (panel) {
                close();
                return;
            }
            panel = buildPanel();
            const box = button.getBoundingClientRect();
            panel.style.left = Math.max(6, box.left) + "px";
            panel.style.bottom = Math.max(6, window.innerHeight - box.top + 6) + "px";
            panel.style.maxHeight = Math.max(160, box.top - 20) + "px";
            document.body.appendChild(panel);
        }

        function addButton() {
            if (document.getElementById(BUTTON_ID)) return;

            const button = document.createElement("div");
            button.id = BUTTON_ID;
            button.textContent = "\u2630";
            button.title = "RiftCord toolbox";
            button.setAttribute("role", "button");
            button.addEventListener("click", () => toggle(button));
            document.body.appendChild(button);

            ctx.css(
                "vencordToolbox",
                [
                    "#" + BUTTON_ID + "{position:fixed;" + buttonSide + ":36px;bottom:6px;z-index:2147483000;",
                    "width:26px;height:26px;border-radius:50%;display:flex;align-items:center;",
                    "justify-content:center;font:600 13px/1 system-ui,sans-serif;color:#fff;",
                    "background:#4e5058;opacity:.35;cursor:pointer;user-select:none;",
                    "transition:opacity .15s ease}",
                    "#" + BUTTON_ID + ":hover{opacity:1}",
                    "#" + PANEL_ID + "{position:fixed;z-index:2147483001;width:" + widthPx + "px;overflow:auto;",
                    "background:#1b1c20;border:1px solid #2b2d31;border-radius:8px;padding:8px;",
                    "box-shadow:0 8px 24px rgba(0,0,0,.4);font:400 12px/1.4 system-ui,sans-serif;",
                    "color:#dbdee1}",
                    ".riftcord-toolbox-title{font-weight:700;font-size:12px;color:#fff;margin:2px 4px 6px}",
                    ".riftcord-toolbox-action{display:block;width:100%;text-align:left;margin:2px 0;",
                    "padding:5px 6px;border:0;border-radius:4px;background:#232428;color:#dbdee1;",
                    "font:inherit;cursor:pointer}",
                    ".riftcord-toolbox-action:hover{background:#2b2d31}",
                    ".riftcord-toolbox-heading{margin:8px 4px 4px;font-weight:700;color:#b5bac1}",
                    ".riftcord-toolbox-filter{display:block;width:calc(100% - 8px);margin:0 4px 6px;",
                    "padding:4px 6px;border:1px solid #2b2d31;border-radius:4px;background:#111214;",
                    "color:#dbdee1;font:inherit}",
                    ".riftcord-toolbox-list{display:flex;flex-wrap:wrap;gap:3px;margin:0 4px 4px}",
                    ".riftcord-toolbox-list span{background:#232428;border-radius:3px;padding:1px 4px;",
                    "font-size:11px;color:#b5bac1}"
                ].join("")
            );
        }

        const onKey = event => {
            if (event.key === "Escape") close();
        };
        const onClickOutside = event => {
            if (!panel) return;
            const button = document.getElementById(BUTTON_ID);
            if (panel.contains(event.target) || (button && button.contains(event.target))) return;
            close();
        };

        addButton();
        document.addEventListener("keydown", onKey);
        document.addEventListener("mousedown", onClickOutside, true);

        return () => {
            document.removeEventListener("keydown", onKey);
            document.removeEventListener("mousedown", onClickOutside, true);
            for (const id of timers) clearTimeout(id);
            timers.clear();
            filter = "";
            close();
            const button = document.getElementById(BUTTON_ID);
            if (button) button.remove();
            ctx.removeCss("vencordToolbox");
        };
    }
};
