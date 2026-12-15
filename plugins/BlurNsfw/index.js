"use strict";
/*
 * Port of Vencord's BlurNSFW plugin (GPL-3.0-or-later).
 * This file is GPL-3.0-or-later too.
 *
 * Vencord rewrites Discord's message renderer to add a class to each message
 * in an NSFW channel. RiftCord has no source rewrite, so it puts the class on
 * the body while the selected channel is NSFW, and the CSS does the blur.
 * Only images and paused videos inside the chat match the rule.
 *
 * RiftCord extras (not in Vencord):
 *   - revealMode: "hover" (blur clears under the mouse, as before) or "click"
 *     (the picture stays blurred until you click it, and a second click blurs
 *     it again).
 *   - blurVideos: set it to false to blur only pictures and leave paused
 *     videos clear.
 */

module.exports = {
    name: "blurNsfw",
    displayName: "BlurNsfw",
    description: "Blurs attachments in NSFW channels until you move the mouse over them.",
    authors: ["Vendicated and Vencord contributors", "RiftCord"],

    start(ctx) {
        let channels = null;
        let selected = null;
        let lastSettings = "";

        const amount = () => {
            const value = Number(ctx.option("blurAmount", 10));
            return Number.isFinite(value) ? Math.max(0, value) : 10;
        };

        const revealMode = () => {
            const value = String(ctx.option("revealMode", "hover") || "hover");
            return value === "click" ? "click" : "hover";
        };

        const blurVideos = () => ctx.option("blurVideos", true) !== false;

        const ignoredIds = () =>
            String(ctx.option("ignoredChannels", "") || "")
                .split(/[\s,]+/)
                .filter(Boolean);

        function writeCss(pixels) {
            const prefix = 'body.riftcord-nsfw [class*="messagesWrapper"] ';
            const items = ['[class*="imageContainer"]'];
            if (blurVideos()) items.push('[class*="wrapperPaused"]');

            const parts = [
                items.map(item => prefix + item).join(",") + "{",
                "filter:blur(" + pixels + "px)!important;transition:filter .2s ease}"
            ];

            if (revealMode() === "click") {
                parts.push(
                    'body.riftcord-nsfw.riftcord-nsfw-click [class*="messagesWrapper"] .riftcord-nsfw-shown{filter:blur(0)!important}'
                );
            } else {
                parts.push(
                    items.map(item => prefix + item + ":hover").join(",") + "{",
                    "filter:blur(0)!important}"
                );
            }

            ctx.css("blurNsfw", parts.join(""));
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
            if (!document.body) return;
            document.body.classList.toggle("riftcord-nsfw", shouldBlur());
            document.body.classList.toggle("riftcord-nsfw-click", revealMode() === "click");
        }

        // Extra: in click mode, a click on a blurred picture reveals it, and a
        // second click hides it again.
        const onRevealClick = event => {
            if (revealMode() !== "click") return;
            const target = event.target;
            if (!target || typeof target.closest !== "function") return;
            const holder = target.closest('[class*="imageContainer"], [class*="wrapperPaused"]');
            if (!holder) return;
            holder.classList.toggle("riftcord-nsfw-shown");
        };
        document.addEventListener("click", onRevealClick, true);

        const stopWaiting = ctx.waitFor(
            () => {
                channels = ctx.webpack.findByProps("getChannel", "getChannels");
                selected = ctx.webpack.find(props => props && typeof props.getChannelId === "function");
                return channels && selected ? { channels, selected } : null;
            },
            () => {
                lastSettings = JSON.stringify([amount(), revealMode(), blurVideos()]);
                writeCss(amount());
                apply();
                ctx.log("blurNsfw ready, blur", amount(), "px,", revealMode());
            },
            { interval: 250 }
        );

        // A light poll covers channel switches, a theme change of the option and
        // Discord re-rendering the chat. It never touches the DOM unless needed.
        const timer = setInterval(() => {
            const settingsKey = JSON.stringify([amount(), revealMode(), blurVideos()]);
            if (settingsKey !== lastSettings) {
                lastSettings = settingsKey;
                writeCss(amount());
            }
            apply();
        }, 1000);

        return () => {
            stopWaiting();
            clearInterval(timer);
            document.removeEventListener("click", onRevealClick, true);
            if (document.body) {
                document.body.classList.remove("riftcord-nsfw", "riftcord-nsfw-click");
            }
            for (const node of document.querySelectorAll(".riftcord-nsfw-shown")) {
                node.classList.remove("riftcord-nsfw-shown");
            }
            ctx.removeCss("blurNsfw");
        };
    }
};
