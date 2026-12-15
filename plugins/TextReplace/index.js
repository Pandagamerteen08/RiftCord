"use strict";
// Port of Vencord's TextReplace (GPL-3.0-or-later).
//
// Vencord edits a message just before it is sent. RiftCord does the same thing
// one step later: it patches Discord's own send and edit functions and rewrites
// the text first.
//
// The rules live in settings.json, so an imported Vencord file works:
//   plugins.textReplace.stringRules = [{ find, replace, onlyIfIncludes, ... }]
//   plugins.textReplace.regexRules  = [{ find, replace, onlyIfIncludes, ... }]

// Vencord's own channel for sharing rules. Rules are not applied there.
const RULES_CHANNEL = "1102784112584040479";

function stringToRegex(text) {
    const match = String(text).match(/^(\/)?(.+?)(?:\/([gimsuyv]*))?$/);
    if (!match) return new RegExp(text);
    const flags = match[3]
        ? match[3]
              .split("")
              .filter((char, position, list) => list.indexOf(char) === position)
              .join("")
        : "g";
    return new RegExp(match[2], flags);
}

/** The same order Vencord uses: simple rules first, then regex rules. */
function applyRules(content, stringRules, regexRules) {
    if (typeof content !== "string" || content.length === 0) return content;

    for (const rule of stringRules) {
        if (!rule || !rule.find) continue;
        if (rule.onlyIfIncludes && !content.includes(rule.onlyIfIncludes)) continue;
        const replacement = String(rule.replace == null ? "" : rule.replace).replaceAll("\\n", "\n");
        content = ` ${content} `.replaceAll(rule.find, replacement).replace(/^\s|\s$/g, "");
    }

    for (const rule of regexRules) {
        if (!rule || !rule.find) continue;
        if (rule.onlyIfIncludes && !content.includes(rule.onlyIfIncludes)) continue;
        try {
            const replacement = String(rule.replace == null ? "" : rule.replace).replaceAll("\\n", "\n");
            content = content.replace(stringToRegex(rule.find), replacement);
        } catch (error) {
            console.error("[RiftCord] textReplace: invalid regex", rule.find, String(error));
        }
    }

    return content.trim();
}

module.exports = {
    name: "textReplace",
    displayName: "TextReplace",
    description: "Replaces text in your messages, with simple rules or regex rules from settings.json.",
    authors: ["AutumnVN", "TheKodeToad", "Vendicated", "RiftCord"],

    start(ctx) {
        const list = key => {
            const value = ctx.option(key, []);
            return Array.isArray(value) ? value.filter(rule => rule && typeof rule === "object") : [];
        };

        const rewrite = (channelId, message) => {
            if (!message || typeof message.content !== "string") return;
            if (channelId === RULES_CHANNEL) return;
            const before = message.content;
            const after = applyRules(before, list("stringRules"), list("regexRules"));
            if (after !== before) message.content = after;
        };

        // A console helper, so a rule can be tested without sending a message.
        const root = window.RiftCord || (window.RiftCord = {});
        root.textReplace = {
            apply: text => applyRules(String(text), list("stringRules"), list("regexRules"))
        };

        const cancel = ctx.waitFor(
            () => ctx.webpack.findByProps("sendMessage", "editMessage"),
            actions => {
                // sendMessage(channelId, message, ...)
                try {
                    ctx.patch(actions, "sendMessage", {
                        before(args) {
                            rewrite(args[0], args[1]);
                        }
                    });
                } catch (error) {
                    ctx.log("textReplace: cannot patch sendMessage:", String(error));
                }

                // editMessage(channelId, messageId, message)
                try {
                    ctx.patch(actions, "editMessage", {
                        before(args) {
                            rewrite(args[0], args[2]);
                        }
                    });
                } catch (error) {
                    ctx.log("textReplace: cannot patch editMessage:", String(error));
                }

                ctx.log("textReplace ready");
            },
            { interval: 250, onTimeout: () => ctx.log("textReplace: message actions not found, plugin stays off") }
        );

        return () => {
            cancel();
            delete root.textReplace;
        };
    }
};
