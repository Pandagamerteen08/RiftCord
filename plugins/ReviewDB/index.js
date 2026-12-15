"use strict";
// Port of Vencord's ReviewDB plugin (GPL-3.0-or-later).
//
// ReviewDB is a third-party website where people leave public reviews about
// Discord users and servers: https://reviewdb.mantikafasi.dev
//
// Vencord has a profile card, an OAuth login and a review editor. None of that
// is possible here without Discord's own components. This port is read-only:
// right-click a user or the member list, or a server's channel, and a small
// RiftCord panel lists the public reviews. Nothing is posted and nothing is
// sent anywhere until the user asks for reviews.
//
// Login is optional. Put your ReviewDB token in
//   <data folder>/reviewDB/token.txt
// only if the API asks for one. Without the file the public read endpoints are
// used, which is all this plugin needs.
//
// RiftCord extras that Vencord does not have:
//   apiBase      - the API address, for a self-hosted copy (default below)
//   maxReviews   - how many reviews to ask for and show, 1 to 50 (default 10)
//   cacheMinutes - reuse a fetched list for this many minutes, 0 = off (5)
//   A "Copy reviews" button copies the shown reviews as plain text.

const API = "https://manti.vendicated.dev/api/reviewdb";
const PANEL_ID = "riftcord-menu-reviewDB";
// Vencord's WarningFlag: asks the API to put its "be respectful" row on top.
const WARNING_FLAG = 2;

function closePanel() {
    const old = document.getElementById(PANEL_ID);
    if (old) old.remove();
}

function readToken(ctx) {
    const file = ctx.path.join(ctx.dataDir, "reviewDB", "token.txt");
    try {
        if (!ctx.fs.existsSync(file)) return "";
        return String(ctx.fs.readFileSync(file, "utf8") || "").trim();
    } catch (error) {
        ctx.log("reviewDB: cannot read token.txt:", String(error));
        return "";
    }
}

/** The user id under the pointer, or null. */
function userIdAt(target) {
    if (!target || typeof target.closest !== "function") return null;

    const holder = target.closest("[data-user-id]");
    if (holder && holder.dataset && holder.dataset.userId) return holder.dataset.userId;

    const row = target.closest('[data-list-item-id^="members-"]');
    if (row && row.dataset && row.dataset.listItemId) {
        const id = row.dataset.listItemId.split("-").filter(Boolean).pop();
        if (/^\d{5,}$/.test(id)) return id;
    }

    const name = target.closest('[id^="message-username-"]');
    if (name && name.id) {
        const id = name.id.slice("message-username-".length);
        if (/^\d{5,}$/.test(id)) return id;
    }

    const avatar = target.closest('img[src*="/avatars/"]');
    if (avatar) {
        const match = /\/avatars\/(\d{5,})\//.exec(avatar.getAttribute("src") || "");
        if (match) return match[1];
    }

    return null;
}

