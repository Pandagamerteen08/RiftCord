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

const ROW = 'li[id^="chat-messages-"]';
const STYLE_ID = "showAllMessageButtons";

module.exports = {
    name: "showAllMessageButtons",
    displayName: "ShowAllMessageButtons",
    description: "Keeps every message button visible without holding the Shift key.",
    authors: ["Nuckyz"],

    start(ctx) {
        // Every class name that was pinned, so a re-scan can add a new one.
        const classes = new Set();
        let text = "";
        let pending = new Set();
        let flushTimer = null;

        function writeCss() {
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
                    ctx.log("showAllMessageButtons: pinned", own);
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

        for (const row of document.querySelectorAll(ROW)) queue(row);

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
        }, 5000);

        if (!classes.size) {
            ctx.log("showAllMessageButtons: toolbar not found yet, waiting for a message");
        }

        return () => {
            observer.disconnect();
            clearInterval(timer);
            if (flushTimer) clearTimeout(flushTimer);
            pending.clear();
            classes.clear();
            ctx.removeCss(STYLE_ID);
        };
    }
};
