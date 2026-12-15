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
 *
 * RiftCord extras: the queue size, the gap between requests and a short
 * "Loaded <name>" chip are options. Every timer is tracked, so a stop leaves
 * no request and no chip behind.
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
        const maxQueue = clamp(Number(ctx.option("maxQueue", MAX_QUEUE)), 1, 20);
        const gapMs = clamp(Number(ctx.option("requestGapMs", GAP_MS)), 50, 5000);
        const logSuccess = !!ctx.option("logSuccess", true);
        const showToast = !!ctx.option("showToast", false);
        const toastMs = clamp(Number(ctx.option("toastMs", 2200)), 500, 10000);

        const done = new Set();
        const queue = [];
        const timers = new Set();
        let busy = false;
        let rest = null;
        let dispatcher = null;
        let toast = null;

        function clamp(value, min, max) {
            if (!Number.isFinite(value)) return min;
            return Math.min(max, Math.max(min, value));
        }

        function later(fn, ms) {
            const id = setTimeout(() => {
                timers.delete(id);
                fn();
            }, ms);
            timers.add(id);
            return id;
        }

        function closeToast() {
            if (!toast) return;
            toast.remove();
            toast = null;
        }

        function say(text) {
            closeToast();
            toast = document.createElement("div");
            toast.className = "riftcord-validusertoast";
            toast.textContent = text;
            document.body.appendChild(toast);
            later(closeToast, toastMs);
        }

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
                if (logSuccess) ctx.log("validUser: loaded", user.username || id);
                if (showToast) say("Loaded " + (user.username || id));
            } catch (error) {
                const status = error && error.status;
                if (status === 429) {
                    const wait = Number((error.body && error.body.retry_after) || 1) * 1000;
                    later(() => queue.unshift(() => fetchUser(id)), wait);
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
                    later(pump, gapMs);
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

            if (queue.length >= maxQueue) return;
            queue.push(() => fetchUser(id));
            pump();
        };

        ctx.css(
            "validUser",
            [
                ".riftcord-validusertoast{position:fixed;left:50%;bottom:18px;",
                "transform:translateX(-50%);z-index:2147483000;background:#1b1c20;",
                "color:#dbdee1;border:1px solid #2b2d31;border-radius:6px;",
                "padding:6px 10px;font:12px/1.4 system-ui,sans-serif;pointer-events:none}"
            ].join("")
        );

        document.addEventListener("mouseover", onOver, true);
        if (!rest) ctx.log("validUser: waiting for Discord's REST module");

        return () => {
            stopWait();
            document.removeEventListener("mouseover", onOver, true);
            queue.length = 0;
            for (const id of timers) clearTimeout(id);
            timers.clear();
            closeToast();
            ctx.removeCss("validUser");
        };
    }
};
