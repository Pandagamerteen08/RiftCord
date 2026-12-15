"use strict";
// Port of Vencord's startupTimings (GPL-3.0-or-later).
//
// Discord records how long each startup step took in an object with
// markWithDelta / markAndLog / markAt. Vencord draws those rows in a settings
// page. RiftCord has no settings page of that kind, so the same rows are
// written to <dataDir>/startupTimings.txt, printed as a short summary, and put
// on `RiftCord.startupTimings` for the DevTools console.
//
// RiftCord extras: fileName, maxRows and includeRawTrace options, the slowest
// step named in the log line, and RiftCord.startupTimings.summary().

const DEFAULT_FILE_NAME = "startupTimings.txt";
const MAX_ROWS_LIMIT = 10000;

module.exports = {
    name: "startupTimings",
    displayName: "StartupTimings",
    description: "Writes the Discord startup timings to a file and to the console.",
    authors: ["Megu", "RiftCord"],

    start(ctx) {
        let lastSummary = null;

        const fileName = () => {
            const raw = String(ctx.option("fileName", DEFAULT_FILE_NAME) || DEFAULT_FILE_NAME);
            const base = ctx.path.basename(raw).replace(/[^A-Za-z0-9._-]/g, "_");
            return base || DEFAULT_FILE_NAME;
        };
        const maxRows = () => Math.max(0, Math.min(MAX_ROWS_LIMIT, Number(ctx.option("maxRows", 0)) || 0));

        function readStore() {
            return ctx.webpack.find(
                exports =>
                    exports &&
                    typeof exports.markWithDelta === "function" &&
                    typeof exports.markAndLog === "function"
            );
        }

        /** Rows of the startup log: since start, since last step, delta, name. */
        function buildRows(store) {
            const logs = Array.isArray(store.logs) ? store.logs : [];
            if (logs.length === 0) return null;

            const startTime = (logs.find(log => log.timestamp) || {}).timestamp || 0;
            let last = startTime;
            const rows = [];

            for (const log of logs) {
                const stamp = log.timestamp == null ? last : log.timestamp;
                const sinceStart = (stamp - startTime) / 1000;
                const sinceLast = (stamp - last) / 1000;
                last = stamp;

                rows.push({
                    sinceStart,
                    sinceLast,
                    delta: log.delta == null ? "" : String(Math.round(log.delta)),
                    name: (log.emoji ? log.emoji + " " : "") + (log.prefix || "") + (log.log || "")
                });
            }
            return rows;
        }

        function summarise(rows) {
            let slowest = null;
            for (const row of rows) {
                if (!slowest || row.sinceLast > slowest.sinceLast) slowest = row;
            }
            return {
                steps: rows.length,
                totalSeconds: rows.length > 0 ? Number(rows[rows.length - 1].sinceStart.toFixed(3)) : 0,
                slowest: slowest ? slowest.name : null,
                slowestSeconds: slowest ? Number(slowest.sinceLast.toFixed(3)) : 0
            };
        }

        function collect(store) {
            let rows = buildRows(store);
            if (!rows) {
                ctx.log("startupTimings: Discord has no timing rows yet");
                return null;
            }

            const cap = maxRows();
            if (cap > 0 && rows.length > cap) rows = rows.slice(0, cap);

            const lines = rows.map(
                row =>
                    row.sinceStart.toFixed(3) + "s\t" + row.sinceLast.toFixed(3) + "s\t" + row.delta + "\t" + row.name
            );

            let text = "Start\tInterval\tDelta\tEvent\n" + lines.join("\n") + "\n";
            if (store.endTime_) {
                text += "\nTrace ended at: " + new Date(store.endTime_).toTimeString() + "\n";
            }

            const includeRawTrace = ctx.option("includeRawTrace", true) !== false;
            if (includeRawTrace) {
                const groups = Array.isArray(store.logGroups) ? store.logGroups : [];
                const serverTrace = (groups.find(group => group && group.serverTrace) || {}).serverTrace;
                if (serverTrace) text += "\nServer trace\n" + serverTrace + "\n";
            }

            lastSummary = summarise(rows);
            ctx.log(
                "startupTimings:",
                rows.length,
                "steps,",
                lastSummary.totalSeconds.toFixed(3) + "s total, slowest:",
                lastSummary.slowest
                    ? lastSummary.slowest + " (" + lastSummary.slowestSeconds.toFixed(3) + "s)"
                    : "none",
                "written to",
                fileName()
            );
            return text;
        }

        function save(store) {
            const text = collect(store);
            if (!text) return null;
            try {
                ctx.fs.writeFileSync(ctx.path.join(ctx.dataDir, fileName()), text);
            } catch (error) {
                ctx.log("startupTimings: cannot write the file:", String(error));
            }
            return text;
        }

        const cancel = ctx.waitFor(
            readStore,
            store => {
                save(store);

                // A small console helper, so the numbers can be read without
                // leaving Discord.
                globalThis.RiftCord = globalThis.RiftCord || {};
                globalThis.RiftCord.startupTimings = {
                    save: () => save(store),
                    summary: () => lastSummary
                };
            },
            { interval: 1000, timeout: 60_000, onTimeout: () => ctx.log("startupTimings: timing store not found") }
        );

        return () => {
            cancel();
            if (globalThis.RiftCord && globalThis.RiftCord.startupTimings) {
                delete globalThis.RiftCord.startupTimings;
            }
        };
    }
};
