"use strict";
// RiftCord inside Discord's own settings.
//
// Discord has no public hook for extra settings pages, so this file reads the
// page structure: it finds the settings sidebar, places a "RiftCord" row at
// the top or at the bottom of the list (the user chooses), and draws the
// RiftCord page over the content area of the settings window.
//
// The page shows the same controls as the standalone settings window: one
// switch for every plugin and an "Options" block for every plugin option.

const ENTRY_ID = "riftcord-settings-entry";
const PAGE_ID = "riftcord-settings-page";
const STYLE_ID = "riftcord-settings-ui";

// Labels of the rows in Discord's user settings sidebar. The list is only a
// fallback finder for Discord builds without data-settings-sidebar-item.
const LABELS = new Set([
    "My Account", "Profiles", "Privacy & Safety", "Authorized Apps", "Sessions",
    "Connections", "Friend Requests", "Discord Nitro", "Nitro", "Subscriptions",
    "Gift Inventory", "Billing", "Appearance", "Accessibility", "Voice & Video",
    "Voice and Video", "Text & Images", "Notifications", "Keybinds", "Language",
    "Streamer Mode", "Advanced", "Activity Privacy", "Game Activity",
    "Registered Games", "Overlay", "App Settings", "Family Center", "Devices",
    "Account", "Data & Privacy", "Purchases", "Server Boost", "Hypesquad"
]);

const CSS = [
    "#" + ENTRY_ID + "{cursor:pointer;color:var(--text-normal,#dbdee1)}",
    "#" + ENTRY_ID + " .riftcord-entry-link{display:flex;align-items:center}",
    "#" + ENTRY_ID + ".riftcord-entry-active{background:var(--background-modifier-selected,rgba(255,255,255,.1))}",
    "#" + ENTRY_ID + ".riftcord-entry-active .riftcord-entry-link{background:transparent}",
    "#" + PAGE_ID + "{position:fixed;z-index:2147482500;overflow:auto;box-sizing:border-box;",
    "padding:28px 32px 40px;background:var(--background-primary,#313338);color:var(--text-normal,#dbdee1);",
    "font:400 14px/1.45 system-ui,'Segoe UI',sans-serif;border-radius:8px}",
    "#" + PAGE_ID + " *{box-sizing:border-box}",
    "#" + PAGE_ID + " .rc-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;",
    "padding-bottom:16px;border-bottom:1px solid var(--background-modifier-accent,rgba(255,255,255,.08))}",
    "#" + PAGE_ID + " h1{margin:0;font-size:20px;font-weight:700;color:var(--header-primary,#f2f3f5)}",
    "#" + PAGE_ID + " .rc-muted{color:var(--text-muted,#949ba4);font-size:12px}",
    "#" + PAGE_ID + " .rc-actions{display:flex;gap:8px;flex-shrink:0}",
    "#" + PAGE_ID + " button{background:var(--button-secondary-background,#4e5058);color:var(--header-primary,#fff);",
    "border:0;border-radius:4px;padding:7px 12px;font:inherit;font-size:13px;cursor:pointer}",
    "#" + PAGE_ID + " button:hover{background:var(--button-secondary-background-hover,#6d6f78)}",
    "#" + PAGE_ID + " .rc-position{display:flex;align-items:center;justify-content:space-between;gap:12px;",
    "margin:16px 0 0;padding:12px 14px;border-radius:8px;background:var(--background-secondary,#2b2d31)}",
    "#" + PAGE_ID + " select{background:var(--input-background,#1e1f22);color:var(--text-normal,#dbdee1);",
    "border:1px solid var(--background-modifier-accent,rgba(255,255,255,.1));border-radius:4px;padding:5px 8px;font:inherit}",
    "#" + PAGE_ID + " .rc-notice{margin-top:14px;padding:12px 14px;border-radius:8px;",
    "background:#3a2f12;border:1px solid #7a5c19}",
    "#" + PAGE_ID + " .rc-search{display:block;width:100%;margin:18px 0 12px;padding:8px 10px;border-radius:4px;",
    "background:var(--input-background,#1e1f22);color:var(--text-normal,#dbdee1);",
    "border:1px solid var(--background-modifier-accent,rgba(255,255,255,.1));font:inherit}",
    "#" + PAGE_ID + " .rc-list{display:flex;flex-direction:column;gap:8px}",
    "#" + PAGE_ID + " .rc-row{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;",
    "gap:10px 16px;padding:12px 14px;border-radius:8px;background:var(--background-secondary,#2b2d31)}",
    "#" + PAGE_ID + " .rc-info{flex:1 1 260px;min-width:0}",
    "#" + PAGE_ID + " .rc-name{font-weight:600;color:var(--header-primary,#f2f3f5)}",
    "#" + PAGE_ID + " .rc-desc{color:var(--text-muted,#949ba4);font-size:12px}",
    "#" + PAGE_ID + " .rc-switch{position:relative;width:40px;height:22px;flex:0 0 auto}",
    "#" + PAGE_ID + " .rc-switch input{opacity:0;width:0;height:0}",
    "#" + PAGE_ID + " .rc-switch span{position:absolute;inset:0;background:#4a4d55;border-radius:11px;",
    "cursor:pointer;transition:background .15s ease}",
    "#" + PAGE_ID + " .rc-switch span::after{content:'';position:absolute;top:3px;left:3px;width:16px;",
    "height:16px;border-radius:50%;background:#fff;transition:transform .15s ease}",
    "#" + PAGE_ID + " .rc-switch input:checked+span{background:var(--brand-500,#5865f2)}",
    "#" + PAGE_ID + " .rc-switch input:checked+span::after{transform:translateX(18px)}",
    "#" + PAGE_ID + " .rc-options{flex-basis:100%}",
    "#" + PAGE_ID + " summary{cursor:pointer;font-size:12px;color:var(--text-muted,#949ba4);user-select:none}",
    "#" + PAGE_ID + " .rc-options-body{display:grid;gap:6px;margin-top:8px;padding-left:2px}",
    "#" + PAGE_ID + " .rc-option{display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:12px}",
    "#" + PAGE_ID + " .rc-option input[type=text],#" + PAGE_ID + " .rc-option input[type=number]{",
    "width:170px;padding:4px 6px;border-radius:4px;background:var(--input-background,#1e1f22);",
    "color:var(--text-normal,#dbdee1);border:1px solid var(--background-modifier-accent,rgba(255,255,255,.1));font:inherit}",
    "#" + PAGE_ID + " input[type=checkbox]{width:16px;height:16px;accent-color:var(--brand-500,#5865f2)}"
].join("");

