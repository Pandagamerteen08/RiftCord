"use strict";
/*
 * RiftCord port of Vencord's FavoriteEmojiFirst plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord rewrites Discord's emoji autocomplete source so the favorite emoji
 * come first. RiftCord cannot rewrite source, so it patches the emoji search
 * itself: Discord's own search result array is put in order before Discord
 * draws it.
 *
 * Extra, not in Vencord:
 *   * `alphabeticalFavorites` - sort the favorites by name among themselves
 *   * `maxFavorites` - move only the first N favorites (0 = all)
 *   * `logChanges` - log each search that was reordered
 *   * RiftCord.favEmojiFirst.stats() / .sort(list) - see and test the order
 */

module.exports = {
    name: "favEmojiFirst",
    displayName: "FavEmojiFirst",
    description: "Puts your favorite emoji first in the emoji autocomplete.",
    authors: ["Aria", "Vendicated", "RiftCord"],

    start(ctx) {
        let emojiStore = null;

        function favoriteContext() {
            try {
                return emojiStore.getDisambiguatedEmojiContext();
            } catch {
                return null;
            }
        }

        function isFavorite(context, emoji) {
            try {
                return !!context.isFavoriteEmojiWithoutFetchingLatest(emoji);
            } catch {
                return false;
            }
        }

        const alphabetical = () => !!ctx.option("alphabeticalFavorites", false);
        const logChanges = () => !!ctx.option("logChanges", false);
        const maxFavorites = () => {
            const value = Number(ctx.option("maxFavorites", 0));
            if (!Number.isFinite(value) || value <= 0) return 0;
            return Math.min(100, Math.floor(value));
        };

        const stats = { sorts: 0, moved: 0 };

        function nameOf(emoji) {
            const raw = emoji && (emoji.uniqueName || emoji.name || emoji.allNamesString || "");
            return String(raw).replace(/^:|:$/g, "").toLowerCase();
        }

        /** Favorites first. The order inside each group does not change. */
        function sortFavorites(array) {
            const context = favoriteContext();
            if (!context || !Array.isArray(array) || array.length < 2) return array;

            const favorite = [];
            for (const emoji of array) {
                if (isFavorite(context, emoji)) favorite.push(emoji);
            }
            if (favorite.length === 0) return array;

            const ordered = alphabetical()
                ? favorite.slice().sort((a, b) => nameOf(a).localeCompare(nameOf(b)))
                : favorite;
            const limit = maxFavorites();
            const promoted = limit > 0 ? ordered.slice(0, limit) : ordered;

            const promotedSet = new Set(promoted);
            const tail = [];
            for (const emoji of array) {
                if (!promotedSet.has(emoji)) tail.push(emoji);
            }

            stats.sorts++;
            stats.moved = promoted.length;
            if (logChanges()) {
                ctx.log("favEmojiFirst: moved", promoted.length, "of", favorite.length, "favorites forward");
            }
            return promoted.concat(tail);
        }

        // Extra: a small DevTools helper to see the counts and test a list.
        const helper = {
            stats: () => ({ sorts: stats.sorts, moved: stats.moved }),
            sort: list => sortFavorites(list)
        };
        window.RiftCord = window.RiftCord || {};
        window.RiftCord.favEmojiFirst = helper;

        ctx.waitFor(
            () => {
                const store = ctx.webpack.findByProps("getDisambiguatedEmojiContext");
                if (!store) return null;
                emojiStore = store;
                // Discord keeps searchEmojis on the emoji store in most builds,
                // and in the picker module in others. Try both.
                if (typeof store.searchEmojis === "function") return store;
                const picker = ctx.webpack.findByProps("searchEmojis");
                return picker && typeof picker.searchEmojis === "function" ? picker : null;
            },
            api => {
                ctx.patch(api, "searchEmojis", {
                    after(args, result) {
                        try {
                            const sorted = sortFavorites(result);
                            return sorted === result ? undefined : sorted;
                        } catch (error) {
                            ctx.log("favEmojiFirst sort failed:", String(error));
                            return undefined;
                        }
                    }
                });
                ctx.log("favEmojiFirst ready");
            },
            {
                interval: 500,
                onTimeout: () => ctx.log("favEmojiFirst: emoji autocomplete not found, plugin stays off")
            }
        );

        return () => {
            if (window.RiftCord && window.RiftCord.favEmojiFirst === helper) {
                delete window.RiftCord.favEmojiFirst;
            }
        };
    }
};
