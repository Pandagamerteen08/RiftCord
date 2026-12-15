"use strict";
// Port of Vencord's AnonymiseFileNames (GPL-3.0-or-later). This file is GPL-3.0-or-later.
//
// Vencord patches the upload function in the source and adds a per-file toggle
// button to the attachment bar.
//
// RiftCord patches the uploader module instead: every file that goes through
// uploadFiles gets a new name before Discord sends it. The per-file button is
// not possible yet, so the choice comes from the settings only.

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

        function rename(upload) {
            try {
                if (!upload || typeof upload.filename !== "string") return;
                if (upload.__riftcordAnonymised) return;
                const ext = extensionOf(upload.filename);

                let base;
                if (method === METHODS.CONSISTENT) base = consistent;
                else if (method === METHODS.TIMESTAMP) base = String(Date.now());
                else base = randomName();

                upload.filename = base + ext;
                upload.__riftcordAnonymised = true;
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

        return () => stop();
    }
};
