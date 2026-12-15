"use strict";
/*
 * RiftCord BetterFolders. Ported from Vencord's BetterFolders plugin
 * (src/plugins/betterFolders, GPL-3.0-or-later, by juby, AutumnVN and Nuckyz).
 *
 * Vencord builds a second server column out of React components. RiftCord
 * cannot replace a React component from outside, so this port keeps the folder
 * behaviour that runs through Discord's stores, and exposes the folder state as
 * attributes so a theme can build the visuals:
 *
 *   <html data-riftcord-folders="2">                  number of open folders
 *   <html data-riftcord-folder-sidebar="on|off">      sidebar option state
 *
 * Options kept from Vencord: sidebar, sidebarAnim, closeAllFolders,
 * closeAllHomeButton, closeOthers, closeServerFolder, forceOpen, keepIcons,
 * showFolderIcon.
 */

const TICK_MS = 500;

module.exports = {
    name: "betterFolders",
    displayName: "BetterFolders",
    description: "Folder improvements: close other folders, keep one open, open the folder of the server you pick.",
    authors: ["juby (Vencord)", "AutumnVN (Vencord)", "Nuckyz (Vencord)", "RiftCord"],

    start(ctx) {
        let stopped = false;
        let stores = null;
        let lastSelected = null;

        const safe = (fn, fallback) => {
            try {
                const value = fn();
                return value === undefined ? fallback : value;
            } catch {
                return fallback;
            }
        };

        ctx.waitFor(
            () => {
                const expanded = ctx.webpack.findByProps("getExpandedFolders");
                const sorted = ctx.webpack.findByProps("getGuildFolders");
                const utils = ctx.webpack.findByProps("toggleGuildFolderExpand");
                if (!expanded || !sorted || !utils) return null;
                const selected = ctx.webpack.findByProps("getSelectedGuildId");
                return { expanded, sorted, selected, utils };
            },
            value => {
                stores = value;
                ctx.log("betterFolders: Discord stores found");
            },
            {
                onTimeout: () => ctx.log("betterFolders: Discord stores not found, plugin idle")
            }
        );

        function expandedFolders() {
            return safe(() => stores.expanded.getExpandedFolders(), []) || [];
        }

        function toggle(folderId) {
            safe(() => stores.utils.toggleGuildFolderExpand(folderId), null);
        }

        function folderOf(guildId, folders) {
            for (const folder of folders) {
                if (!folder || !Array.isArray(folder.guildIds)) continue;
                if (folder.folderId === undefined || folder.folderId === null) continue;
                if (folder.guildIds.includes(guildId)) return folder;
            }
            return null;
        }

        function updateAttributes(expanded) {
            const root = document.documentElement;
            root.dataset.riftcordFolders = String(expanded.length);
            root.dataset.riftcordFolderSidebar = ctx.option("sidebar", true) ? "on" : "off";
        }

        const tick = () => {
            if (stopped || !stores) return;

            const folders = safe(() => stores.sorted.getGuildFolders(), []) || [];
            let expanded = expandedFolders();
            const selected = stores.selected
                ? safe(() => stores.selected.getSelectedGuildId(), null)
                : null;

            // Close other folders when one opens.
            if (ctx.option("closeOthers", false) && expanded.length > 1) {
                const keep = expanded[expanded.length - 1];
                for (const id of expanded) {
                    if (id === keep) continue;
                    toggle(id);
                }
                expanded = [keep];
            }

            if (selected && selected !== lastSelected) {
                const folder = folderOf(selected, folders);

                if (!folder) {
                    // Server that is in no folder: close every folder.
                    if (ctx.option("closeAllFolders", false)) {
                        for (const id of expanded) toggle(id);
                        expanded = [];
                    }
                } else {
                    const isOpen = expanded.includes(folder.folderId);

                    if (isOpen && ctx.option("closeServerFolder", false)) {
                        toggle(folder.folderId);
                        expanded = expanded.filter(id => id !== folder.folderId);
                    } else if (!isOpen && ctx.option("forceOpen", false)) {
                        toggle(folder.folderId);
                        expanded = expanded.concat(folder.folderId);
                    }
                }
            }

            lastSelected = selected;
            updateAttributes(expanded);
        };

        const timer = setInterval(tick, TICK_MS);
        tick();

        return () => {
            stopped = true;
            clearInterval(timer);
            // Leave Discord's own folder state alone; only our attributes go.
            delete document.documentElement.dataset.riftcordFolders;
            delete document.documentElement.dataset.riftcordFolderSidebar;
        };
    }
};
