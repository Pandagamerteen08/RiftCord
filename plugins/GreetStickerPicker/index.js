"use strict";
/*
 * RiftCord port of Vencord's GreetStickerPicker plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord adds an onContextMenu to Discord's "Wave to say hi!" button, and
 * reads the welcome sticker list from Discord's own bundle. RiftCord cannot
 * patch the component, so it listens for a right click on that button, reads
 * the sticker list and the channel/message from the surrounding React props,
 * and then sends through Discord's own message actions.
 *
 * RiftCord extras (not in Vencord): a "Random sticker" button that greets with
 * any welcome sticker (randomButton), and a cap on how many are listed
 * (maxStickers, 0 = all).
 */

const MODES = ["Greet", "Message"];

function clampCount(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return 0;
    return Math.min(100, Math.max(0, Math.round(number)));
}

function fiberOf(node) {
    const key = Object.keys(node).find(
        name => name.startsWith("__reactFiber$") || name.startsWith("__reactInternalInstance$")
    );
    return key ? node[key] : null;
}

function isSticker(value) {
    return (
        value &&
        typeof value === "object" &&
        typeof value.id === "string" &&
        /^\d{15,25}$/.test(value.id) &&
        typeof value.description === "string"
    );
}

/** Walk up the React tree from one element and collect what we need. */
function scan(node) {
    const stickers = new Map();
    let channel = null;
    let message = null;

    let fiber = fiberOf(node);
    let depth = 0;
    while (fiber && depth < 40) {
        const props = fiber.memoizedProps;
        if (props && typeof props === "object") {
            if (!channel && props.channel && typeof props.channel.id === "string" && props.channel.type !== undefined) {
                channel = props.channel;
            }
            if (!message && props.message && typeof props.message.channel_id === "string") {
                message = props.message;
            }
            for (const value of Object.values(props)) {
                if (!Array.isArray(value) || value.length === 0) continue;
                if (!value.every(isSticker)) continue;
                for (const sticker of value) stickers.set(sticker.id, sticker);
            }
        }
        fiber = fiber.return;
        depth++;
    }

    return { stickers: [...stickers.values()], channel, message };
}

function welcomeButton(target) {
    if (!target || typeof target.closest !== "function") return null;
    const button = target.closest('button, [role="button"], [class*="welcome" i]');
    if (!button) return null;
    const text = (button.textContent || "").toLowerCase();
    return /wave/.test(text) ? button : null;
}

