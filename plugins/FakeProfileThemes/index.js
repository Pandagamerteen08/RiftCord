"use strict";
/*
 * RiftCord port of Vencord's FakeProfileThemes plugin.
 * Vencord, GPL-3.0-or-later. Ported from Alyxia's Vendetta plugin.
 * This file is GPL-3.0-or-later.
 *
 * A profile theme is normally a Nitro perk. This plugin writes two colours
 * into invisible characters in your bio, and reads them back from anyone
 * else's bio who does the same. The colours are drawn by your own client, so
 * nothing is sent to Discord and nothing pretends the account has Nitro.
 *
 * Vencord patches the profile component. RiftCord cannot replace a React
 * component, so it adds "themeColors" to the profile object that Discord's
 * profile store returns. Discord's own theme code then paints the popout.
 */

const BASE = 0xe0000;
const MAX = 0xe007f;

// userId -> { bio, colors }
const cache = new Map();

/** Two numbers -> the invisible text to paste in a bio. */
function encode(primary, accent) {
    const hex = value => Number(value).toString(16).padStart(6, "0");
    const message = "[#" + hex(primary) + ",#" + hex(accent) + "]";
    let out = "";
    for (const character of message) {
        const code = character.codePointAt(0);
        if (code >= 0x20 && code <= 0x7f) {
            out += String.fromCodePoint(code + BASE);
        }
    }
    return " " + out;
}

/** Invisible text in a bio -> [primary, accent], or null. */
function decode(bio) {
    if (typeof bio !== "string" || bio.length === 0) return null;

    let ascii = "";
    for (const character of bio) {
        const code = character.codePointAt(0);
        if (code >= BASE && code <= MAX) {
            ascii += String.fromCodePoint(code - BASE);
        }
    }

    const match = /\[#([a-fA-F0-9]{1,6}),#([a-fA-F0-9]{1,6})\]/.exec(ascii);
    if (!match) return null;

    return [parseInt(match[1], 16), parseInt(match[2], 16)];
}

function colorsOf(profile) {
    if (!profile || typeof profile !== "object") return null;
    if (typeof profile.bio !== "string") return null;

    const userId = profile.userId;
    const known = cache.get(userId);
    if (known && known.bio === profile.bio) return known.colors;

    const colors = decode(profile.bio);
    cache.set(userId, { bio: profile.bio, colors });
    return colors;
}

module.exports = {
    name: "fakeProfileThemes",
    displayName: "FakeProfileThemes",
    description: "Gives profiles a two-colour theme from colours hidden in the bio. No Nitro needed.",
    authors: ["Vendicated", "Alyxia", "RiftCord"],

    start(ctx) {
        // Vencord's option: which colours win when a profile has both.
        const nitroFirst = () => !!ctx.option("nitroFirst", true);

        ctx.css(
            "fakeProfileThemes",
            [
                ".riftcord-fpt-note{font-size:11px;line-height:14px;color:#b5bac1;",
                "margin:4px 0 0 0;padding-left:2px}"
            ].join("")
        );

        const store = ctx.waitFor(
            () => ctx.webpack.findByProps("getUserProfile", "getUserProfiles"),
            profileStore => {
                try {
                    ctx.patch(profileStore, "getUserProfile", {
                        after(args, result) {
                            if (!result || typeof result !== "object") return;
                            try {
                                const colors = colorsOf(result);
                                if (!colors) return;

                                // A real Nitro theme wins if the user asked for that.
                                if (nitroFirst() && result.themeColors != null) return;

                                // Discord's profile theme reads this pair.
                                result.themeColors = colors;
                            } catch (error) {
                                ctx.log("fakeProfileThemes: cannot set colours:", String(error));
                            }
                        }
                    });
                    ctx.log("fakeProfileThemes: profile themes are on");
                } catch (error) {
                    ctx.log("fakeProfileThemes: cannot patch the profile store:", String(error));
                }
            },
            { interval: 500 }
        );

        // Without a settings window control, the way to make your own string is
        // a small helper in DevTools.
        const helper = {
            encode,
            decode,
            /** Put your colours on the clipboard, ready to paste in your bio. */
            copy(primary, accent) {
                const text = encode(parseInt(String(primary).replace("#", ""), 16), parseInt(String(accent).replace("#", ""), 16));
                try {
                    navigator.clipboard.writeText(text);
                    ctx.log("fakeProfileThemes: 3y3 copied, paste it in your bio");
                } catch (error) {
                    ctx.log("fakeProfileThemes: cannot copy:", String(error));
                }
                return text;
            },
            /** Text for two colours, printed so you can copy it by hand. */
            text(primary, accent) {
                const text = encode(parseInt(String(primary).replace("#", ""), 16), parseInt(String(accent).replace("#", ""), 16));
                console.log("[RiftCord] paste this in your bio:", JSON.stringify(text));
                return text;
            }
        };

        window.RiftCord = window.RiftCord || {};
        window.RiftCord.fakeProfileThemes = helper;
        ctx.log("fakeProfileThemes: run RiftCord.fakeProfileThemes.text(\"#ff0000\", \"#0000ff\") in DevTools to get your string");

        return () => {
            store();
            cache.clear();
            if (window.RiftCord && window.RiftCord.fakeProfileThemes === helper) {
                delete window.RiftCord.fakeProfileThemes;
            }
            ctx.removeCss("fakeProfileThemes");
        };
    }
};
