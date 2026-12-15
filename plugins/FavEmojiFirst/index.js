"use strict";
/*
 * RiftCord port of Vencord's FavoriteEmojiFirst plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord rewrites Discord's emoji autocomplete source so the favorite emoji
 * come first. RiftCord cannot rewrite source, so it patches the emoji search
 * itself: Discord's own search result array is put in order before Discord
 * draws it.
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

        /** Favorites first. The order inside each group does not change. */
        function sortFavorites(array) {
            const context = favoriteContext();
            if (!context || !Array.isArray(array) || array.length < 2) return array;

            const favorite = [];
            const other = [];
            for (const emoji of array) {
                (isFavorite(context, emoji) ? favorite : other).push(emoji);
            }
            if (favorite.length === 0) return array;
            return favorite.concat(other);
        }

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
    }
};