module.exports = {
    name: "greetStickerPicker",
    displayName: "GreetStickerPicker",
    description: "Right-click the wave button to greet with the sticker you pick, not the random one.",
    authors: ["Vendicated and Vencord contributors", "RiftCord"],

    start(ctx) {
        let menu = null;

        const randomButton = !!ctx.option("randomButton", true);
        const maxStickers = clampCount(ctx.option("maxStickers", 0));

        ctx.css(
            "greetStickerPicker",
            [
                ".riftcord-greet{position:fixed;z-index:2147483000;min-width:190px;max-width:260px;",
                "background:var(--background-floating,#111214);color:var(--text-normal,#dbdee1);",
                "border:1px solid var(--background-modifier-accent,#2b2d31);border-radius:6px;",
                "padding:6px;font:400 13px/18px system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.4)}",
                ".riftcord-greet h4{margin:2px 4px 6px;font-size:11px;letter-spacing:.4px;",
                "text-transform:uppercase;color:var(--text-muted,#949ba4)}",
                ".riftcord-greet button{display:block;width:100%;text-align:left;padding:5px 6px;",
                "border:0;border-radius:4px;background:transparent;color:inherit;font:inherit;cursor:pointer}",
                ".riftcord-greet button:hover{background:var(--background-modifier-hover,#35373c)}",
                ".riftcord-greet .on{color:#5865f2;font-weight:600}",
                ".riftcord-greet .note{color:var(--text-muted,#949ba4);font-size:12px;padding:4px 6px}"
            ].join("")
        );

        function close() {
            if (!menu) return;
            menu.remove();
            menu = null;
            document.removeEventListener("mousedown", outside, true);
            document.removeEventListener("keydown", onKey, true);
        }

        function outside(event) {
            if (menu && !menu.contains(event.target)) close();
        }

        function onKey(event) {
            if (event.key === "Escape") close();
        }

        function actions() {
            return (
                ctx.webpack.findByProps("_sendMessage", "sendMessage") ||
                ctx.webpack.findByProps("_sendMessage") ||
                null
            );
        }

        function replyOptions(channel, message) {
            const helper = ctx.webpack.findByProps("getSendMessageOptionsForReply");
            try {
                if (helper && channel && message) {
                    return helper.getSendMessageOptionsForReply({
                        channel,
                        message,
                        shouldMention: true,
                        showMentionToggle: true
                    });
                }
            } catch (error) {
                ctx.log("greetStickerPicker: reply options failed:", String(error));
            }
            return 0;
        }

        function greet(channel, message, ids, mode) {
            const api = actions();
            if (!api || !channel) {
                ctx.log("greetStickerPicker: Discord message actions not found, nothing sent");
                return;
            }

            const options = replyOptions(channel, message);

            try {
                if (mode === "Message" || ids.length > 1) {
                    api._sendMessage(
                        channel.id,
                        {
                            content: "",
                            tts: false,
                            invalidEmojis: [],
                            validNonShortcutEmojis: [],
                            stickerIds: ids
                        },
                        options
                    );
                } else if (typeof api.sendGreetMessage === "function") {
                    api.sendGreetMessage(channel.id, ids[0], options);
                } else {
                    api._sendMessage(
                        channel.id,
                        {
                            content: "",
                            tts: false,
                            invalidEmojis: [],
                            validNonShortcutEmojis: [],
                            stickerIds: ids
                        },
                        options
                    );
                }
                ctx.log("greetStickerPicker: greeted with", ids.length, "sticker(s) in", mode, "mode");
            } catch (error) {
                ctx.log("greetStickerPicker: send failed:", String(error));
            }
            close();
        }

        function open(event, found) {
            close();

            menu = document.createElement("div");
            menu.className = "riftcord-greet";
            menu.style.left = Math.min(event.clientX, window.innerWidth - 270) + "px";
            menu.style.top = Math.min(event.clientY, window.innerHeight - 260) + "px";

            const modeTitle = document.createElement("h4");
            modeTitle.textContent = "Greet mode";
            menu.appendChild(modeTitle);

            let mode = String(ctx.option("greetMode", "Greet"));
            for (const name of MODES) {
                const button = document.createElement("button");
                button.type = "button";
                button.textContent = name === "Greet" ? "Greet (Discord limits this)" : "Normal message (sticker)";
                if (name === mode) button.className = "on";
                button.addEventListener("click", () => {
                    mode = name;
                    for (const other of menu.querySelectorAll(".mode")) other.classList.remove("on");
                    button.classList.add("on");
                });
                button.classList.add("mode");
                menu.appendChild(button);
            }

            const stickerTitle = document.createElement("h4");
            stickerTitle.textContent = "Stickers";
            menu.appendChild(stickerTitle);

            if (found.stickers.length === 0) {
                const note = document.createElement("div");
                note.className = "note";
                note.textContent = "No welcome stickers found on this message.";
                menu.appendChild(note);
            }

            // RiftCord extra: one button that picks any welcome sticker at random.
            if (randomButton && found.stickers.length > 0) {
                const random = document.createElement("button");
                random.type = "button";
                random.textContent = "Random sticker";
                random.addEventListener("click", () => {
                    const pick = found.stickers[Math.floor(Math.random() * found.stickers.length)];
                    greet(found.channel, found.message, [pick.id], mode);
                });
                menu.appendChild(random);
            }

            const shown = maxStickers > 0 ? found.stickers.slice(0, maxStickers) : found.stickers;
            for (const sticker of shown) {
                const button = document.createElement("button");
                button.type = "button";
                button.textContent = String(sticker.description).split(" ").slice(0, 3).join(" ");
                button.addEventListener("click", () => {
                    greet(found.channel, found.message, [sticker.id], mode);
                });
                menu.appendChild(button);
            }

            if (maxStickers > 0 && found.stickers.length > maxStickers) {
                const note = document.createElement("div");
                note.className = "note";
                note.textContent = "and " + (found.stickers.length - maxStickers) + " more";
                menu.appendChild(note);
            }

            document.body.appendChild(menu);
            document.addEventListener("mousedown", outside, true);
            document.addEventListener("keydown", onKey, true);
        }

        const onContextMenu = event => {
            const button = welcomeButton(event.target);
            if (!button) return;

            const found = scan(button);
            if (!found.channel) {
                ctx.log("greetStickerPicker: channel not found in the props, menu not opened");
                return;
            }

            event.preventDefault();
            event.stopPropagation();
            open(event, found);
        };

        document.addEventListener("contextmenu", onContextMenu, true);

        return () => {
            document.removeEventListener("contextmenu", onContextMenu, true);
            close();
            ctx.removeCss("greetStickerPicker");
        };
    }
};
