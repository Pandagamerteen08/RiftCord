"use strict";
// Port of Vencord's Unindent (GPL-3.0-or-later).
//
// Vencord trims the indentation of a code block twice: in the renderer and
// again when a message is sent or edited. RiftCord does the send and edit part,
// so what you post is already clean, and nothing has to be drawn differently.
//
// Extra options and behaviour (not in Vencord): tabSize, trimTrailingSpaces,
// logChanges, and RiftCord.unindent.preview(text) in DevTools.

/** Remove the smallest common indentation from every non-empty line. */
function unindent(text, tabSize = 4, trimTrailing = false) {
    // Discord turns tabs into spaces, but a bot can send tabs, so do it too.
    let str = String(text).replace(/\t/g, " ".repeat(tabSize));
    if (trimTrailing) str = str.replace(/[ \t]+$/gm, "");
    const indents = str.match(/^ *(?=\S)/gm);
    if (!indents || indents.length === 0) return str;

    let min = Infinity;
    for (const indent of indents) {
        if (indent.length < min) min = indent.length;
    }
    if (!isFinite(min) || min === 0) return str;

    return str.replace(new RegExp("^ {" + min + "}", "gm"), "");
}

/** Unindent the body of every fenced code block in a message. */
function unindentContent(content, tabSize = 4, trimTrailing = false) {
    if (typeof content !== "string" || !content.includes("```")) return content;
    return content.replace(/```(.|\n)*?```/g, block => {
        const lines = block.split("\n");
        if (lines.length < 2) return block; // An inline code span, not a block.

        let suffix = "";
        if (lines[lines.length - 1] === "```") suffix = lines.pop();
        return lines[0] + "\n" + unindent(lines.slice(1).join("\n"), tabSize, trimTrailing) + "\n" + suffix;
    });
}

module.exports = {
    name: "unindent",
    displayName: "Unindent",
    description: "Trims leading indentation from code blocks when you send or edit a message.",
    authors: ["Vendicated", "RiftCord"],

    start(ctx) {
        const tabSize = Math.max(1, Math.min(8, Math.round(Number(ctx.option("tabSize", 4)) || 4)));
        const trimTrailingSpaces = !!ctx.option("trimTrailingSpaces", false);
        const logChanges = !!ctx.option("logChanges", false);

        const fix = message => {
            if (!message || typeof message.content !== "string") return;
            const next = unindentContent(message.content, tabSize, trimTrailingSpaces);
            if (next !== message.content) {
                message.content = next;
                if (logChanges) ctx.log("unindent: trimmed a code block");
            }
        };

        const cancel = ctx.waitFor(
            () => ctx.webpack.findByProps("sendMessage", "editMessage"),
            actions => {
                try {
                    // sendMessage(channelId, message, ...)
                    ctx.patch(actions, "sendMessage", {
                        before(args) {
                            fix(args[1]);
                        }
                    });
                } catch (error) {
                    ctx.log("unindent: cannot patch sendMessage:", String(error));
                }

                try {
                    // editMessage(channelId, messageId, message)
                    ctx.patch(actions, "editMessage", {
                        before(args) {
                            fix(args[2]);
                        }
                    });
                } catch (error) {
                    ctx.log("unindent: cannot patch editMessage:", String(error));
                }

                ctx.log("unindent ready");
            },
            { interval: 250, onTimeout: () => ctx.log("unindent: message actions not found, plugin stays off") }
        );

        const preview = text => unindentContent(String(text), tabSize, trimTrailingSpaces);
        if (typeof window !== "undefined") {
            window.RiftCord = window.RiftCord || {};
            window.RiftCord.unindent = { preview, tabSize, trimTrailingSpaces };
        }

        return () => {
            cancel();
            if (typeof window !== "undefined" && window.RiftCord && window.RiftCord.unindent) {
                delete window.RiftCord.unindent;
            }
        };
    }
};
