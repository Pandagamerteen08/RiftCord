"use strict";
/*
 * Port of Vencord's BlurNSFW plugin (GPL-3.0-or-later).
 * This file is GPL-3.0-or-later too.
 *
 * Vencord rewrites Discord's message renderer to add a class to each message
 * in an NSFW channel. RiftCord has no source rewrite, so it puts the class on
 * the body while the selected channel is NSFW, and the CSS does the blur.
 * Only images and paused videos inside the chat match the rule.
 */

module.exports = {
    name: "blurNsfw",
    displayName: "BlurNsfw",
    description: "Blurs attachments in NSFW channels until you move the mouse over them.",
    authors: ["Vendicated and Vencord contributors", "RiftCord"],

    start(ctx) {
        let channels = null;
        let selected = null;
        let lastAmount = -1;

        const amount = () => {
            const value = Number(ctx.option("blurAmount", 10));
            return Number.isFinite(value) ? Math.max(0, value) : 10;
        };

        const ignoredIds = () =>
            String(ctx.option("ignoredChannels", "") || "")
                .split(/[\s,]+/)
                .filter(Boolean);

        function writeCss(pixels) {
            ctx.css(
                "blurNsfw",
                [
                    'body.riftcord-nsfw [class*="messagesWrapper"] [class*="imageContainer"],',
                    'body.riftcord-nsfw [class*="messagesWrapper"] [class*="wrapperPaused"]{',
                    "filter:blur(" + pixels + "px)!important;transition:filter .2s ease}",
                    'body.riftcord-nsfw [class*="messagesWrapper"] [class*="imageContainer"]:hover,',
                    'body.riftcord-nsfw [class*="messagesWrapper"] [class*="wrapperPaused"]:hover{',
                    "filter:blur(0)!important}"
                ].join("")
            );
        }

        /** Same rule as Vencord's shouldBlur. */
        function shouldBlur() {
            let id = null;
            try {
                id = selected ? selected.getChannelId() : null;
            } catch {
                id = null;
            }
            if (!id) return false;

            let channel = null;
            try {
                channel = channels ? channels.getChannel(id) : null;
            } catch {
                channel = null;
            }
            if (!channel || !channel.nsfw) return false;

            const ignored = ignoredIds();
            if (ignored.length === 0) return true;
            if (ignored.includes(channel.id)) return false;
            if (channel.parent_id && ignored.includes(channel.parent_id)) return false;
            return true;
        }

        function apply() {
            const on = shouldBlur();
            if (document.body) document.body.classList.toggle("riftcord-nsfw", on);
        }

        const stopWaiting = ctx.waitFor(
            () => {
                channels = ctx.webpack.findByProps("getChannel", "getChannels");
                selected = ctx.webpack.find(props => props && typeof props.getChannelId === "function");
                return channels && selected ? { channels, selected } : null;
            },
            () => {
                writeCss(amount());
                lastAmount = amount();
                apply();
                ctx.log("blurNsfw ready, blur", amount(), "px");
            },
            { interval: 250 }
        );

        // A light poll covers channel switches, a theme change of the option and
        // Discord re-rendering the chat. It never touches the DOM unless needed.
        const timer = setInterval(() => {
            const pixels = amount();
            if (pixels !== lastAmount) {
                lastAmount = pixels;
                writeCss(pixels);
            }
            apply();
        }, 1000);

        return () => {
            stopWaiting();
            clearInterval(timer);
            if (document.body) document.body.classList.remove("riftcord-nsfw");
            ctx.removeCss("blurNsfw");
        };
    }
};
