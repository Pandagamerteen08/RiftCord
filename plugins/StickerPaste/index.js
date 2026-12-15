"use strict";
// Port of Vencord's stickerPaste (GPL-3.0-or-later).
//
// Vencord rewrites Discord's sticker picker so a picked sticker lands in the
// chat box. RiftCord cannot put a sticker object into Discord's editor, so the
// send is held instead: pick a sticker, see it, then press Send or Cancel.
// Nothing goes to the channel until you press Send.
//
// RiftCord extras: showName, previewSize, closeOnBackdrop and enterConfirms
// options, and Enter as a second way to confirm the send.

const ID = "riftcord-sticker-confirm";

module.exports = {
    name: "stickerPaste",
    displayName: "StickerPaste",
    description: "Asks before a sticker is sent, instead of sending it the moment you pick it.",
    authors: ["ImBanana", "RiftCord"],

    start(ctx) {
        let close = null;

        const previewSize = Math.max(64, Math.min(320, Math.round(Number(ctx.option("previewSize", 160)) || 160)));

        ctx.css(
            ID,
            [
                "#" + ID + "{position:fixed;inset:0;z-index:2147483001;display:flex;",
                "align-items:center;justify-content:center;background:rgba(0,0,0,.55)}",
                "#" + ID + " .box{background:#2b2d31;border-radius:10px;padding:16px;",
                "display:flex;flex-direction:column;gap:12px;align-items:center;",
                "font:400 14px/1.4 system-ui,sans-serif;color:#dbdee1;min-width:220px}",
                "#" + ID + " img{width:" + previewSize + "px;height:" + previewSize + "px;object-fit:contain}",
                "#" + ID + " .row{display:flex;gap:8px}",
                "#" + ID + " .hint{font-size:11px;color:#949ba4}",
                "#" + ID + " button{border:0;border-radius:4px;padding:8px 14px;cursor:pointer;",
                "font:500 14px system-ui,sans-serif;color:#fff;background:#4e5058}",
                "#" + ID + " button.send{background:#5865f2}"
            ].join("")
        );

        function stickerImage(sticker) {
            const known = sticker.url || sticker.image_url || (sticker.format_type === 4 ? null : null);
            if (known) return known;
            // Discord serves every sticker by id; png covers static and lottie.
            return "https://media.discordapp.net/stickers/" + sticker.id + ".png?size=160";
        }

        /** Show the sticker and wait for a decision. */
        function ask(sticker, onSend) {
            if (close) close();

            const overlay = document.createElement("div");
            overlay.id = ID;

            const box = document.createElement("div");
            box.className = "box";

            const image = document.createElement("img");
            image.src = stickerImage(sticker);
            image.alt = sticker.name || "sticker";

            const showName = ctx.option("showName", true) !== false;
            const label = document.createElement("div");
            label.textContent = showName && sticker.name ? "Send \"" + sticker.name + "\"?" : "Send this sticker?";

            const hint = document.createElement("div");
            hint.className = "hint";
            hint.textContent = "Enter = send, Esc = cancel";

            const row = document.createElement("div");
            row.className = "row";

            const send = document.createElement("button");
            send.className = "send";
            send.textContent = "Send";

            const cancel = document.createElement("button");
            cancel.textContent = "Cancel";

            row.append(send, cancel);
            box.append(image, label, hint, row);
            overlay.appendChild(box);
            (document.body || document.documentElement).appendChild(overlay);

            const onKey = event => {
                if (event.key === "Escape") {
                    event.preventDefault();
                    stop();
                } else if (event.key === "Enter" && ctx.option("enterConfirms", true) !== false) {
                    event.preventDefault();
                    send.click();
                }
            };

            function stop() {
                document.removeEventListener("keydown", onKey, true);
                overlay.remove();
                close = null;
            }

            send.addEventListener("click", () => {
                stop();
                onSend();
            });
            cancel.addEventListener("click", stop);
            overlay.addEventListener("click", event => {
                if (event.target !== overlay) return;
                if (ctx.option("closeOnBackdrop", true) !== false) stop();
            });
            document.addEventListener("keydown", onKey, true);

            close = stop;
        }

        const cancelWait = ctx.waitFor(
            () => ctx.webpack.findByProps("sendSticker", "sendMessage"),
            module => {
                try {
                    ctx.patch(module, "sendSticker", {
                        instead(args, original) {
                            const sticker = args.find(
                                value => value && typeof value === "object" && value.id && value.name
                            );
                            if (!sticker) return original(...args);

                            ask(sticker, () => {
                                try {
                                    original(...args);
                                    ctx.log("stickerPaste: sent", sticker.name || sticker.id);
                                } catch (error) {
                                    ctx.log("stickerPaste: send failed:", String(error));
                                }
                            });
                        }
                    });
                } catch (error) {
                    ctx.log("stickerPaste: cannot patch sendSticker:", String(error));
                }
            },
            { interval: 300, onTimeout: () => ctx.log("stickerPaste: sendSticker not found, plugin off") }
        );

        return () => {
            cancelWait();
            if (close) close();
            ctx.removeCss(ID);
        };
    }
};
