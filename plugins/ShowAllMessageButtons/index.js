"use strict";
// Port of Vencord's showAllMessageButtons (GPL-3.0-or-later).
//
// Vencord rewrites Discord's message header component, so `isExpanded` is
// always true and the button row shows without the Shift key.
//
// RiftCord cannot rewrite a React component from outside. Instead it finds the
// button row Discord already draws for a message and pins it open with CSS.
// The row is found from the DOM, so one Discord class rename cannot break the
// whole plugin: the next pass finds the new class name.
//
// RiftCord extras: `pinToolbar` can turn pinning off, `extraClasses` adds your
// own class names to pin, `scanIntervalMs` sets the re-scan time, `logPinned`
// logs each new class, and the new behaviour is a shortcut (`toggleShortcut`,
// default Alt+Shift+B) that pauses and resumes pinning while Discord runs.

const ROW = 'li[id^="chat-messages-"]';
const STYLE_ID = "showAllMessageButtons";

/** "Alt+Shift+B" -> { key: "b", alt: true, shift: true, ... } or null. */
function parseShortcut(text) {
    const parts = String(text || "")
        .split("+")
        .map(part => part.trim())
        .filter(Boolean);
    if (parts.length === 0) return null;
    const key = parts.pop().toLowerCase();
    const has = name => parts.some(part => part.toLowerCase() === name);
    return {
        key,
        alt: has("alt"),
        ctrl: has("ctrl") || has("control"),
        shift: has("shift"),
        meta: has("meta")
    };
}

module.exports = {
    name: "showAllMessageButtons",
    displayName: "ShowAllMessageButtons",
    description: "Keeps every message button visible without holding the Shift key.",
    authors: ["Nuckyz"],

    start(ctx) {
        const pinToolbar = ctx.option("pinToolbar", true) !== false;
        const extraClasses = String(ctx.option("extraClasses", "") || "")
            .split(/[\s,]+/)
            .filter(Boolean);
        const scanMs = Math.min(
            60000,
            Math.max(1000, Number(ctx.option("scanIntervalMs", 5000)) || 5000)
        );
        const logPinned = !!ctx.option("logPinned", false);
        const shortcut = parseShortcut(ctx.option("toggleShortcut", "Alt+Shift+B"));

        if (!pinToolbar) {
            ctx.log("showAllMessageButtons: pinToolbar is off, nothing to do");
            return () => {};
        }

        // Every class name that was pinned, so a re-scan can add a new one.
        const classes = new Set(extraClasses);
        let text = "";
        let pending = new Set();
        let flushTimer = null;
        let paused = false;

        function writeCss() {
            if (paused) {
                if (text !== "") {
                    text = "";
                    ctx.css(STYLE_ID, "");
                }
                return;
            }
            const rules = [];
            for (const name of classes) {
                rules.push(
                    // Both the box and the buttons inside must stop hiding.
                    `${ROW} .${name}{opacity:1!important;visibility:visible!important;` +
                        `pointer-events:auto!important;transform:none!important}`
                );
            }
            const next = rules.join("");
            if (next === text) return;
            text = next;
            ctx.css(STYLE_ID, next);
        }

        /** Find the class names of the hover toolbar inside one message row. */
        function learn(row) {
            // The toolbar is an absolutely placed box of buttons. A normal
            // message has exactly one, so stop at the first match.
            for (const box of row.querySelectorAll("div")) {
                if (!box.querySelector("button")) continue;
                let position = "";
                try {
                    position = getComputedStyle(box).position;
                } catch {
                    position = "";
                }
                const own = (box.getAttribute("class") || "").trim();
                if (!own) continue;
                // Either the box itself is placed over the message, or it is
                // the wrapper Discord marks as collapsed.
                const collapsed = /expand|collapsed|hidden/i.test(own);
                if (position !== "absolute" && !collapsed) continue;

                let added = false;
                for (const name of own.split(/\s+/)) {
                    if (!name || classes.has(name)) continue;
                    classes.add(name);
                    added = true;
                }
                if (added) {
                    writeCss();
                    if (logPinned) ctx.log("showAllMessageButtons: pinned", own);
                }
                return;
            }
        }

        function scan() {
            const rows = pending;
            pending = new Set();
            for (const row of rows) {
                if (!row.isConnected) continue;
                try {
                    learn(row);
                } catch (error) {
                    ctx.log("showAllMessageButtons scan failed:", String(error));
                }
            }
        }

        function queue(row) {
            pending.add(row);
            if (flushTimer) return;
            flushTimer = setTimeout(() => {
                flushTimer = null;
                scan();
            }, 150);
        }

        writeCss();
        for (const row of document.querySelectorAll(ROW)) queue(row);

        // Pause or resume pinning from the keyboard, without a Discord restart.
        function onKeyDown(event) {
            if (!shortcut || event.repeat) return;
            if (String(event.key || "").toLowerCase() !== shortcut.key) return;
            if (!!event.altKey !== shortcut.alt) return;
            if (!!event.ctrlKey !== shortcut.ctrl) return;
            if (!!event.shiftKey !== shortcut.shift) return;
            if (!!event.metaKey !== shortcut.meta) return;
            paused = !paused;
            event.preventDefault();
            writeCss();
            ctx.log("showAllMessageButtons:", paused ? "paused" : "resumed");
        }
        if (shortcut) document.addEventListener("keydown", onKeyDown, true);

        const observer = new MutationObserver(records => {
            for (const record of records) {
                for (const node of record.addedNodes) {
                    if (node.nodeType !== 1) continue;
                    if (node.matches && node.matches(ROW)) queue(node);
                    else if (node.querySelectorAll) {
                        for (const row of node.querySelectorAll(ROW)) queue(row);
                        if (pending.size > 100) break;
                    }
                }
            }
        });

        ctx.waitFor(
            () => document.body || document.documentElement,
            target => observer.observe(target, { childList: true, subtree: true }),
            { interval: 100 }
        );

        // Discord rebuilds the row on a channel switch, so look again.
        const timer = setInterval(() => {
            for (const row of document.querySelectorAll(ROW)) {
                if (pending.size > 100) break;
                pending.add(row);
            }
            if (pending.size) {
                if (flushTimer) clearTimeout(flushTimer);
                flushTimer = setTimeout(() => {
                    flushTimer = null;
                    scan();
                }, 150);
            }
        }, scanMs);

        if (!classes.size) {
            ctx.log("showAllMessageButtons: toolbar not found yet, waiting for a message");
        }

        return () => {
            if (shortcut) document.removeEventListener("keydown", onKeyDown, true);
            observer.disconnect();
            clearInterval(timer);
            if (flushTimer) clearTimeout(flushTimer);
            pending.clear();
            classes.clear();
            paused = false;
            ctx.removeCss(STYLE_ID);
        };
    }
};
