"use strict";
// Port of Vencord's showMeYourName (GPL-3.0-or-later), by rini.
//
// Vencord replaces the name element of Discord's message header with its own
// React node. RiftCord reads the same message and the same stores, then edits
// the drawn name: the name text and one muted part in brackets.
//
// RiftCord extras: `maxLength` cuts long names, `lowercaseNames` lowercases
// them, `suffixBrackets` turns the brackets on or off, and the new behaviour is
// `copySuffixOnRightClick`: right-click the bracketed name to copy it.

const STYLE_ID = "showMeYourName";
const ROW = 'li[id^="chat-messages-"]';

module.exports = {
    name: "showMeYourName",
    displayName: "ShowMeYourName",
    description: "Shows the username next to the nickname, or one of the two only.",
    authors: ["Rini", "TheKodeToad", "rae"],

    start(ctx) {
        const mode = String(ctx.option("mode", "user-nick"));
        const friendNicknames = String(ctx.option("friendNicknames", "dms"));
        const displayNames = !!ctx.option("displayNames", false);
        const maxLength = Math.min(64, Math.max(0, Number(ctx.option("maxLength", 0)) || 0));
        const lowercaseNames = !!ctx.option("lowercaseNames", false);
        const suffixBrackets = ctx.option("suffixBrackets", true) !== false;
        const copySuffixOnRightClick = ctx.option("copySuffixOnRightClick", true) !== false;

        function tidy(text) {
            let out = lowercaseNames ? text.toLowerCase() : text;
            if (maxLength > 0 && out.length > maxLength) {
                out = out.slice(0, Math.max(0, maxLength - 1)) + "…";
            }
            return out;
        }

        ctx.css(
            STYLE_ID,
            [
                ".riftcord-smyn-suffix{color:var(--text-muted);-webkit-text-fill-color:initial;",
                "isolation:isolate;font-size:.85em;margin-left:3px}",
                '.riftcord-smyn-suffix[data-brackets="1"]::before{content:"("}',
                '.riftcord-smyn-suffix[data-brackets="1"]::after{content:")"}'
            ].join("")
        );

        let messageStore = null;
        let channelStore = null;
        let relationshipStore = null;
        let streamerStore = null;
        // row -> [element, original text]
        const changed = new Map();

        const stopWaiter = ctx.waitFor(
            () => {
                const messages = ctx.webpack.findByProps("getMessage", "getMessages");
                const channels = ctx.webpack.findByProps("getChannel", "getChannels");
                if (!messages || !channels) return null;
                return { messages, channels };
            },
            found => {
                messageStore = found.messages;
                channelStore = found.channels;
                relationshipStore = ctx.webpack.findByProps("getNickname", "getRelationshipType") || null;
                streamerStore = ctx.webpack.findByProps("enabled", "hidePersonalInformation") || null;
                ctx.log("showMeYourName ready, mode", mode);
                for (const row of document.querySelectorAll(ROW)) apply(row);
            },
            { interval: 250 }
        );

        function isPrivate(channelId) {
            try {
                const channel = channelStore.getChannel(channelId);
                return !!(channel && channel.isPrivate && channel.isPrivate());
            } catch {
                return false;
            }
        }

        function apply(row) {
            const match = /^chat-messages-(\d+)-(\d+)$/.exec(row.id || "");
            if (!match || !messageStore) return;

            const message = messageStore.getMessage(match[1], match[2]);
            if (!message || !message.author) return;

            const header = row.querySelector('[id^="message-username-"]');
            if (!header) return;

            // The name itself is the first span with text in the header. A bot
            // tag and a role dot are siblings, so they stay.
            let nameEl = null;
            for (const span of header.querySelectorAll("span")) {
                if (span.childElementCount) continue;
                if (!(span.textContent || "").trim()) continue;
                nameEl = span;
                break;
            }
            if (!nameEl) return;

            const author = message.author;
            const nick = (message.member && message.member.nick) || "";
            const userName = author.globalName && displayNames ? author.globalName : author.username;
            let username = userName || author.username || "";
            if (streamerStore && streamerStore.enabled) username = username.slice(0, 1) + "…";

            let shownNick = nick;
            if (relationshipStore) {
                let friendNick = "";
                try {
                    friendNick = relationshipStore.getNickname(author.id) || "";
                } catch {
                    friendNick = "";
                }
                if (friendNick) {
                    const use =
                        friendNicknames === "always" ||
                        (friendNicknames === "dms" && isPrivate(match[1])) ||
                        (friendNicknames === "fallback" && !nick);
                    if (use) shownNick = friendNick;
                }
            }

            const base = shownNick || username;
            if (!base) return;
            if (username && shownNick && username.toLowerCase() === shownNick.toLowerCase() && mode !== "user") {
                return;
            }

            // What goes in the name slot, and what goes in brackets.
            let head = base;
            let tail = "";
            if (mode === "user-nick" && shownNick) {
                head = username || shownNick;
                tail = shownNick;
            } else if (mode === "nick-user" && shownNick) {
                head = shownNick;
                tail = username;
            } else if (mode === "user" || !shownNick) {
                head = username || base;
                tail = "";
            } else if (mode === "nick") {
                head = shownNick;
                tail = "";
            }

            if (!head) return;
            head = tidy(head);
            if (tail) tail = tidy(tail);

            // Remember the original text once, so a stop puts it back.
            if (!changed.has(row)) changed.set(row, [nameEl, nameEl.textContent]);

            if (nameEl.textContent !== head) nameEl.textContent = head;

            let suffix = header.querySelector(".riftcord-smyn-suffix");
            if (!tail || tail === head) {
                if (suffix) suffix.remove();
                return;
            }
            if (!suffix) {
                suffix = document.createElement("span");
                suffix.className = "riftcord-smyn-suffix";
                suffix.dataset.brackets = suffixBrackets ? "1" : "0";
                if (nameEl.nextSibling) header.insertBefore(suffix, nameEl.nextSibling);
                else header.appendChild(suffix);
            }
            // New behaviour: right-click the bracketed name to copy it.
            if (copySuffixOnRightClick && !suffix.dataset.copyBound) {
                suffix.dataset.copyBound = "1";
                suffix.addEventListener("contextmenu", event => {
                    event.preventDefault();
                    event.stopPropagation();
                    try {
                        navigator.clipboard.writeText(suffix.textContent || "");
                        ctx.log("showMeYourName: copied", suffix.textContent || "");
                    } catch {
                        ctx.log("showMeYourName: cannot copy the name");
                    }
                });
            }
            if (suffix.textContent !== tail) suffix.textContent = tail;
        }

        const observer = new MutationObserver(records => {
            for (const record of records) {
                for (const node of record.addedNodes) {
                    if (node.nodeType !== 1) continue;
                    if (node.matches && node.matches(ROW)) apply(node);
                    else if (node.querySelectorAll) {
                        for (const row of node.querySelectorAll(ROW)) apply(row);
                    }
                }
            }
        });

        const stopObserver = ctx.waitFor(
            () => document.body || document.documentElement,
            target => observer.observe(target, { childList: true, subtree: true }),
            { interval: 100 }
        );

        // Discord reuses rows when you scroll, so look again now and then.
        const timer = setInterval(() => {
            for (const row of document.querySelectorAll(ROW)) apply(row);
        }, 4000);

        if (mode === "user-nick" || mode === "nick-user") {
            // Reply previews keep Discord's own name; Vencord's `inReplies`
            // needs the reply component, which a DOM change cannot reach.
            if (ctx.option("inReplies", false)) {
                ctx.log("showMeYourName: reply previews keep Discord's name");
            }
        }

        return () => {
            stopWaiter();
            stopObserver();
            observer.disconnect();
            clearInterval(timer);
            for (const [row, [element, original]] of changed) {
                try {
                    if (element && element.isConnected) element.textContent = original;
                } catch {
                    // A row that went away needs no restore.
                }
                void row;
            }
            changed.clear();
            for (const suffix of document.querySelectorAll(".riftcord-smyn-suffix")) suffix.remove();
            ctx.removeCss(STYLE_ID);
        };
    }
};
