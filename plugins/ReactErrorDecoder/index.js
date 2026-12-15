"use strict";
/*
 * RiftCord port of Vencord's ReactErrorDecoder plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord rewrites the line that builds React's error link, so the real text
 * is shown in the error screen. RiftCord cannot rewrite Discord's code, so it
 * does the next best thing: it reads React's own error code list, and when
 * Discord prints "Minified React error #NNN" to the console it adds the plain
 * text after it. The same decoder is on `RiftCord.reactErrorDecoder(code, ...args)`.
 *
 * RiftCord extras: fetchCodes (false = use the saved list only and never touch
 * the network), plus showChip and chipSeconds: a small on-screen chip with the
 * decoded text that copies it when you click it.
 */

const CACHE_FOLDER = "reactErrorDecoder";

module.exports = {
    name: "reactErrorDecoder",
    displayName: "ReactErrorDecoder",
    description: "Turns a minified React error into the real error text in the console.",
    authors: ["Cyn", "maisymoe"],

    start(ctx) {
        const fetchCodes = ctx.option("fetchCodes", true) !== false;
        const showChip = !!ctx.option("showChip", false);
        const rawChipSeconds = Number(ctx.option("chipSeconds", 6));
        const chipMs = (Number.isFinite(rawChipSeconds) ? Math.min(30, Math.max(1, rawChipSeconds)) : 6) * 1000;
        let codes = null;
        let version = null;
        let originalError = null;
        let consolePatched = false;
        let chip = null;
        let chipTimer = null;

        ctx.css(
            "reactErrorDecoder",
            ".riftcord-red-chip{position:fixed;left:50%;top:14px;transform:translateX(-50%);" +
                "z-index:2147483000;max-width:70vw;padding:8px 12px;border-radius:6px;" +
                "border-left:3px solid #f23f43;background:#111214;color:#f2f3f5;" +
                "font:500 12px/1.35 system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.4);cursor:pointer}"
        );

        function hideChip() {
            if (chipTimer) {
                clearTimeout(chipTimer);
                chipTimer = null;
            }
            if (chip) {
                chip.remove();
                chip = null;
            }
        }

        /** RiftCord extra: show the decoded error on screen; click copies it. */
        function showErrorChip(text) {
            if (!showChip || typeof document === "undefined") return;
            hideChip();
            chip = document.createElement("div");
            chip.className = "riftcord-red-chip";
            chip.textContent = "React error: " + text + " (click to copy)";
            chip.title = "Click to copy the decoded error";
            chip.addEventListener("click", () => {
                try {
                    if (navigator.clipboard && navigator.clipboard.writeText) {
                        navigator.clipboard.writeText(text).then(
                            () => {
                                if (chip) chip.textContent = "Copied to clipboard";
                            },
                            () => ctx.log("reactErrorDecoder: clipboard refused")
                        );
                    }
                } catch (error) {
                    ctx.log("reactErrorDecoder: clipboard failed:", String(error));
                }
            });
            (document.body || document.documentElement).appendChild(chip);
            chipTimer = setTimeout(() => {
                chipTimer = null;
                if (chip) {
                    chip.remove();
                    chip = null;
                }
            }, chipMs);
        }

        const cacheFile = size => ctx.path.join(ctx.dataDir, CACHE_FOLDER, "codes-" + size + ".json");

        function readCache(size) {
            try {
                return JSON.parse(ctx.fs.readFileSync(cacheFile(size), "utf8"));
            } catch {
                return null;
            }
        }

        function writeCache(size, data) {
            try {
                const file = cacheFile(size);
                ctx.fs.mkdirSync(ctx.path.dirname(file), { recursive: true });
                ctx.fs.writeFileSync(file, JSON.stringify(data));
            } catch (error) {
                ctx.log("reactErrorDecoder: cannot cache the code list:", String(error));
            }
        }

        /** Fill the %s placeholders of a React code with the call arguments. */
        function decode(code, ...args) {
            if (!codes) return undefined;
            const text = codes[String(code)];
            if (!text) return undefined;
            let index = 0;
            return text.replace(/%s/g, () => {
                const value = args[index];
                index++;
                return value === undefined ? "" : String(value);
            });
        }

        function decodedFrom(args) {
            for (const arg of args) {
                if (typeof arg !== "string") continue;
                const found = /Minified React error #(\d+)/.exec(arg);
                if (!found) continue;
                const text = decode(Number(found[1]), ...args);
                if (text) return text;
            }
            return null;
        }

        function patchConsole() {
            if (consolePatched || typeof window === "undefined" || !window.console) return;
            originalError = window.console.error;
            if (typeof originalError !== "function") return;
            const previous = originalError;
            window.console.error = function riftcordConsoleError(...args) {
                try {
                    const text = decodedFrom(args);
                    if (text) {
                        args = [...args, "\n[reactErrorDecoder] React error " + text];
                        showErrorChip(text);
                    }
                } catch {
                    // Never let the decoder break logging.
                }
                return previous.apply(this, args);
            };
            consolePatched = true;
        }

        function unpatchConsole() {
            if (!consolePatched || !originalError) return;
            window.console.error = originalError;
            consolePatched = false;
            originalError = null;
        }

        async function loadCodes(reactVersion) {
            version = String(reactVersion || "");
            codes = readCache(version);
            if (codes) return;
            if (!fetchCodes) {
                ctx.log("reactErrorDecoder: no saved code list for React", version, "and fetchCodes is off");
                codes = null;
                return;
            }

            const url = "https://raw.githubusercontent.com/facebook/react/v" + version + "/scripts/error-codes/codes.json";
            try {
                const response = await fetch(url);
                if (!response.ok) throw new Error("HTTP " + response.status);
                codes = await response.json();
                writeCache(version, codes);
                ctx.log("reactErrorDecoder: loaded", Object.keys(codes).length, "codes for React", version);
            } catch (error) {
                ctx.log("reactErrorDecoder: cannot fetch the React code list:", String(error));
                codes = null;
            }
        }

        const stopLookup = ctx.waitFor(
            () => ctx.react(),
            react => {
                loadCodes(react.version).then(patchConsole);
            },
            { interval: 250, timeout: 30_000 }
        );

        // A code can be looked up by hand, for a build where the fetch worked
        // or a code pasted from a crash report.
        const api = {
            decode: (code, ...args) => decode(code, ...args),
            version: () => version,
            reload: () => (version ? loadCodes(version) : Promise.resolve())
        };
        window.RiftCord = window.RiftCord || {};
        window.RiftCord.reactErrorDecoder = api;

        return () => {
            stopLookup();
            unpatchConsole();
            hideChip();
            ctx.removeCss("reactErrorDecoder");
            if (window.RiftCord) delete window.RiftCord.reactErrorDecoder;
            codes = null;
        };
    }
};