const CONTROL_TYPES = { switch: "checkbox", number: "number", text: "text" };

function textOf(el) {
    return (el && el.textContent ? el.textContent : "").replace(/\s+/g, " ").trim();
}

function isVisible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    const style = window.getComputedStyle ? window.getComputedStyle(el) : null;
    return !style || (style.visibility !== "hidden" && style.display !== "none");
}

function create(env) {
    const native = env.native;
    const log = env.log || (() => {});

    let state = null;
    let entry = null;
    let sidebar = null;
    let page = null;
    let listEl = null;
    let searchInput = null;
    let filterText = "";
    const openOptions = new Set();
    let tickTimer = null;

    function injectStyle() {
        if (document.getElementById(STYLE_ID)) return;
        const root = document.head || document.documentElement;
        if (!root) {
            setTimeout(injectStyle, 50);
            return;
        }
        const style = document.createElement("style");
        style.id = STYLE_ID;
        style.textContent = CSS;
        root.appendChild(style);
    }

    // --- Find Discord's settings sidebar ---------------------------------

    /**
     * Newer Discord puts the whole list in sections:
     *   ul.sublist > li.section > ul.sectionList > li[data-settings-sidebar-item]
     * Each row is marked with data-settings-sidebar-item.
     */
    function findMarkedSections() {
        const rows = Array.from(document.querySelectorAll("[data-settings-sidebar-item]")).filter(row => {
            if (row.closest("#" + PAGE_ID)) return false;
            return isVisible(row) && row.parentElement;
        });
        if (rows.length < 3) return null;

        const lists = new Map();
        for (const row of rows) {
            const list = row.parentElement;
            let group = lists.get(list);
            if (!group) {
                group = { container: list, items: [] };
                lists.set(list, group);
            }
            group.items.push(row);
        }
        const sections = Array.from(lists.values()).filter(group => group.items.length > 0);
        sections.sort((a, b) => {
            const pos = a.container.compareDocumentPosition(b.container);
            return pos & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
        });
        if (sections.length === 0) return null;
        return { sections };
    }

    /** Older Discord builds: find the list by the labels of its rows. */
    function findLabelledList() {
        const hits = [];
        const nodes = document.querySelectorAll("div, span, a, button, li, p");
        for (const el of nodes) {
            if (el.closest("#" + ENTRY_ID) || el.closest("#" + PAGE_ID)) continue;
            const text = textOf(el);
            if (!LABELS.has(text)) continue;
            if (!isVisible(el)) continue;
            let childHasLabel = false;
            for (const child of el.children) {
                if (LABELS.has(textOf(child))) {
                    childHasLabel = true;
                    break;
                }
            }
            if (childHasLabel) continue;
            hits.push(el);
        }
        if (hits.length < 4) return null;

        const groups = new Map();
        for (const hit of hits) {
            const label = textOf(hit);
            let el = hit;
            for (let depth = 0; depth < 6 && el && el !== document.body; depth++) {
                const parent = el.parentElement;
                if (!parent) break;
                let group = groups.get(parent);
                if (!group) {
                    group = { items: new Set(), labels: new Set() };
                    groups.set(parent, group);
                }
                group.items.add(el);
                group.labels.add(label);
                el = parent;
            }
        }

        let best = null;
        for (const [container, group] of groups) {
            if (group.labels.size < 4 || group.items.size < 4) continue;
            if (!isVisible(container)) continue;
            const rect = container.getBoundingClientRect();
            if (rect.width > 430 || rect.height < 140) continue;
            const area = rect.width * rect.height;
            if (
                !best ||
                group.labels.size > best.labels.size ||
                (group.labels.size === best.labels.size && area < best.area)
            ) {
                best = {
                    container,
                    items: Array.from(group.items).filter(item => item.parentElement === container),
                    labels: group.labels,
                    area
                };
            }
        }
        if (!best || best.items.length < 3) return null;
        return { sections: [{ container: best.container, items: best.items }] };
    }

    function findSidebar() {
        if (!document.body) return null;
        return findMarkedSections() || findLabelledList();
    }

    function makeEntry(sample) {
        const wrapperTag = sample.tagName || "LI";
        const wrapper = document.createElement(wrapperTag);
        if (typeof sample.className === "string" && sample.className) {
            wrapper.className = sample.className.replace(/\b(active|selected)\w*\b/gi, "").trim();
        }
        wrapper.id = ENTRY_ID;
        wrapper.removeAttribute("data-settings-sidebar-item");
        wrapper.removeAttribute("aria-selected");
        wrapper.removeAttribute("aria-current");
        wrapper.removeAttribute("data-list-item-id");

        // Copy the first child (the clickable row) for its layout classes.
        const sampleRow = sample.firstElementChild || sample;
        const row = document.createElement(sampleRow.tagName || "DIV");
        if (typeof sampleRow.className === "string" && sampleRow.className) {
            row.className = sampleRow.className.replace(/\b(active|selected)\w*\b/gi, "").trim();
        }
        row.classList.add("riftcord-entry-link");
        row.removeAttribute("data-list-item-id");
        row.removeAttribute("aria-selected");
        row.removeAttribute("aria-current");
        row.removeAttribute("aria-labelledby");
        row.setAttribute("role", "link");
        row.tabIndex = 0;

        // Copy the class of the text element, so the font matches.
        let leaf = null;
        for (const el of sampleRow.querySelectorAll("*")) {
            if (el.children.length === 0 && textOf(el)) {
                leaf = el;
                break;
            }
        }
        const label = document.createElement(leaf ? leaf.tagName : "SPAN");
        if (leaf && typeof leaf.className === "string" && leaf.className) {
            label.className = leaf.className;
        }
        label.textContent = "RiftCord";
        row.appendChild(label);
        wrapper.appendChild(row);
        return wrapper;
    }

    function ensureEntry() {
        const info = findSidebar();
        if (!info) {
            if (entry && entry.isConnected) entry.remove();
            if (sidebar || page) {
                sidebar = null;
                entry = null;
                closePage();
            }
            return false;
        }

        const position = state && state.store && state.store.settingsPosition === "bottom" ? "bottom" : "top";
        const sections = info.sections;
        const group = position === "bottom" ? sections[sections.length - 1] : sections[0];
        const list = group.container;
        sidebar = list;

        if (!entry || !entry.isConnected || entry.parentElement !== list) {
            entry = makeEntry(group.items[0]);
            entry.addEventListener("click", event => {
                event.preventDefault();
                event.stopPropagation();
                openPage();
            });
            entry.addEventListener("keydown", event => {
                if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    openPage();
                }
            });
        }

        if (position === "top") {
            if (list.firstElementChild !== entry) list.insertBefore(entry, list.firstElementChild);
        } else if (list.lastElementChild !== entry) {
            list.appendChild(entry);
        }
        return true;
    }

    // --- Page placement ---------------------------------------------------

    function placePage() {
        if (!page || !sidebar) return;
        const s = sidebar.getBoundingClientRect();
        let modal = sidebar.parentElement;
        while (modal && modal !== document.body) {
            const r = modal.getBoundingClientRect();
            if (r.width > s.width + 240 && r.height >= 340) break;
            modal = modal.parentElement;
        }

        let left = Math.max(0, s.right);
        let width = 520;
        let top = 60;
        let height = Math.min(760, window.innerHeight - 120);
        if (modal && modal !== document.body) {
            const r = modal.getBoundingClientRect();
            const contentLeft = Math.max(r.left + s.width, s.right);
            left = Math.max(0, contentLeft);
            top = Math.max(0, r.top);
            width = Math.max(240, r.right - contentLeft);
            height = Math.max(200, r.bottom - Math.max(0, r.top));
            if (width < 240) {
                left = Math.max(0, r.left + 220);
                width = Math.max(240, r.right - left);
            }
        }
        page.style.left = left + "px";
        page.style.top = top + "px";
        page.style.width = width + "px";
        page.style.height = height + "px";
    }

    function closePage() {
        if (page) {
            page.remove();
            page = null;
            listEl = null;
            searchInput = null;
        }
        if (entry) entry.classList.remove("riftcord-entry-active");
    }

    // --- Rendering --------------------------------------------------------

    function pluginLabel(plugin) {
        return plugin.displayName || plugin.name;
    }

    function pluginList() {
        const all = (state && Array.isArray(state.plugins) ? state.plugins : []).slice();
        all.sort((a, b) => pluginLabel(a).localeCompare(pluginLabel(b)));
        if (!filterText) return all;
        const needle = filterText.toLowerCase();
        return all.filter(plugin => {
            const hay = [pluginLabel(plugin), plugin.name, plugin.description || ""].join(" ").toLowerCase();
            return hay.includes(needle);
        });
    }

    function renderList() {
        if (!listEl) return;
        listEl.textContent = "";
        const plugins = pluginList();
        if (plugins.length === 0) {
            const empty = document.createElement("div");
            empty.className = "rc-muted";
            empty.textContent = filterText ? "No plugin matches that search." : "No plugins reported. Start Discord once.";
            listEl.appendChild(empty);
            return;
        }

        for (const plugin of plugins) {
            const row = document.createElement("div");
            row.className = "rc-row";

            const info = document.createElement("div");
            info.className = "rc-info";
            const name = document.createElement("div");
            name.className = "rc-name";
            name.textContent = pluginLabel(plugin);
            const desc = document.createElement("div");
            desc.className = "rc-desc";
            desc.textContent = plugin.description || "";
            info.append(name, desc);

            const entryStore = (state.store && state.store.plugins && state.store.plugins[plugin.name]) || {};
            const switchLabel = document.createElement("label");
            switchLabel.className = "rc-switch";
            const toggle = document.createElement("input");
            toggle.type = "checkbox";
            toggle.checked = !!entryStore.enabled;
            toggle.addEventListener("change", async () => {
                toggle.disabled = true;
                try {
                    if (native.setEnabled) await native.setEnabled(plugin.name, toggle.checked);
                    await reloadState();
                } finally {
                    toggle.disabled = false;
                }
            });
            const slider = document.createElement("span");
            switchLabel.append(toggle, slider);

            row.append(info, switchLabel);

            const defs = state.options && state.options[plugin.name];
            if (Array.isArray(defs) && defs.length > 0) {
                const details = document.createElement("details");
                details.className = "rc-options";
                details.open = openOptions.has(plugin.name);
                details.addEventListener("toggle", () => {
                    if (details.open) openOptions.add(plugin.name);
                    else openOptions.delete(plugin.name);
                });
                const summary = document.createElement("summary");
                summary.textContent = "Options (" + defs.length + ")";
                details.appendChild(summary);

                const body = document.createElement("div");
                body.className = "rc-options-body";
                for (const def of defs) {
                    const type = CONTROL_TYPES[def.type] ? def.type : "text";
                    const optionRow = document.createElement("label");
                    optionRow.className = "rc-option";
                    const title = document.createElement("span");
                    title.textContent = def.label || def.key;
                    const control = document.createElement("input");
                    control.type = CONTROL_TYPES[type];
                    const current = entryStore[def.key] !== undefined ? entryStore[def.key] : def.default;
                    if (type === "switch") control.checked = !!current;
                    else control.value = current === null || current === undefined ? "" : String(current);
                    control.addEventListener("change", async () => {
                        let value;
                        if (type === "switch") value = control.checked;
                        else if (type === "number") {
                            value = Number(control.value);
                            if (!Number.isFinite(value)) value = 0;
                        } else value = control.value;
                        if (state.store) {
                            state.store.plugins = state.store.plugins || {};
                            state.store.plugins[plugin.name] = {
                                ...(state.store.plugins[plugin.name] || {}),
                                [def.key]: value
                            };
                        }
                        if (native.setOption) await native.setOption(plugin.name, def.key, value);
                    });
                    optionRow.append(title, control);
                    body.appendChild(optionRow);
                }
                details.appendChild(body);
                row.appendChild(details);
            }

            listEl.appendChild(row);
        }
    }

    function renderPage() {
        if (!page) return;
        page.textContent = "";

        const head = document.createElement("div");
        head.className = "rc-head";
        const titleWrap = document.createElement("div");
        const h1 = document.createElement("h1");
        h1.textContent = "RiftCord";
        const version = document.createElement("div");
        version.className = "rc-muted";
        version.textContent = "Version " + ((state && state.version) || "0.1.0") + (state && state.safeMode ? " (safe mode)" : "");
        titleWrap.append(h1, version);

        const actions = document.createElement("div");
        actions.className = "rc-actions";
        const openData = document.createElement("button");
        openData.type = "button";
        openData.textContent = "Open data folder";
        openData.addEventListener("click", () => native.showDataFolder && native.showDataFolder());
        const reload = document.createElement("button");
        reload.type = "button";
        reload.textContent = "Reload Discord";
        reload.addEventListener("click", () => native.reload && native.reload("discord"));
        actions.append(openData, reload);
        head.append(titleWrap, actions);
        page.appendChild(head);

        if (state && state.safeMode) {
            const notice = document.createElement("div");
            notice.className = "rc-notice";
            notice.textContent = "Safe mode is on. Discord starts without plugins. Set safeMode to false in settings.json to turn plugins back on.";
            page.appendChild(notice);
        }

        const position = document.createElement("div");
        position.className = "rc-position";
        const positionText = document.createElement("div");
        const positionTitle = document.createElement("div");
        positionTitle.className = "rc-name";
        positionTitle.textContent = "RiftCord entry position";
        const positionHint = document.createElement("div");
        positionHint.className = "rc-desc";
        positionHint.textContent = "Choose where the RiftCord row sits in the Discord settings list.";
        positionText.append(positionTitle, positionHint);
        const select = document.createElement("select");
        for (const [value, label] of [["top", "Top of the list"], ["bottom", "Bottom of the list"]]) {
            const option = document.createElement("option");
            option.value = value;
            option.textContent = label;
            if (((state && state.store && state.store.settingsPosition) || "top") === value) option.selected = true;
            select.appendChild(option);
        }
        select.addEventListener("change", async () => {
            const value = select.value === "bottom" ? "bottom" : "top";
            if (state && state.store) state.store.settingsPosition = value;
            if (native.setSetting) await native.setSetting("settingsPosition", value);
            ensureEntry();
        });
        position.append(positionText, select);
        page.appendChild(position);

        searchInput = document.createElement("input");
        searchInput.className = "rc-search";
        searchInput.type = "search";
        searchInput.placeholder = "Search plugins";
        searchInput.value = filterText;
        searchInput.addEventListener("input", () => {
            filterText = searchInput.value.trim();
            renderList();
        });
        page.appendChild(searchInput);

        listEl = document.createElement("div");
        listEl.className = "rc-list";
        page.appendChild(listEl);
        renderList();
    }

    // --- State ------------------------------------------------------------

    function reloadState() {
        if (!native || !native.panelState) return Promise.resolve(null);
        return native
            .panelState()
            .then(next => {
                state = next;
                if (page) renderPage();
                ensureEntry();
                return state;
            })
            .catch(error => {
                log("settings-ui: cannot read state:", String(error));
                return null;
            });
    }

    function markActive() {
        if (entry) entry.classList.add("riftcord-entry-active");
    }

    function openPage() {
        if (!ensureEntry()) return false;
        if (!page || !page.isConnected) {
            page = document.createElement("div");
            page.id = PAGE_ID;
            document.body.appendChild(page);
        }
        placePage();
        renderPage();
        markActive();
        return true;
    }

    function open() {
        if (findSidebar()) {
            ensureEntry();
            openPage();
            return true;
        }
        // Open Discord's settings with the gear button in the user panel.
        const gear =
            document.querySelector('[aria-label="User Settings"]') ||
            document.querySelector('[aria-label="Settings"]') ||
            document.querySelector('[aria-label="User settings"]');
        if (gear && typeof gear.click === "function") gear.click();

        let tries = 0;
        const wait = () => {
            tries++;
            if (findSidebar()) {
                ensureEntry();
                openPage();
            } else if (tries < 24) {
                setTimeout(wait, 150);
            } else if (native && native.openSettings) {
                native.openSettings();
            }
        };
        setTimeout(wait, 200);
        return true;
    }

    // --- Lifecycle ----------------------------------------------------------

    injectStyle();
    reloadState();

    if (native && native.onSettingsChanged) {
        native.onSettingsChanged(next => {
            if (!next) return;
            if (state) state.store = next;
            else {
                reloadState();
                return;
            }
            if (page) renderPage();
            ensureEntry();
        });
    }

    const onMouseDown = event => {
        if (!page) return;
        if (page.contains(event.target)) return;
        if (entry && entry.contains(event.target)) return;
        closePage();
    };
    const onResize = () => placePage();
    document.addEventListener("mousedown", onMouseDown, true);
    window.addEventListener("resize", onResize);

    tickTimer = setInterval(() => {
        ensureEntry();
        if (page) placePage();
    }, 500);

    return {
        open,
        closePage,
        stop() {
            clearInterval(tickTimer);
            document.removeEventListener("mousedown", onMouseDown, true);
            window.removeEventListener("resize", onResize);
            closePage();
            if (entry) entry.remove();
            const style = document.getElementById(STYLE_ID);
            if (style) style.remove();
        }
    };
}

module.exports = { create };
