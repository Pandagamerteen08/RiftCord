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
//
// RiftCord extras: caseSensitiveStrings, trimResult, maxMessageLength and
// historySize options, and RiftCord.textReplace.history() / .last() / .count().

// Vencord's own channel for sharing rules. Rules are not applied there.
const RULES_CHANNEL = "1102784112584040479";

function escapeRegExp(text) {
    return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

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
function applyRules(content, stringRules, regexRules, options = {}) {
    if (typeof content !== "string" || content.length === 0) return content;

    const caseSensitive = options.caseSensitiveStrings !== false;

    for (const rule of stringRules) {
        if (!rule || !rule.find) continue;
        if (rule.onlyIfIncludes && !content.includes(rule.onlyIfIncludes)) continue;
        const replacement = String(rule.replace == null ? "" : rule.replace).replaceAll("\\n", "\n");
        const padded = ` ${content} `;
        if (caseSensitive) {
            content = padded.replaceAll(rule.find, replacement);
        } else {
            content = padded.replace(new RegExp(escapeRegExp(String(rule.find)), "gi"), () => replacement);
        }
        content = content.replace(/^\s|\s$/g, "");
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

    return options.trimResult === false ? content : content.trim();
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

        const ruleOptions = () => ({
            caseSensitiveStrings: ctx.option("caseSensitiveStrings", true) !== false,
            trimResult: ctx.option("trimResult", true) !== false
        });
        const maxLength = () => Math.max(0, Number(ctx.option("maxMessageLength", 0)) || 0);
        const historySize = () => Math.max(0, Math.min(100, Number(ctx.option("historySize", 10)) || 0));

        const history = [];
        let rewrittenCount = 0;
        let overLimitWarned = false;

        const apply = text => applyRules(String(text), list("stringRules"), list("regexRules"), ruleOptions());

        const rewrite = (channelId, message) => {
            if (!message || typeof message.content !== "string") return;
            if (channelId === RULES_CHANNEL) return;
            const before = message.content;
            const after = apply(before);
            if (after === before) return;

            const limit = maxLength();
            if (limit > 0 && after.length > limit) {
                if (!overLimitWarned) {
                    overLimitWarned = true;
                    ctx.log(
                        "textReplace: rewritten text is " + after.length + " characters, over maxMessageLength " +
                            limit + "; message left unchanged"
                    );
                }
                return;
            }

            message.content = after;
            rewrittenCount++;

            const size = historySize();
            if (size > 0) {
                history.push({ at: new Date().toISOString(), channelId, before, after });
                while (history.length > size) history.shift();
            }
        };

        // A console helper, so a rule can be tested without sending a message.
        const root = window.RiftCord || (window.RiftCord = {});
        root.textReplace = {
            apply,
            history: () => history.slice(),
            last: () => history[history.length - 1] || null,
            count: () => rewrittenCount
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
