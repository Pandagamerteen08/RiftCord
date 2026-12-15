"use strict";
/*
 * RiftCord port of Vencord's GifProviderSwitcher plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord rewrites the GIF picker's fetch calls and draws its own provider
 * select. RiftCord cannot rewrite that code, so it patches the one function
 * the picker uses to ask for GIFs: Discord's RestAPI.get. A request for a GIF
 * list is answered from Tenor or Giphy instead, in the shape Discord expects.
 *
 * The API keys are the ones Vencord uses: Tenor's comes from the GBoard app,
 * Giphy's from the giphy.com website. They are public client keys, not yours.
 *
 * RiftCord extras (not in Vencord): answers are cached for cacheSeconds, the
 * list size is pageLimit, and if one provider fails and fallbackOnError is on,
 * the other provider is asked before the request is given up.
 */

const TENOR_KEY = "3Z0688EVWYKH";
const GIPHY_KEY = "Gc7131jiJuvI7IdN0HZ1D7nh0ow5BU6g";

const GIF_URL = /\/gifs\/(search|suggest|trending|trending-gifs)/;

function clampLimit(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return 50;
    return Math.min(50, Math.max(1, Math.round(number)));
}

function locale() {
    try {
        return (localStorage.getItem("locale") || navigator.language || "en-US").replace("_", "-");
    } catch {
        return "en-US";
    }
}

function queryOf(options) {
    const query = (options && options.query) || {};
    if (typeof query === "string") return query;
    return String(query.q || query.query || "");
}

async function tenorSearch(text, limit) {
    const params = new URLSearchParams({
        key: TENOR_KEY,
        locale: locale().replace("-", "_").toLowerCase(),
        limit: String(Math.min(limit, 50)),
        q: text
    });
    const response = await fetch("https://api.tenor.com/v1/search?" + params);
    if (!response.ok) throw new Error("Tenor answered " + response.status);
    const body = await response.json();
    return (body.results || []).map(item => {
        const media = (item.media && item.media[0]) || {};
        const pick = media.tinywebm || media.webm || media.gif || {};
        const gif = media.gif || pick;
        if (!pick.url || !gif.url) return null;
        return {
            id: item.id,
            title: item.title || item.h1_title || "GIF",
            url: item.itemurl || gif.url,
            gif_src: gif.url,
            src: pick.url,
            width: (pick.dims && pick.dims[0]) || 220,
            height: (pick.dims && pick.dims[1]) || 160,
            preview: pick.preview || gif.url
        };
    }).filter(Boolean);
}

async function tenorTrending(limit) {
    const params = new URLSearchParams({
        key: TENOR_KEY,
        locale: locale().replace("-", "_").toLowerCase(),
        limit: String(Math.min(limit, 50))
    });
    const response = await fetch("https://api.tenor.com/v1/trending?" + params);
    if (!response.ok) throw new Error("Tenor answered " + response.status);
    const body = await response.json();
    return (body.results || []).map(item => {
        const media = (item.media && item.media[0]) || {};
        const pick = media.tinywebm || media.webm || media.gif || {};
        const gif = media.gif || pick;
        if (!pick.url || !gif.url) return null;
        return {
            id: item.id,
            title: item.title || item.h1_title || "GIF",
            url: item.itemurl || gif.url,
            gif_src: gif.url,
            src: pick.url,
            width: (pick.dims && pick.dims[0]) || 220,
            height: (pick.dims && pick.dims[1]) || 160,
            preview: pick.preview || gif.url
        };
    }).filter(Boolean);
}

async function giphySearch(text, limit) {
    const params = new URLSearchParams({
        api_key: GIPHY_KEY,
        lang: locale().split("-")[0],
        limit: String(Math.min(limit, 50)),
        q: text
    });
    const response = await fetch("https://api.giphy.com/v1/gifs/search?" + params);
    if (!response.ok) throw new Error("Giphy answered " + response.status);
    const body = await response.json();
    return (body.data || []).map(item => {
        const images = item.images || {};
        const original = images.original || {};
        const fixed = images.fixed_height || {};
        const src = fixed.mp4 || original.mp4 || fixed.url;
        if (!original.url || !src) return null;
        return {
            id: item.id,
            title: item.title || "GIF",
            url: item.url,
            gif_src: original.url,
            src,
            width: Number(fixed.width) || 220,
            height: Number(fixed.height) || 160,
            preview: (images.fixed_height_still || {}).url || original.url
        };
    }).filter(Boolean);
}

