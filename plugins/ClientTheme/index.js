"use strict";
/*
 * RiftCord ClientTheme. Ported from Vencord's ClientTheme plugin
 * (src/plugins/clientTheme, GPL-3.0-or-later, by Nuckyz).
 *
 * Vencord recolours Discord by reading Discord's own CSS, then writing new
 * values for the --neutral-* colours from one hue, saturation and lightness.
 * This port does the same with plain DOM work, so it needs no Discord module.
 *
 * Option kept from Vencord: color (hex without the #, default 313338).
 *
 * Extra, not in Vencord: options hueShift, saturationBoost and
 * styleScrollbars, and the scrollbar/selection CSS that follows the theme.
 */

const DEFAULT_COLOR = "313338";
const VARS_ID = "clientTheme-vars";
const OVERRIDES_ID = "clientTheme-overrides";
const SCROLL_ID = "clientTheme-scrollbars";

/** Hex code to hue, saturation and lightness, as Vencord's colorUtils does. */
function hexToHSL(hexCode) {
    const r = parseInt(hexCode.substring(0, 2), 16) / 255;
    const g = parseInt(hexCode.substring(2, 4), 16) / 255;
    const b = parseInt(hexCode.substring(4, 6), 16) / 255;

    const cMax = Math.max(r, g, b);
    const cMin = Math.min(r, g, b);
    const delta = cMax - cMin;

    const lightness = (cMax + cMin) / 2;
    let hue = 0;
    let saturation = 0;

    if (delta !== 0) {
        saturation = delta / (1 - Math.abs(2 * lightness - 1));

        if (cMax === r) hue = ((g - b) / delta) % 6;
        else if (cMax === g) hue = (b - r) / delta + 2;
        else hue = (r - g) / delta + 4;

        hue *= 60;
        if (hue < 0) hue += 360;
    }

    return { hue, saturation: saturation * 100, lightness: lightness * 100 };
}

