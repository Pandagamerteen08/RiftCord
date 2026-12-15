"use strict";
/*
 * RiftCord port of Vencord's BetterSearch plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord teaches Discord's own search box extra filters, such as
 * includeNsfw:true or embedType:image, by rewriting the search parser.
 * RiftCord cannot rewrite that parser, so this port does the next best thing:
 * it watches Discord's search request, takes the extra filters out of the
 * typed text, and puts them in the request as real query parameters. The
 * filter names and values are the same ones Vencord uses.
 *
 * Discord's search endpoint is /guilds/<id>/messages/search. The extra
 * parameters are the ones the client already sends for its own filters, so
 * nothing is invented and no server rule is bent.
 *
 * RiftCord extras (not in Vencord): `allowedFilters` limits which filters
 * run (empty means all), `logMatches` logs the text that was searched for,
 * and `RiftCord.betterSearch.last()` / `.history()` show the last rewritten
 * searches.
 */

const FILTERS = {
    includeNsfw: "include_nsfw",
    repliedToMessageId: "replied_to_message_id",
    repliedToUserId: "replied_to_user_id",
    mentionsRoleId: "mentions_role_id",
    mentionEveryone: "mention_everyone",
    embedType: "embed_type",
    embedProvider: "embed_provider",
    commandId: "command_id",
    commandName: "command_name",
    slop: "slop"
};

const TOKEN = new RegExp(`(?:^|\\s)(${Object.keys(FILTERS).join("|")}):(\\S+)`, "gi");

function parseValue(raw) {
    const text = raw.trim();
    if (/^(true|false)$/i.test(text)) return text.toLowerCase() === "true";
    if (/^\d{1,10}$/.test(text)) return Number(text);
    return text;
}

/** Take the extra filters out of the text and return what is left plus params. */
function splitQuery(content) {
    const params = {};
    let count = 0;

    const rest = String(content || "").replace(TOKEN, (match, key, value) => {
        params[FILTERS[key]] = parseValue(value);
        count++;
        return "";
    });

    return { rest: rest.trim().replace(/\s{2,}/g, " "), params, count };
}

module.exports = {
    name: "betterSearch",
    displayName: "BetterSearch",
    description: "Adds search filters Vencord has, such as includeNsfw:true, embedType:image or mentionEveryone:true.",
    authors: ["Vendicated and Vencord contributors", "RiftCord"],

    start(ctx) {
        const filterNames = Object.keys(FILTERS);

        // RiftCord extras.
        const allowedFilters = () =>
            String(ctx.option("allowedFilters", "") || "")
                .split(/[\s,]+/)
                .filter(Boolean);
        const logMatches = () => !!ctx.option("logMatches", false);
        const history = [];
        const api = {
            last: () => history[history.length - 1] || null,
            history: () => history.slice()
        };
        const host = typeof window === "undefined" ? globalThis : window;
        const root = (host.RiftCord = host.RiftCord || {});
        root.betterSearch = api;

        const stop = ctx.waitFor(
            () => ctx.webpack.findByProps("get", "post", "put"),
            rest => {
                if (typeof rest.get !== "function") {
                    ctx.log("betterSearch: RestAPI.get is missing, plugin off");
                    return;
                }

                ctx.patch(rest, "get", {
                    before(args) {
                        const options = args[0];
                        if (!options || typeof options !== "object") return;
                        const url = String(options.url || "");
                        if (!url.includes("/messages/search")) return;

                        const query = options.query;
                        if (!query || typeof query.content !== "string") return;

                        const { rest: text, params: allParams, count } = splitQuery(query.content);
                        if (!count) return;

                        // The allowedFilters option limits which filters run.
                        const allow = allowedFilters();
                        const params = {};
                        for (const [key, value] of Object.entries(allParams)) {
                            if (allow.length === 0 || allow.some(name => FILTERS[name] === key)) {
                                params[key] = value;
                            }
                        }
                        if (Object.keys(params).length === 0) return;

                        options.query = { ...query, content: text, ...params };
                        history.push({ at: new Date().toISOString(), content: text, params });
                        if (history.length > 10) history.shift();
                        ctx.log("betterSearch: added", Object.keys(params).join(", "));
                        if (logMatches()) ctx.log("betterSearch: text was", JSON.stringify(text));
                    }
                });

                ctx.log("betterSearch ready. Filters:", filterNames.join(", "));
            },
            { interval: 250, onTimeout: () => ctx.log("betterSearch: RestAPI not found, plugin stays off") }
        );

        return () => {
            stop();
            if (root.betterSearch === api) delete root.betterSearch;
            history.length = 0;
        };
    }
};