module.exports = {
    name: "gifProviderSwitcher",
    displayName: "GifProviderSwitcher",
    description: "Answers the GIF picker with Tenor or Giphy instead of Klipy.",
    authors: ["Lunascape", "Vendicated and Vencord contributors", "RiftCord"],

    start(ctx) {
        const provider = () => String(ctx.option("provider", "tenor"));
        if (provider() === "klipy") {
            ctx.log("gifProviderSwitcher: provider is klipy, plugin does nothing");
            return;
        }

        const limit = clampLimit(ctx.option("pageLimit", 50));
        const cacheSeconds = Math.min(3600, Math.max(0, Number(ctx.option("cacheSeconds", 60)) || 0));
        const fallbackOnError = !!ctx.option("fallbackOnError", true);
        const cache = new Map();

        const other = name => (name === "giphy" ? "tenor" : "giphy");

        function fetchFrom(name, text, isTrending) {
            if (name === "giphy") return isTrending ? giphyTrending(limit) : giphySearch(text, limit);
            return isTrending ? tenorTrending(limit) : tenorSearch(text, limit);
        }

        function query(name, text, isTrending) {
            const key = name + "|" + (isTrending ? "#trending" : text);
            const hit = cache.get(key);
            if (hit && hit.expires > Date.now()) return Promise.resolve(hit.items);

            return fetchFrom(name, text, isTrending).then(
                items => {
                    if (cacheSeconds > 0) {
                        cache.set(key, { items, expires: Date.now() + cacheSeconds * 1000 });
                    }
                    return items;
                },
                error => {
                    if (!fallbackOnError) throw error;
                    const second = other(name);
                    ctx.log("gifProviderSwitcher:", name, "failed, trying", second);
                    return fetchFrom(second, text, isTrending);
                }
            );
        }

        ctx.waitFor(
            () => ctx.webpack.findByProps("get", "post", "put"),
            rest => {
                try {
                    ctx.patch(rest, "get", {
                        before(args) {
                            const options = args[0];
                            if (!options || typeof options.url !== "string") return;
                            if (!GIF_URL.test(options.url)) return;
                            if (provider() === "klipy") return;

                            const text = queryOf(options);
                            const wantsSuggest = /suggest/.test(options.url);
                            if (wantsSuggest && !text) return;

                            const isTrending = /trending/.test(options.url);
                            const name = provider();

                            const work = wantsSuggest
                                ? Promise.resolve({ suggestions: [] })
                                : query(name, text, isTrending);

                            return work
                                .then(items => {
                                    if (wantsSuggest) return { ok: true, status: 200, body: { terms: [] } };
                                    ctx.log(
                                        "gifProviderSwitcher:",
                                        items.length,
                                        "GIF(s) from",
                                        name,
                                        isTrending ? "trending" : "search"
                                    );
                                    return { ok: true, status: 200, body: { gifs: items } };
                                })
                                .catch(error => {
                                    ctx.log("gifProviderSwitcher: request failed:", String(error));
                                    return { ok: false, status: 502, body: { gifs: [] } };
                                });
                        }
                    });
                    ctx.log("gifProviderSwitcher ready, provider:", provider());
                } catch (error) {
                    ctx.log("gifProviderSwitcher: cannot patch RestAPI.get:", String(error));
                }
            },
            { onTimeout: () => ctx.log("gifProviderSwitcher: RestAPI not found, plugin stays off") }
        );

        // Trending lists use the same helper with no search text.
        async function giphyTrending(max) {
            const params = new URLSearchParams({
                api_key: GIPHY_KEY,
                lang: locale().split("-")[0],
                limit: String(clampLimit(max))
            });
            const response = await fetch("https://api.giphy.com/v1/gifs/trending?" + params);
            if (!response.ok) throw new Error("Giphy answered " + response.status);
            const body = await response.json();
            return (body.data || [])
                .map(item => {
                    const images = item.images || {};
                    const original = images.original || {};
                    const fixed = images.fixed_height || {};
                    const src = fixed.mp4 || original.mp4 || fixed.url;
                    if (!original.url || !src) return null;
                    return {
                        id: item.id,
                        title: item.title || "GIF",
                        url: item.url,
                        gif_src: original.url,
                        src,
                        width: Number(fixed.width) || 220,
                        height: Number(fixed.height) || 160,
                        preview: (images.fixed_height_still || {}).url || original.url
                    };
                })
                .filter(Boolean);
        }

        return () => {
            cache.clear();
        };
    }
};