/** Accept "313338" and "#313338". */
function normalizeColor(value) {
    const text = String(value == null ? "" : value).trim().replace(/^#/, "");
    return /^[0-9a-fA-F]{6}$/.test(text) ? text.toLowerCase() : DEFAULT_COLOR;
}

/** Read Discord's own stylesheets, so the neutral lightness values are known. */
async function readDiscordStyles() {
    const links = Array.from(document.querySelectorAll('link[rel="stylesheet"]'));
    const texts = await Promise.all(
        links.map(async link => {
            if (!link.href) return "";
            try {
                const response = await fetch(link.href);
                return await response.text();
            } catch {
                return "";
            }
        })
    );

    let joined = texts.join("\n");
    if (!joined.includes("--neutral-")) {
        // Some builds inline the CSS instead of linking it.
        joined =
            joined +
            "\n" +
            Array.from(document.querySelectorAll("style"))
                .map(node => node.textContent || "")
                .join("\n");
    }
    return joined;
}

const NEUTRAL_REGEX = /(--neutral-\d{1,3}?-hsl):.+?([\d.]+?)%;/g;

function generateNewColorVars(lightnessByName, baseLightness) {
    if (baseLightness === undefined) return "";
    return Object.entries(lightnessByName)
        .map(([name, lightness]) => {
            const offset = lightness - baseLightness;
            const sign = offset >= 0 ? "+" : "-";
            return (
                name +
                ": var(--theme-h) var(--theme-s) calc(var(--theme-l) " +
                sign +
                " " +
                Math.abs(offset).toFixed(2) +
                "%);"
            );
        })
        .join("\n");
}

function buildOverrides(styles) {
    const lightnessByName = {};
    let match;
    NEUTRAL_REGEX.lastIndex = 0;
    while ((match = NEUTRAL_REGEX.exec(styles)) !== null) {
        lightnessByName[match[1]] = parseFloat(match[2]);
    }

    const lightBase = lightnessByName["--neutral-2-hsl"];
    const darkBase = lightnessByName["--neutral-69-hsl"];
    const light = generateNewColorVars(lightnessByName, lightBase);
    const dark = generateNewColorVars(lightnessByName, darkBase);

    if (!light && !dark) return "";
    return [light ? ".theme-light {\n" + light + "\n}" : "", dark ? ".theme-dark {\n" + dark + "\n}" : ""]
        .filter(Boolean)
        .join("\n\n");
}

module.exports = {
    name: "clientTheme",
    displayName: "ClientTheme",
    description: "The old Discord client theme experiment: picks every neutral colour from one colour.",
    authors: ["Nuckyz (Vencord)", "RiftCord"],

    start(ctx) {
        let appliedColor = null;
        let appliedSignature = null;
        let overridesReady = false;
        let stopped = false;

        const offset = (key, fallback) => {
            const value = Number(ctx.option(key, fallback));
            return Number.isFinite(value) ? value : fallback;
        };
        const hueShift = () => ((offset("hueShift", 0) % 360) + 360) % 360;
        const saturationBoost = () => offset("saturationBoost", 0);
        const styleScrollbars = () => !!ctx.option("styleScrollbars", false);
        const signature = () => [hueShift(), saturationBoost(), styleScrollbars()].join("|");

        const applyVars = color => {
            const { hue, saturation, lightness } = hexToHSL(color);
            const h = (hue + hueShift()) % 360;
            const s = Math.min(100, Math.max(0, saturation + saturationBoost()));
            ctx.css(
                VARS_ID,
                ":root {\n" +
                    "    --theme-h: " + h + ";\n" +
                    "    --theme-s: " + s + "%;\n" +
                    "    --theme-l: " + lightness + "%;\n" +
                    "}"
            );
            if (styleScrollbars()) {
                ctx.css(
                    SCROLL_ID,
                    [
                        "::-webkit-scrollbar-thumb{background:hsl(var(--theme-h) 12% 45%);border-radius:4px}",
                        "::-webkit-scrollbar-thumb:hover{background:hsl(var(--theme-h) 14% 52%)}",
                        "::selection{background:hsl(var(--theme-h) 60% 50%)}"
                    ].join("\n")
                );
            } else {
                ctx.removeCss(SCROLL_ID);
            }
        };

        const applyColor = color => {
            appliedColor = color;
            appliedSignature = signature();
            applyVars(color);
        };

        const buildOverridesOnce = async () => {
            const colorAtStart = appliedColor;
            try {
                const styles = await readDiscordStyles();
                if (stopped) return;
                const css = buildOverrides(styles);
                if (!css) {
                    ctx.log("clientTheme: Discord's neutral colours were not found, colour vars only");
                    return;
                }
                ctx.css(OVERRIDES_ID, css);
                overridesReady = true;
                ctx.log("clientTheme: overrides applied for", colorAtStart);
            } catch (error) {
                ctx.log("clientTheme: cannot read Discord styles:", String(error));
            }
        };

        applyColor(normalizeColor(ctx.option("color", DEFAULT_COLOR)));
        void buildOverridesOnce();

        // The settings window can change the colour or the offsets while Discord runs.
        const timer = setInterval(() => {
            const next = normalizeColor(ctx.option("color", DEFAULT_COLOR));
            const changedColor = next !== appliedColor;
            const changedOffsets = signature() !== appliedSignature;
            if (!changedColor && !changedOffsets) return;

            if (changedColor) ctx.log("clientTheme: colour changed to", next);
            else ctx.log("clientTheme: colour offsets changed");
            applyColor(next);
            if (!overridesReady) void buildOverridesOnce();
        }, 2000);

        return () => {
            stopped = true;
            clearInterval(timer);
            ctx.removeCss(VARS_ID);
            ctx.removeCss(OVERRIDES_ID);
            ctx.removeCss(SCROLL_ID);
        };
    }
};
