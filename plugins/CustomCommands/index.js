"use strict";
/*
 * RiftCord port of Vencord's CustomCommands plugin (the old MessageTags).
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord registers a real slash command for each tag. RiftCord has no command
 * registry yet, so a tag is used as a chat message: type /name and send, and
 * the tag text goes out in its place. Arguments work the same way as Vencord's
 * {{name}} placeholders, filled in order after the tag name.
 *
 * Tags live in settings.json under plugins.customCommands.tagsList, the same
 * place Vencord keeps them, so an imported file works.
 *
 * RiftCord extras: options caseInsensitive, keepPlaceholders and maxArguments,
 * and typing /tags lists your saved tags in a small panel instead of sending
 * the message.
 */

const ARGUMENT = /{{(.+?)}}/g;

function tags(ctx) {
    const list = ctx.option("tagsList", {});
    return list && typeof list === "object" ? list : {};
}

function findTag(ctx, name, ignoreCase) {
    const list = tags(ctx);
    const key = ignoreCase
        ? Object.keys(list).find(item => item.toLowerCase() === name.toLowerCase())
        : Object.keys(list).find(item => item === name);
    return key ? list[key] : null;
}

/**
 * Fill {{name}} and {{name=default}} placeholders.
 * Bare placeholders take the next word from the rest of the line.
 */
function fill(text, rest, keepPlaceholders, maxArguments) {
    let index = 0;
    const words = String(rest || "")
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, maxArguments);

    return String(text || "")
        .replace(ARGUMENT, (full, value) => {
            const [rawName, rawDefault] = String(value).split("=").map(part => part.trim());
            if (!rawName) return full;
            const word = words[index++];
            if (word !== undefined) return word;
            if (rawDefault !== undefined) return rawDefault;
            return keepPlaceholders ? full : "";
        })
        .replaceAll("\\n", "\n");
}

module.exports = {
    name: "customCommands",
    displayName: "CustomCommands",
    description: "Turns /tag messages into saved text. Supports {{arguments}}.",
    authors: ["Vendicated", "Luna", "RiftCord"],

    start(ctx) {
        const caseInsensitive = ctx.option("caseInsensitive", true) !== false;
        const keepPlaceholders = ctx.option("keepPlaceholders", true) !== false;
        const maxArguments = Math.max(1, Math.min(100, Number(ctx.option("maxArguments", 20)) || 20));

        let panel = null;

        function hidePanel() {
            if (panel) {
                panel.remove();
                panel = null;
            }
        }

        function showTagList() {
            hidePanel();
            const list = tags(ctx);
            const names = Object.keys(list).sort();

            panel = document.createElement("div");
            panel.id = "riftcord-customcommands-list";

            const title = document.createElement("div");
            title.className = "title";
            title.textContent = "Saved tags (" + names.length + ")";

            const body = document.createElement("div");
            body.className = "body";
            if (names.length === 0) {
                body.textContent = "No tags saved. Add them under customCommands.tagsList in settings.json.";
            }
            for (const name of names) {
                const entry = list[name] || {};
                const row = document.createElement("div");
                row.className = "row";
                const label = document.createElement("strong");
                label.textContent = "/" + name;
                const preview = document.createElement("span");
                const text = String(entry.message || "").replace(/\s+/g, " ").trim();
                preview.textContent = text.length > 80 ? text.slice(0, 80) + "..." : text;
                row.append(label, preview);
                body.appendChild(row);
            }

            const close = document.createElement("button");
            close.textContent = "Close";
            close.addEventListener("click", hidePanel);

            panel.append(title, body, close);
            document.body.appendChild(panel);
            ctx.log("customCommands: listed", names.length, "tags");
        }

        ctx.css(
            "customCommands",
            [
                "#riftcord-customcommands-list{position:fixed;left:50%;top:18%;transform:translateX(-50%);",
                "z-index:2147483000;width:min(520px,90vw);max-height:60vh;overflow:auto;",
                "background:#111214;border:1px solid #2b2d31;border-radius:8px;padding:12px;",
                "font:400 13px/18px system-ui,sans-serif;color:#dbdee1;box-shadow:0 8px 24px rgba(0,0,0,.45)}",
                "#riftcord-customcommands-list .title{font-weight:600;margin-bottom:8px}",
                "#riftcord-customcommands-list .row{display:flex;gap:8px;padding:3px 0;border-bottom:1px solid #232428}",
                "#riftcord-customcommands-list .row span{color:#949ba4;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
                "#riftcord-customcommands-list button{margin-top:10px;border:0;border-radius:4px;",
                "padding:6px 10px;background:#5865f2;color:#fff;cursor:pointer}"
            ].join("")
        );

        const onSend = ctx.waitFor(
            () => ctx.webpack.findByProps("sendMessage", "editMessage"),
            actions => {
                try {
                    ctx.patch(actions, "sendMessage", {
                        instead(args, original) {
                            const message = args[1];
                            if (!message || typeof message.content !== "string") {
                                return original(...args);
                            }

                            const text = message.content.trim();
                            const match = /^\/([a-zA-Z0-9_-]+)(?:\s+([\s\S]*))?$/.exec(text);
                            if (!match) return original(...args);

                            // RiftCord extra: /tags lists the saved tags locally.
                            if (!match[2] && match[1].toLowerCase() === "tags") {
                                showTagList();
                                return undefined;
                            }

                            const tag = findTag(ctx, match[1], caseInsensitive);
                            if (!tag || typeof tag.message !== "string") return original(...args);

                            const content = fill(tag.message, match[2], keepPlaceholders, maxArguments);
                            ctx.log("customCommands sent tag", tag.name);
                            const next = { ...message, content };
                            return original(args[0], next, ...args.slice(2));
                        }
                    });
                } catch (error) {
                    ctx.log("customCommands: cannot patch sendMessage:", String(error));
                }
            },
            { interval: 500 }
        );

        return () => {
            onSend();
            hidePanel();
            ctx.removeCss("customCommands");
            ctx.log("customCommands off");
        };
    }
};
