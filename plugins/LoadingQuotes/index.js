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
 *
 * RiftCord extras beyond Vencord:
 *  - `excludeQuotes` (empty): quotes to leave out, separated like additionalQuotes.
 *  - `shuffleBag` (true): no quote repeats until all have been shown once.
 *  - `clickToChange` (true): click the loading quote to get another one.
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
        const bannedRaw = String(ctx.option("excludeQuotes", "") || "");
        const useBag = !!ctx.option("shuffleBag", true);
        const clickToChange = !!ctx.option("clickToChange", true);

        const pool = [];
        if (usePreset) pool.push(...PRESET);
        for (const part of extra.split(delimiter)) {
            const quote = part.trim();
            if (quote) pool.push(quote);
        }
        // Leave out the quotes the user excluded.
        const banned = new Set(
            bannedRaw
                .split(delimiter)
                .map(part => part.trim())
                .filter(Boolean)
        );
        for (let i = pool.length - 1; i >= 0; i--) {
            if (banned.has(pool[i])) pool.splice(i, 1);
        }

        // Nodes already given a quote, so a redraw does not reshuffle the line.
        const chosen = new WeakMap();
        const prefixes = new WeakMap();
        const touched = new Set();
        let bag = [];
        let stopped = false;

        function pick() {
            if (pool.length === 0) return keepDiscord ? null : NO_QUOTES;
            if (!useBag) return pool[Math.floor(Math.random() * pool.length)];
            if (bag.length === 0) bag = pool.slice();
            return bag.splice(Math.floor(Math.random() * bag.length), 1)[0];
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
            prefixes.set(node, prefix);
            touched.add(node);
            node.data = prefix + quote;
        }

        /** Give a quote line that is already on screen a new quote. */
        function reroll(node) {
            const quote = pick();
            if (quote === null) return;
            chosen.set(node, quote);
            node.data = (prefixes.get(node) || "") + quote;
        }

        const onClick = event => {
            if (!clickToChange || stopped) return;
            const target = event.target;
            if (!target || typeof target.contains !== "function") return;
            for (const node of touched) {
                if (!node.parentNode) {
                    touched.delete(node);
                    continue;
                }
                if (target === node || target.contains(node)) {
                    reroll(node);
                    return;
                }
            }
        };
        if (clickToChange) document.addEventListener("click", onClick, true);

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
            if (clickToChange) document.removeEventListener("click", onClick, true);
            touched.clear();
            bag = [];
            ctx.removeCss("loadingQuotes");
        };
    }
};
