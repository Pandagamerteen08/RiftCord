"use strict";
/*
 * RiftCord port of Vencord's ValidUser plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord patches Discord's mention renderer so an uncached user mention is
 * fetched when you hover it, instead of staying "@unknown-user".
 *
 * RiftCord cannot replace that component. It listens for the hover on the
 * unknown mention, takes the user id from the DOM, fetches the user with
 * Discord's REST module, and puts the user into Discord's stores so the next
 * render knows the name.
 */

const MAX_QUEUE = 5;
const GAP_MS = 300;
const USER_URL = "/users/";

module.exports = {
    name: "validUser",
    displayName: "ValidUser",
    description: "Fetches an unknown mentioned user when you hover the mention, so the name appears.",
    authors: ["Vendicated", "Dolfies", "RiftCord"],

    start(ctx) {
        const done = new Set();
        const queue = [];
        let busy = false;
        let rest = null;
        let dispatcher = null;

        const stopWait = ctx.waitFor(
            () => ctx.webpack.findByProps("get", "post", "put"),
            module => {
                rest = module;
            },
            { interval: 500 }
        );

        function getDispatcher() {
            if (dispatcher) return dispatcher;
            dispatcher = ctx.webpack.findByProps("dispatch", "subscribe", "register") || null;
            return dispatcher;
        }

        function users() {
            return ctx.webpack.findByProps("getUser", "getCurrentUser") || null;
        }

        /** The id of an unknown mention, if Discord kept it in the page. */
        function mentionId(element) {
            const own = element.getAttribute("data-user-id") || element.getAttribute("data-mention-id");
            if (own && /^\d{5,}$/.test(own)) return own;

            const parent = element.parentElement;
            if (parent) {
                const near = parent.getAttribute("data-user-id") || parent.getAttribute("data-mention-id");
                if (near && /^\d{5,}$/.test(near)) return near;
            }
            return null;
        }

        function isUnknownMention(element) {
            const text = (element.textContent || "").trim();
            if (/^@unknown-user$/i.test(text)) return true;
            const className = typeof element.className === "string" ? element.className : "";
            return /unknownUserMention/i.test(className);
        }

        async function fetchUser(id) {
            if (!rest) rest = ctx.webpack.findByProps("get", "post", "put");
            if (!rest) {
                ctx.log("validUser: Discord's REST module is missing, plugin off");
                return;
            }
            if (done.has(id)) return;

            try {
                const response = await rest.get({ url: USER_URL + id });
                const user = response && (response.body || response);
                if (!user || !user.id) return;

                const flux = getDispatcher();
                if (flux) {
                    try {
                        flux.dispatch({ type: "USER_UPDATE", user });
                        // Vencord sends this so the profile is fetched again.
                        flux.dispatch({ type: "USER_PROFILE_FETCH_FAILURE", userId: id });
                    } catch (error) {
                        ctx.log("validUser: dispatch failed:", String(error));
                    }
                }

                const store = users();
                if (store && typeof store.getUser === "function" && !store.getUser(id)) {
                    ctx.log("validUser: Discord did not keep user", id, "yet");
                }

                done.add(id);
                ctx.log("validUser: loaded", user.username || id);
            } catch (error) {
                const status = error && error.status;
                if (status === 429) {
                    const wait = Number((error.body && error.body.retry_after) || 1) * 1000;
                    setTimeout(() => queue.unshift(() => fetchUser(id)), wait);
                } else {
                    ctx.log("validUser: fetch failed:", String(error));
                }
            }
        }

        function pump() {
            if (busy) return;
            const next = queue.shift();
            if (!next) return;
            busy = true;
            Promise.resolve()
                .then(next)
                .catch(() => {})
                .finally(() => {
                    busy = false;
                    setTimeout(pump, GAP_MS);
                });
        }

        const onOver = event => {
            const target = event.target;
            if (!target || typeof target.closest !== "function") return;
            if (!target.closest('[class*="mention"]')) return;

            const element = target.closest('[class*="unknownUserMention"], [class*="mention"]');
            if (!element || !isUnknownMention(element)) return;

            const id = mentionId(element);
            if (!id || done.has(id)) return;

            if (queue.length >= MAX_QUEUE) return;
            queue.push(() => fetchUser(id));
            pump();
        };

        document.addEventListener("mouseover", onOver, true);
        if (!rest) ctx.log("validUser: waiting for Discord's REST module");

        return () => {
            stopWait();
            document.removeEventListener("mouseover", onOver, true);
            queue.length = 0;
        };
    }
};
