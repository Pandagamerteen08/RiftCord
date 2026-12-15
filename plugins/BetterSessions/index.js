"use strict";
/*
 * RiftCord port of Vencord's BetterSessions plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord makes the Devices menu nicer and gives each session its own name.
 * The menu drawing part needs a React component patch, which RiftCord does not
 * have yet, so this port keeps the part that works on its own:
 *
 *   * it asks Discord for the account's sessions and remembers each one,
 *   * it writes a clear log line for a session it has not seen before,
 *   * it keeps its own name file, so a name you set is not lost,
 *   * it can check again every few minutes.
 *
 * The name file is <dataDir>/betterSessions/sessions.json. It is per user and
 * can be edited by hand; the log says which session got which name.
 */

const fs = require("fs");
const path = require("path");

const FILE = ctx => path.join(ctx.dataDir, "betterSessions", "sessions.json");

function readStore(ctx) {
    try {
        const text = fs.readFileSync(FILE(ctx), "utf8");
        const data = JSON.parse(text);
        return data && typeof data === "object" ? data : {};
    } catch {
        return {};
    }
}

function writeStore(ctx, data) {
    try {
        fs.mkdirSync(path.dirname(FILE(ctx)), { recursive: true });
        fs.writeFileSync(FILE(ctx), JSON.stringify(data, null, 2) + "\n");
    } catch (error) {
        ctx.log("betterSessions: cannot write sessions.json:", String(error));
    }
}

function describe(session) {
    const info = (session && session.client_info) || {};
    const parts = [info.os, info.platform, info.location].filter(Boolean);
    return parts.join(" · ") || "unknown device";
}

module.exports = {
    name: "betterSessions",
    displayName: "BetterSessions",
    description: "Watches your account sessions, logs a new one, and keeps your own names for them.",
    authors: ["Vendicated and Vencord contributors", "RiftCord"],

    start(ctx) {
        const backgroundCheck = !!ctx.option("backgroundCheck", false);
        const minutes = Math.max(1, Number(ctx.option("checkInterval", 20)) || 20);

        let store = readStore(ctx);
        let userId = null;
        let timer = null;
        let stopped = false;

        const save = () => writeStore(ctx, store);

        const check = async rest => {
            if (stopped) return;
            let body;
            try {
                const response = await rest.get({ url: "/auth/sessions" });
                body = response && (response.body || response);
            } catch (error) {
                ctx.log("betterSessions: cannot read sessions:", String(error));
                return;
            }

            const list = (body && body.user_sessions) || [];
            if (!Array.isArray(list) || list.length === 0) return;

            const own = store[userId] || (store[userId] = {});
            let found = 0;

            for (const session of list) {
                const hash = session.id_hash;
                if (!hash) continue;

                const seen = own[hash];
                if (!seen) {
                    own[hash] = { name: "", isNew: true, firstSeen: new Date().toISOString() };
                    found++;
                    ctx.log("betterSessions: new session:", describe(session));
                }
            }

            // Sessions that are gone from Discord are dropped from the file.
            const live = new Set(list.map(session => session.id_hash).filter(Boolean));
            for (const hash of Object.keys(own)) {
                if (!live.has(hash)) delete own[hash];
            }

            if (found > 0) save();

            const named = Object.entries(own)
                .filter(([, value]) => value && value.name)
                .map(([hash, value]) => `${value.name} (${hash.slice(0, 6)})`);
            if (named.length > 0) ctx.log("betterSessions: your names:", named.join(", "));
        };

        const stopWait = ctx.waitFor(
            () => ctx.webpack.findByProps("get", "post", "put"),
            rest => {
                const userStore = ctx.webpack.findByProps("getCurrentUser", "getUser");
                try {
                    userId = userStore ? userStore.getCurrentUser()?.id : null;
                } catch {
                    userId = null;
                }
                if (!userId) {
                    ctx.log("betterSessions: no current user yet, plugin stays off");
                    return;
                }

                check(rest);
                if (backgroundCheck) {
                    timer = setInterval(() => check(rest), minutes * 60 * 1000);
                }
                ctx.log(
                    "betterSessions ready for user",
                    userId,
                    backgroundCheck ? `checking every ${minutes} min` : "single check only"
                );
            },
            { interval: 500, onTimeout: () => ctx.log("betterSessions: Discord stores not found, plugin stays off") }
        );

        return () => {
            stopped = true;
            stopWait();
            if (timer) clearInterval(timer);
            timer = null;
        };
    }
};