module.exports = {
    name: "reviewDB",
    displayName: "ReviewDB",
    description: "Shows public ReviewDB reviews for a user or server in a small panel.",
    authors: ["mantikafasi", "Ven", "RiftCord"],

    start(ctx) {
        // Vencord's setting keys, so an import keeps the choices.
        const showWarning = () => !!ctx.option("showWarning", true);
        const hideTimestamps = () => !!ctx.option("hideTimestamps", false);
        const hideBlockedUsers = () => !!ctx.option("hideBlockedUsers", true);
        const notifyReviews = () => !!ctx.option("notifyReviews", true);

        // RiftCord's own options.
        const apiBase = () =>
            String(ctx.option("apiBase", "https://manti.vendicated.dev/api/reviewdb") || API)
                .trim()
                .replace(/\/+$/, "");
        const maxReviews = () => Math.max(1, Math.min(50, Number(ctx.option("maxReviews", 10)) || 10));
        const cacheMinutes = () => Math.max(0, Math.min(240, Number(ctx.option("cacheMinutes", 5)) || 0));

        // type:id -> { at, data }. Cleared on stop.
        const cache = new Map();

        let relationships = null;

        const blockedIds = () => {
            if (!hideBlockedUsers()) return new Set();
            if (relationships === null) {
                relationships =
                    ctx.webpack.findByProps("isBlocked", "getBlockedIDs") ||
                    ctx.webpack.findByProps("isBlockedUser") ||
                    false;
            }
            if (!relationships) return new Set();
            try {
                const ids = relationships.getBlockedIDs ? relationships.getBlockedIDs() : [];
                return new Set(ids || []);
            } catch {
                return new Set();
            }
        };

        ctx.css(
            "reviewDB",
            [
                ".riftcord-rdb{position:fixed;z-index:2147483000;width:340px;max-height:420px;overflow:auto;",
                "padding:10px;background:#111214;border:1px solid #2b2d31;border-radius:8px;",
                "box-shadow:0 8px 24px rgba(0,0,0,.55);color:#dbdee1;",
                "font:13px/1.4 system-ui,sans-serif}",
                ".riftcord-rdb h4{margin:0 0 6px;font-size:13px;color:#fff}",
                ".riftcord-rdb .warn{margin:0 0 8px;padding:6px 8px;border-radius:4px;",
                "background:rgba(88,101,242,.15);color:#c9cdfb;font-size:12px}",
                ".riftcord-rdb .row{padding:6px 0;border-top:1px solid #24262b}",
                ".riftcord-rdb .head{display:flex;justify-content:space-between;gap:8px;color:#fff}",
                ".riftcord-rdb .meta{color:#949ba4;font-size:11px}",
                ".riftcord-rdb .body{margin-top:2px;white-space:pre-wrap;word-break:break-word}",
                ".riftcord-rdb .empty{color:#949ba4}",
                ".riftcord-rdb .copy{margin-top:8px;padding:4px 10px;border-radius:4px;background:#2b2d31;",
                "border:1px solid #3f4147;color:#dbdee1;font:12px/1.4 system-ui,sans-serif;cursor:pointer}",
                ".riftcord-rdb .copy:hover{border-color:#5865f2}"
            ].join("")
        );

        function draw(title, html) {
            const box = document.createElement("div");
            box.id = PANEL_ID;
            box.className = "riftcord-rdb";

            const head = document.createElement("h4");
            head.textContent = title;
            box.appendChild(head);
            box.appendChild(html);

            document.body.appendChild(box);

            const away = event => {
                if (!box.contains(event.target)) {
                    box.remove();
                    document.removeEventListener("mousedown", away, true);
                }
            };
            setTimeout(() => document.addEventListener("mousedown", away, true), 0);
            return box;
        }

        function message(text, className) {
            const p = document.createElement("p");
            p.className = className || "empty";
            p.textContent = text;
            return p;
        }

        async function fetchReviews(id, type) {
            const params = new URLSearchParams({ limit: String(maxReviews()) });
            if (showWarning()) params.append("flags", String(WARNING_FLAG));

            const token = readToken(ctx);
            const headers = { Accept: "application/json" };
            if (token) headers.Authorization = token;

            const path = type === "server" ? "/servers/" + id + "/reviews" : "/users/" + id + "/reviews";
            const response = await fetch(apiBase() + path + "?" + params.toString(), { headers });
            if (!response.ok) throw new Error("ReviewDB answered " + response.status);
            return response.json();
        }

        async function openReviews(id, type, label) {
            closePanel();
            const title = "ReviewDB: " + label;
            const box = draw(title, message("Loading reviews..."));

            // RiftCord extra: a short cache, so a second right-click does not
            // ask the API again straight away.
            const key = type + ":" + id;
            const ttl = cacheMinutes() * 60_000;
            const hit = ttl > 0 ? cache.get(key) : null;

            let data;
            if (hit && Date.now() - hit.at < ttl) {
                data = hit.data;
            } else {
                try {
                    data = await fetchReviews(id, type);
                    if (ttl > 0) cache.set(key, { at: Date.now(), data });
                } catch (error) {
                    ctx.log("reviewDB: request failed:", String(error));
                    box.appendChild(message("Could not reach ReviewDB. " + String(error.message || error)));
                    return;
                }
            }

            box.textContent = "";
            const head = document.createElement("h4");
            head.textContent = title;
            box.appendChild(head);

            if (showWarning()) box.appendChild(message("Be respectful. Reviews are public.", "warn"));

            const blocked = blockedIds();
            const list = (data && Array.isArray(data.reviews) ? data.reviews : [])
                .filter(review => !(review.sender && blocked.has(String(review.sender.discordID || review.sender.id))))
                .slice(0, maxReviews());

            if (list.length === 0) {
                box.appendChild(message("No reviews yet."));
                return;
            }

            for (const review of list) {
                const row = document.createElement("div");
                row.className = "row";

                const line = document.createElement("div");
                line.className = "head";
                const who = document.createElement("span");
                who.textContent = (review.sender && (review.sender.username || review.sender.discordID)) || "Anonymous";
                const stars = document.createElement("span");
                stars.textContent = "★".repeat(Math.max(0, Math.min(5, Number(review.star) || 0)));
                line.append(who, stars);
                row.appendChild(line);

                if (!hideTimestamps() && review.timestamp) {
                    const meta = document.createElement("div");
                    meta.className = "meta";
                    const when = new Date(review.timestamp);
                    meta.textContent = Number.isNaN(when.getTime()) ? "" : when.toLocaleString();
                    row.appendChild(meta);
                }

                const body = document.createElement("div");
                body.className = "body";
                body.textContent = String(review.comment || "").slice(0, 600);
                row.appendChild(body);

                box.appendChild(row);
            }

            // RiftCord extra: copy the shown reviews as plain text.
            const copyBtn = document.createElement("button");
            copyBtn.type = "button";
            copyBtn.className = "copy";
            copyBtn.textContent = "Copy reviews";
            copyBtn.addEventListener("click", () => {
                const text = list
                    .map(review => {
                        const who =
                            (review.sender && (review.sender.username || review.sender.discordID)) || "Anonymous";
                        const stars = "★".repeat(Math.max(0, Math.min(5, Number(review.star) || 0)));
                        return who + " " + stars + ": " + String(review.comment || "");
                    })
                    .join("\n");
                let ok = false;
                try {
                    if (navigator.clipboard && navigator.clipboard.writeText) {
                        navigator.clipboard.writeText(text);
                        ok = true;
                    }
                } catch {
                    ok = false;
                }
                copyBtn.textContent = ok ? "Copied" : "Clipboard refused";
            });
            box.appendChild(copyBtn);

            if (notifyReviews()) {
                const meta = document.createElement("div");
                meta.className = "meta";
                meta.textContent = "New review notices need a ReviewDB login. See docs for the token file.";
                box.appendChild(meta);
            }
        }

        async function openServerReviews() {
            const channels = ctx.webpack.findByProps("getChannel", "getDMFromUserId");
            const selected =
                ctx.webpack.findByProps("getChannelId", "getVoiceChannelId") ||
                ctx.webpack.findByProps("getLastSelectedChannelId");
            if (!channels || !selected) {
                ctx.log("reviewDB: cannot find the open channel, server reviews are off");
                return;
            }
            const channelId = selected.getChannelId ? selected.getChannelId() : null;
            const channel = channelId ? channels.getChannel(channelId) : null;
            if (!channel || !channel.guild_id) {
                ctx.log("reviewDB: this is not a server channel");
                return;
            }
            const guilds = ctx.webpack.findByProps("getGuild", "getGuilds");
            const guild = guilds ? guilds.getGuild(channel.guild_id) : null;
            const label = guild && guild.name ? guild.name : "this server";
            await openReviews(channel.guild_id, "server", label);
        }

        const onContextMenu = event => {
            if (event.target && event.target.closest && event.target.closest("#" + PANEL_ID)) return;

            const userId = userIdAt(event.target);
            if (!userId) {
                // A right-click on the empty channel area asks for server reviews.
                const onChannel = event.target.closest && event.target.closest('[class*="chatContent"]');
                if (!onChannel) return;
                event.preventDefault();
                openServerReviews();
                return;
            }

            event.preventDefault();
            openReviews(userId, "user", "user " + userId);
        };

        document.addEventListener("contextmenu", onContextMenu, true);
        ctx.log("reviewDB ready: right-click a user for their public reviews");

        return () => {
            document.removeEventListener("contextmenu", onContextMenu, true);
            cache.clear();
            closePanel();
            ctx.removeCss("reviewDB");
        };
    }
};
