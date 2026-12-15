"use strict";
/*
 * RiftCord port of Vencord's OverrideForumDefaults.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord rewrites the channel methods getDefaultLayout() and
 * getDefaultSortOrder() with a regular expression. RiftCord cannot rewrite
 * source, but those two methods can be replaced on the object that holds
 * them: the channel class prototype, or the channel store. A channel that
 * picks its own view still wins, because Discord asks the store first.
 *
 * RiftCord extras (not in Vencord): `strictRange` keeps a bad setting value
 * inside the layout and sort values Discord knows, `logPatched` controls the
 * log line, and window.RiftCord.overrideForumDefaults shows what is in use.
 */

module.exports = {
    name: "overrideForumDefaults",
    displayName: "OverrideForumDefaults",
    description: "Sets the default forum layout and sort order. A channel can still change its own view.",
    authors: ["Inbestigator"],

    start(ctx) {
        const strictRange = () => !!ctx.option("strictRange", true);
        const logPatched = () => !!ctx.option("logPatched", true);

        // 1 = List, 2 = Gallery.
        const layout = () => {
            const value = Number(ctx.option("defaultLayout", 1));
            if (!strictRange()) return value;
            return value === 2 ? 2 : 1;
        };
        // 0 = Recently Active, 1 = Date Posted.
        const sortOrder = () => {
            const value = Number(ctx.option("defaultSortOrder", 0));
            if (!strictRange()) return value;
            return value === 1 ? 1 : 0;
        };

        let patched = 0;

        function patchPair(target, label) {
            if (!target) return;
            let done = false;
            try {
                ctx.patch(target, "getDefaultLayout", { instead: () => layout() });
                done = true;
            } catch {
                // Not a function here. Try the next name.
            }
            try {
                ctx.patch(target, "getDefaultSortOrder", { instead: () => sortOrder() });
                done = true;
            } catch {
                // Not a function here.
            }
            if (done) {
                patched++;
                if (logPatched()) ctx.log("forum defaults patched on", label);
            }
        }

        const stop = ctx.waitFor(
            () => {
                const proto = ctx.webpack.find(
                    exports =>
                        exports &&
                        exports.prototype &&
                        typeof exports.prototype.getDefaultLayout === "function" &&
                        typeof exports.prototype.getDefaultSortOrder === "function"
                );
                const store = ctx.webpack.findByProps("getDefaultLayout", "getDefaultSortOrder");
                if (!proto && !store) return null;
                return { proto, store };
            },
            ({ proto, store }) => {
                patchPair(proto, "the channel class");
                if (store && store !== proto) patchPair(store, "the channel store");
                if (!patched) {
                    ctx.log("forum defaults: methods found but not patchable, plugin does nothing");
                }
            },
            {
                interval: 500,
                onTimeout: () => ctx.log("forum defaults: forum channel class not found, plugin stays off")
            }
        );

        // Console helper: what is in use right now. Removed again on stop.
        const helper = {
            layout: () => layout(),
            sortOrder: () => sortOrder()
        };
        window.RiftCord = window.RiftCord || {};
        window.RiftCord.overrideForumDefaults = helper;

        return () => {
            stop();
            if (window.RiftCord && window.RiftCord.overrideForumDefaults === helper) {
                delete window.RiftCord.overrideForumDefaults;
            }
        };
    }
};
