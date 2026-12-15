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
 */

const ARGUMENT = /{{(.+?)}}/g;

function tags(ctx) {
    const list = ctx.option("tagsList", {});
    return list && typeof list === "object" ? list : {};
}

function findTag(ctx, name) {
    const list = tags(ctx);
    const key = Object.keys(list).find(item => item.toLowerCase() === name.toLowerCase());
    return key ? list[key] : null;
}

/**
 * Fill {{name}} and {{name=default}} placeholders.
 * Bare placeholders take the next word from the rest of the line.
 */
function fill(text, rest) {
    let index = 0;
    const words = String(rest || "").split(/\s+/).filter(Boolean);

    return String(text || "")
        .replace(ARGUMENT, (full, value) => {
            const [rawName, rawDefault] = String(value).split("=").map(part => part.trim());
            if (!rawName) return full;
            const word = words[index++];
            if (word !== undefined) return word;
            if (rawDefault !== undefined) return rawDefault;
            return full;
        })
        .replaceAll("\\n", "\n");
}

module.exports = {
    name: "customCommands",
    displayName: "CustomCommands",
    description: "Turns /tag messages into saved text. Supports {{arguments}}.",
    authors: ["Vendicated", "Luna", "RiftCord"],

    start(ctx) {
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

                            const tag = findTag(ctx, match[1]);
                            if (!tag || typeof tag.message !== "string") return original(...args);

                            const content = fill(tag.message, match[2]);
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
            ctx.log("customCommands off");
        };
    }
};
