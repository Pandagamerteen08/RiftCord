"use strict";
/*
 * RiftCord port of Vencord's LoadingQuotes (GPL-3.0-or-later).
 *
 * Vencord swaps the quote array that Discord uses on its loading screen. That
 * array lives inside Discord's bundled code, which RiftCord does not rewrite.
 * This port changes the drawn line instead: it finds the "Did you know" text
 * and replaces the quote with one from the pool below.
 *
 * Discord text: the loading screen line that starts with "Did you know".
 */

// Vencord's own preset quotes, from its quotes.txt (GPL-3.0-or-later).
// Lines that start with "#" are notes in that file and are left out.
const PRESET = [
    "Explode",
    "Read if cute",
    "Have a nice day!",
    "Starting Lightcord...",
    "Loading 0BDFDB.plugin.js...",
    "Installing BetterDiscord...",
    "h",
    "shhhhh did you know that you're my favourite user? But don't tell the others!!",
    "Today's video is sponsored by Raid Shadow Legends, one of the biggest mobile role-playing games of 2019 and it's totally free!",
    "Never gonna give you up, Never gonna let you down",
    "( ͡° ͜ʖ ͡°)",
    "(ﾉ◕ヮ◕)ﾉ*:･ﾟ✧",
    "You look so pretty today!",
    "Thinking of a funny quote...",
    "3.141592653589793",
    "meow",
    "Welcome, friend",
    "Trans Rights",
    "You're doing good today!",
    "Don't worry, it's nothing 9 cups of coffee couldn't solve!",
    "a light amount of tomfoolery is okay",
    "do you love?",
    "horror",
    "so eepy",
    "So without further ado, let's just jump right into it!",
    "Dying is absolutely safe",
    "hey you! you're cute :))",
    "heya ~",
    "Time is gone, space is insane. Here it comes, here again.",
    "sometimes it's okay to just guhhhhhhhhhhhhhh",
    "Welcome to nginx!"
];

const NO_QUOTES = "Did you really disable all loading quotes? What a buffoon you are...";
const LOADING = /^\s*did you know\b[\s:,-]*/i;

module.exports = {
    name: "loadingQuotes",
    displayName: "LoadingQuotes",
    description: "Replaces the quote on Discord's loading screen. Add your own with the additional quotes option.",
    authors: ["Vendicated", "KraXen72", "UlyssesZhan", "RiftCord"],

    start(ctx) {
        const replaceEvents = !!ctx.option("replaceEvents", true);
        const usePreset = !!ctx.option("enablePluginPresetQuotes", true);
        const keepDiscord = !!ctx.option("enableDiscordPresetQuotes", false);
        const extra = String(ctx.option("additionalQuotes", "") || "");
        const delimiter = String(ctx.option("additionalQuotesDelimiter", "|") || "|");

        const pool = [];
        if (usePreset) pool.push(...PRESET);
        for (const part of extra.split(delimiter)) {
            const quote = part.trim();
            if (quote) pool.push(quote);
        }

        // Nodes already given a quote, so a redraw does not reshuffle the line.
        const chosen = new WeakMap();
        let stopped = false;

        function pick() {
            if (pool.length === 0) return keepDiscord ? null : NO_QUOTES;
            return pool[Math.floor(Math.random() * pool.length)];
        }

        function handleTextNode(node) {
            if (stopped) return;
            const data = node.data;
            if (!data || data.length > 400) return;
            if (!LOADING.test(data)) return;

            const quote = chosen.get(node) || pick();
            if (quote === null) return;

            if (!chosen.has(node)) chosen.set(node, quote);

            // The event quotes come from Discord itself; without replaceEvents
            // they stay as they are.
            if (!replaceEvents && !LOADING.test(data)) return;

            const prefix = keepDiscord ? data.match(LOADING)[0] : "";
            node.data = prefix + quote;
        }

        function scan(root) {
            if (!root) return;
            const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
                acceptNode: node => {
                    const value = node.data;
                    if (!value || value.length > 400) return NodeFilter.FILTER_REJECT;
                    return LOADING.test(value) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
                }
            });
            let node = walker.nextNode();
            while (node) {
                handleTextNode(node);
                node = walker.nextNode();
            }
        }

        const observer = new MutationObserver(records => {
            for (const record of records) {
                if (record.type === "characterData") {
                    handleTextNode(record.target);
                } else {
                    for (const node of record.addedNodes) {
                        if (node.nodeType === 3) handleTextNode(node);
                        else if (node.nodeType === 1) scan(node);
                    }
                }
            }
        });

        ctx.css(
            "loadingQuotes",
            ".riftcord-loading-quote{font-style:italic}"
        );

        observer.observe(document.body || document.documentElement, {
            childList: true,
            subtree: true,
            characterData: true
        });

        // The splash can already be on screen when the plugin starts.
        scan(document.body || document.documentElement);

        ctx.log(
            "loadingQuotes ready,",
            pool.length,
            "quotes; Discord's own quotes",
            keepDiscord ? "kept" : "replaced"
        );

        return () => {
            stopped = true;
            observer.disconnect();
            ctx.removeCss("loadingQuotes");
        };
    }
};
