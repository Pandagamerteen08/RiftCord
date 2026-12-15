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
 */

const CACHE_FOLDER = "reactErrorDecoder";

module.exports = {
    name: "reactErrorDecoder",
    displayName: "ReactErrorDecoder",
    description: "Turns a minified React error into the real error text in the console.",
    authors: ["Cyn", "maisymoe"],

    start(ctx) {
        let codes = null;
        let version = null;
        let originalError = null;
        let consolePatched = false;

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
                    if (text) args = [...args, "\n[reactErrorDecoder] React error " + text];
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
            if (window.RiftCord) delete window.RiftCord.reactErrorDecoder;
            codes = null;
        };
    }
};
