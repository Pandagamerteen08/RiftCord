"use strict";
// Port of Vencord's AnonymiseFileNames (GPL-3.0-or-later).
//
// Vencord patches the upload function in the source and adds a per-file toggle
// button to the attachment bar.
//
// RiftCord patches the uploader module instead: every file that goes through
// uploadFiles gets a new name before Discord sends it.
//
// Extra over Vencord:
//   * `datePrefix` puts "YYYYMMDD-" in front of the new name (off by default).
//   * `keepOriginalInLog` writes the original name to logs/anonymiseFileNames.log
//     so the user can find a file again after the rename.
//   * RiftCord.anonymiseFileNames.mapping() lists this session's renames, and
//     .preview(name) shows what a name would become without sending anything.

const METHODS = { RANDOM: 0, CONSISTENT: 1, TIMESTAMP: 2 };
const RANDOM_CHARS = "0123456789bdfhjkmnpqrstvwxz";
const TAR_EXT = /\.tar\.\w+$/i;

module.exports = {
    name: "anonymiseFileNames",
    displayName: "AnonymiseFileNames",
    description: "Renames uploads to a random name, a fixed name or a timestamp.",
    authors: ["fawn", "RiftCord port"],

    start(ctx) {
        const byDefault = ctx.option("anonymiseByDefault", true) !== false;
        if (!byDefault) {
            ctx.log("anonymiseFileNames: anonymiseByDefault is off, uploads keep their names");
            return;
        }

        const method = Number(ctx.option("method", METHODS.RANDOM));
        const length = Math.max(1, Math.min(64, Number(ctx.option("randomisedLength", 7)) || 7));
        const consistent = String(ctx.option("consistent", "image") || "image");

        // New options.
        const datePrefix = String(ctx.option("datePrefix", "") || "");
        const keepOriginalInLog = ctx.option("keepOriginalInLog", false) === true;

        const renames = new Map(); // new name -> original name
        const logFile = ctx.path.join(ctx.dataDir, "logs", "anonymiseFileNames.log");

        function todayPrefix() {
            if (!datePrefix) return "";
            const day = datePrefix === "short"
                ? new Date().toISOString().slice(2, 10).replace(/-/g, "")
                : new Date().toISOString().slice(0, 10).replace(/-/g, "");
            return day + "-";
        }

        /** Keep the extension, including a two-part ".tar.gz". */
        function extensionOf(name) {
            const tar = TAR_EXT.exec(name);
            if (tar) return tar[0];
            const dot = name.lastIndexOf(".");
            return dot === -1 ? "" : name.slice(dot);
        }

        function randomName() {
            let out = "";
            for (let i = 0; i < length; i++) {
                out += RANDOM_CHARS[Math.floor(Math.random() * RANDOM_CHARS.length)];
            }
            return out;
        }

        /** Work out the new name for one original name. No upload is touched. */
        function newNameFor(original) {
            const ext = extensionOf(original);
            let base;
            if (method === METHODS.CONSISTENT) base = consistent;
            else if (method === METHODS.TIMESTAMP) base = String(Date.now());
            else base = randomName();
            return todayPrefix() + base + ext;
        }

        function writeLog(original, renamed) {
            if (!keepOriginalInLog) return;
            try {
                ctx.fs.mkdirSync(ctx.path.dirname(logFile), { recursive: true });
                ctx.fs.appendFileSync(
                    logFile,
                    new Date().toISOString() + "\t" + renamed + "\t" + original + "\n"
                );
            } catch (error) {
                ctx.log("anonymiseFileNames: cannot write the log:", String(error));
            }
        }

        function rename(upload) {
            try {
                if (!upload || typeof upload.filename !== "string") return;
                if (upload.__riftcordAnonymised) return;
                const original = upload.filename;
                const renamed = newNameFor(original);
                upload.filename = renamed;
                upload.__riftcordAnonymised = true;
                renames.set(renamed, original);
                writeLog(original, renamed);
            } catch (error) {
                ctx.log("anonymiseFileNames: cannot rename one upload:", String(error));
            }
        }

        function renameAll(uploads) {
            try {
                if (!uploads) return;
                if (typeof uploads.forEach === "function") uploads.forEach(rename);
                else if (Array.isArray(uploads)) uploads.forEach(rename);
                else rename(uploads);
            } catch (error) {
                ctx.log("anonymiseFileNames: cannot read the upload list:", String(error));
            }
        }

        // Console helpers for this session. Removed again on stop.
        try {
            globalThis.RiftCord = globalThis.RiftCord || {};
            globalThis.RiftCord.anonymiseFileNames = {
                mapping: () => Object.fromEntries(renames),
                preview: name => newNameFor(String(name))
            };
        } catch {
            // The console helper is a nicety, not required.
        }

        const stop = ctx.waitFor(
            () =>
                ctx.webpack.find(
                    exports =>
                        exports &&
                        typeof exports.uploadFiles === "function" &&
                        !exports.__riftcordAnonymisePatched
                ) || false,
            uploader => {
                uploader.__riftcordAnonymisePatched = true;
                try {
                    ctx.patch(uploader, "uploadFiles", {
                        before(args) {
                            // Discord passes one argument: the list of uploads.
                            renameAll(args[0]);
                        }
                    });
                    ctx.log("anonymiseFileNames: uploads are renamed, method", method);
                } catch (error) {
                    ctx.log("anonymiseFileNames: cannot patch uploadFiles:", String(error));
                }
            },
            {
                interval: 300,
                onTimeout: () => ctx.log("anonymiseFileNames: uploader module not found, plugin stays off")
            }
        );

        return () => {
            stop();
            try {
                if (globalThis.RiftCord) delete globalThis.RiftCord.anonymiseFileNames;
            } catch {
                // Nothing to undo.
            }
            renames.clear();
        };
    }
};
