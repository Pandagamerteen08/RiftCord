"use strict";
/*
 * Port of Vencord's ClearURLs plugin (GPL-3.0-or-later).
 * This file is GPL-3.0-or-later too.
 *
 * Vencord filters the message text just before it is sent. RiftCord patches
 * Discord's message actions and cleans the text there, then sends it on.
 * The rules come from the ClearURLs project and are cached on disk, so an
 * offline start still has rules from the last run.
 */

const RULES_URL = "https://raw.githubusercontent.com/ClearURLs/Rules/master/data.min.json";
const URL_PATTERN = /(https?:\/\/[^\s<]+[^<.,:;"'>)|\]\s])/g;

module.exports = {
    name: "clearURLs",
    displayName: "ClearURLs",
    description: "Removes tracking parameters from links before a message is sent or edited.",
    authors: ["adryd", "thororen", "Vencord contributors", "RiftCord"],

    start(ctx) {
        let rules = [];
        let stopped = false;
        const cacheFile = ctx.path.join(ctx.dataDir, "clearURLs", "rules.json");

        function buildRules(data) {
            const providers = (data && data.providers) || {};
            const built = [];
            for (const [name, provider] of Object.entries(providers)) {
                try {
                    built.push({
                        name,
                        urlPattern: new RegExp(provider.urlPattern, "i"),
                        rules: (provider.rules || []).map(rule => new RegExp(rule, "i")),
                        rawRules: (provider.rawRules || []).map(rule => new RegExp(rule, "i")),
                        exceptions: (provider.exceptions || []).map(rule => new RegExp(rule, "i"))
                    });
                } catch (error) {
                    ctx.log("clearURLs: bad provider", name, String(error));
                }
            }
            return built;
        }

        async function loadRules() {
            try {
                if (ctx.fs.existsSync(cacheFile)) {
                    rules = buildRules(JSON.parse(ctx.fs.readFileSync(cacheFile, "utf8")));
                    ctx.log("clearURLs rules from cache:", rules.length);
                }
            } catch (error) {
                ctx.log("clearURLs: cannot read the cache:", String(error));
            }

            try {
                const response = await fetch(RULES_URL);
                if (!response.ok) throw new Error("HTTP " + response.status);
                const data = await response.json();
                if (stopped) return;
                rules = buildRules(data);
                ctx.fs.mkdirSync(ctx.path.dirname(cacheFile), { recursive: true });
                ctx.fs.writeFileSync(cacheFile, JSON.stringify(data));
                ctx.log("clearURLs rules from network:", rules.length);
            } catch (error) {
                ctx.log("clearURLs: rule update failed, keeping", rules.length, "rules");
            }
        }

        /** Same logic as Vencord's replacer. */
        function replacer(match) {
            let url;
            try {
                url = new URL(match);
            } catch {
                return match;
            }
            if (url.searchParams.entries().next().done) return match;

            for (const provider of rules) {
                if (!provider.urlPattern.test(url.href)) continue;
                if (provider.exceptions.length && provider.exceptions.some(ex => ex.test(url.href))) {
                    continue;
                }

                const toDelete = [];
                url.searchParams.forEach((_, param) => {
                    if (provider.rules.some(rule => rule.test(param))) toDelete.push(param);
                });
                for (const param of toDelete) url.searchParams.delete(param);

                let cleaned = url.href;
                for (const raw of provider.rawRules) cleaned = cleaned.replace(raw, "");
                try {
                    url = new URL(cleaned);
                } catch {
                    // A raw rule broke the URL. Keep the last good one.
                }
            }

            return url.toString();
        }

        function cleanText(text) {
            if (typeof text !== "string" || !/https?:\/\//.test(text)) return text;
            return text.replace(URL_PATTERN, match => replacer(match));
        }

        function cleanMessage(message) {
            if (!message || typeof message.content !== "string") return;
            const cleaned = cleanText(message.content);
            if (cleaned !== message.content) message.content = cleaned;
        }

        const stopWaiting = ctx.waitFor(
            () =>
                ctx.webpack.find(
                    exports =>
                        exports &&
                        typeof exports.sendMessage === "function" &&
                        typeof exports.editMessage === "function"
                ),
            actions => {
                ctx.patch(actions, "sendMessage", {
                    before(args) {
                        cleanMessage(args[1]);
                    }
                });
                ctx.patch(actions, "editMessage", {
                    before(args) {
                        cleanMessage(args[2]);
                    }
                });
                ctx.log("clearURLs ready");
            },
            {
                interval: 250,
                onTimeout: () => ctx.log("clearURLs: message actions not found, plugin stays off")
            }
        );

        loadRules();

        return () => {
            stopped = true;
            stopWaiting();
            rules = [];
            ctx.removeCss("clearURLs");
        };
    }
};
