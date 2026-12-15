"use strict";
/*
 * RiftCord port of Vencord's BetterRoleDot plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord patches Discord's role dot component so a click on the dot copies
 * the role colour, and so the dot and coloured names can show together.
 *
 * RiftCord cannot rewrite that component. The dot is an SVG, and its path
 * shape is stable, so this port listens for a click on that shape instead and
 * copies the fill colour. The "both styles" option changes which element
 * Discord draws; that part is not possible without a component patch, so it is
 * read but not applied, and the log says so once.
 *
 * RiftCord extras (not in Vencord): right click a role dot to copy the role
 * name, the option `copyFormat` to copy `rgb(...)` instead of hex, and the
 * option `toastDurationMs` to choose how long the toast stays.
 */

const DOT_PATH_PREFIX = "M0 4C0 1.79086";

function toHex(colour) {
    if (!colour) return null;
    const text = String(colour).trim();
    if (text.startsWith("#")) return text.toUpperCase();

    const match = /^rgba?\(([^)]+)\)$/.exec(text);
    if (!match) return text;
    const parts = match[1].split(/[,\s/]+/).filter(Boolean).map(Number);
    if (parts.length < 3 || parts.some(Number.isNaN)) return text;

    return (
        "#" +
        parts
            .slice(0, 3)
            .map(value => Math.round(value).toString(16).padStart(2, "0"))
            .join("")
            .toUpperCase()
    );
}

/** Turn `#rrggbb` into the format the user asked for. */
function formatColour(hex, format) {
    if (format !== "rgb") return hex;
    const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
    if (!match) return hex;
    return `rgb(${parseInt(match[1], 16)}, ${parseInt(match[2], 16)}, ${parseInt(match[3], 16)})`;
}

/** The role dot is a 20x20 SVG with one known path. Find it from any node. */
function dotFromNode(node) {
    if (!node) return null;
    const svg = node.closest ? node.closest("svg") : null;
    if (!svg) return null;
    const path = svg.querySelector(`path[d^="${DOT_PATH_PREFIX}"]`);
    if (!path) return null;
    return { svg, path };
}

function roleNameFor(dot) {
    const holder = dot.svg.closest("[data-role-id], [id^='role-'], [aria-label]");
    if (!holder) return null;
    const label = holder.getAttribute("aria-label");
    if (label) return label.trim();
    const roleId = holder.dataset && holder.dataset.roleId;
    return roleId ? `role ${roleId}` : null;
}

module.exports = {
    name: "betterRoleDot",
    displayName: "BetterRoleDot",
    description: "Click a role dot to copy the role colour. Adds a short log line for the option it cannot apply.",
    authors: ["Vendicated and Vencord contributors", "RiftCord"],

    start(ctx) {
        const bothStyles = !!ctx.option("bothStyles", false);
        const copyInPopout = !!ctx.option("copyRoleColorInProfilePopout", false);
        // RiftCord extras.
        const copyFormat = () => String(ctx.option("copyFormat", "hex")).toLowerCase();
        const toastMs = () => Math.max(300, Number(ctx.option("toastDurationMs", 1200)) || 1200);

        if (bothStyles) {
            ctx.log("betterRoleDot: bothStyles needs a component patch, so it is not applied");
        }
        if (copyInPopout) {
            ctx.log("betterRoleDot: profile popout copy is included, because the dot click works everywhere");
        }

        let toast = null;
        const showToast = (text, x, y) => {
            if (toast) toast.remove();
            toast = document.createElement("div");
            toast.className = "riftcord-roledot-toast";
            toast.textContent = text;
            toast.style.left = `${x}px`;
            toast.style.top = `${y}px`;
            document.body.appendChild(toast);
            setTimeout(() => {
                if (toast) toast.remove();
                toast = null;
            }, toastMs());
        };

        const onClick = event => {
            if (!event.target || typeof event.target.closest !== "function") return;
            const dot = dotFromNode(event.target);
            if (!dot) return;

            const colour = dot.path.getAttribute("fill") || getComputedStyle(dot.path).fill;
            const hex = toHex(colour);
            if (!hex) return;

            const value = formatColour(hex, copyFormat());
            try {
                navigator.clipboard.writeText(value);
            } catch (error) {
                ctx.log("cannot copy the role colour:", String(error));
                return;
            }

            const name = roleNameFor(dot);
            ctx.log("copied role colour", value, name ? `for ${name}` : "");
            showToast(value, event.clientX + 8, event.clientY - 26);

            event.preventDefault();
            event.stopPropagation();
        };

        // RiftCord extra: right click a role dot copies the role name.
        const onContextMenu = event => {
            if (!event.target || typeof event.target.closest !== "function") return;
            const dot = dotFromNode(event.target);
            if (!dot) return;
            const name = roleNameFor(dot);
            if (!name) return;
            try {
                navigator.clipboard.writeText(name);
            } catch (error) {
                ctx.log("cannot copy the role name:", String(error));
                return;
            }
            ctx.log("copied role name", name);
            showToast(name, event.clientX + 8, event.clientY - 26);
            event.preventDefault();
            event.stopPropagation();
        };

        document.addEventListener("click", onClick, true);
        document.addEventListener("contextmenu", onContextMenu, true);

        ctx.css(
            "betterRoleDot",
            [
                "svg path[d^='M0 4C0 1.79086']{cursor:pointer}",
                ".riftcord-roledot-toast{position:fixed;z-index:2147483002;padding:3px 8px;border-radius:4px;",
                "background:#111214;border:1px solid #2b2d31;color:#dbdee1;",
                "font:12px/1.2 ui-monospace,monospace;pointer-events:none}"
            ].join("")
        );

        return () => {
            document.removeEventListener("click", onClick, true);
            document.removeEventListener("contextmenu", onContextMenu, true);
            if (toast) toast.remove();
            toast = null;
            ctx.removeCss("betterRoleDot");
        };
    }
};
