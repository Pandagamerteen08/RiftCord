"use strict";
// Port of Vencord's startupTimings (GPL-3.0-or-later).
//
// Discord records how long each startup step took in an object with
// markWithDelta / markAndLog / markAt. Vencord draws those rows in a settings
// page. RiftCord has no settings page of that kind, so the same rows are
// written to <dataDir>/startupTimings.txt, printed as a short summary, and put
// on `RiftCord.startupTimings` for the DevTools console.

const FILE_NAME = "startupTimings.txt";

module.exports = {
    name: "startupTimings",
    displayName: "StartupTimings",
    description: "Writes the Discord startup timings to a file and to the console.",
    authors: ["Megu", "RiftCord"],

    start(ctx) {
        let written = false;

        function readStore() {
            return ctx.webpack.find(
                exports =>
                    exports &&
                    typeof exports.markWithDelta === "function" &&
                    typeof exports.markAndLog === "function"
            );
        }

        /** Rows of "start, interval, delta, event", the same numbers Vencord shows. */
        function buildLines(store) {
            const logs = Array.isArray(store.logs) ? store.logs : [];
            if (logs.length === 0) return null;

            const startTime = (logs.find(log => log.timestamp) || {}).timestamp || 0;
            let last = startTime;
            const lines = [];

            for (const log of logs) {
                const stamp = log.timestamp == null ? last : log.timestamp;
                const sinceStart = (stamp - startTime) / 1000;
                const sinceLast = (stamp - last) / 1000;
                last = stamp;

                const delta = log.delta == null ? "" : String(Math.round(log.delta));
                const name = (log.emoji ? log.emoji + " " : "") + (log.prefix || "") + (log.log || "");
                lines.push(
                    sinceStart.toFixed(3) + "s\t" + sinceLast.toFixed(3) + "s\t" + delta + "\t" + name
                );
            }
            return lines;
        }

        function collect(store) {
            const lines = buildLines(store);
            if (!lines) {
                ctx.log("startupTimings: Discord has no timing rows yet");
                return null;
            }

            const groups = Array.isArray(store.logGroups) ? store.logGroups : [];
            const serverTrace = (groups.find(group => group && group.serverTrace) || {}).serverTrace;

            let text = "Start\tInterval\tDelta\tEvent\n" + lines.join("\n") + "\n";
            if (store.endTime_) {
                text += "\nTrace ended at: " + new Date(store.endTime_).toTimeString() + "\n";
            }
            if (serverTrace) text += "\nServer trace\n" + serverTrace + "\n";

            const last = lines[lines.length - 1].split("\t");
            ctx.log("startupTimings:", last[0], "from start,", lines.length, "steps, written to", FILE_NAME);
            return text;
        }

        function save(store) {
            const text = collect(store);
            if (!text) return null;
            try {
                const file = ctx.path.join(ctx.dataDir, FILE_NAME);
                ctx.fs.writeFileSync(file, text);
            } catch (error) {
                ctx.log("startupTimings: cannot write the file:", String(error));
            }
            return text;
        }

        const cancel = ctx.waitFor(
            readStore,
            store => {
                written = true;
                save(store);

                // A small console helper, so the numbers can be read without
                // leaving Discord.
                globalThis.RiftCord = globalThis.RiftCord || {};
                globalThis.RiftCord.startupTimings = () => save(store);
            },
            { interval: 1000, timeout: 60_000, onTimeout: () => ctx.log("startupTimings: timing store not found") }
        );

        return () => {
            cancel();
            if (globalThis.RiftCord && globalThis.RiftCord.startupTimings) {
                delete globalThis.RiftCord.startupTimings;
            }
            void written;
        };
    }
};
