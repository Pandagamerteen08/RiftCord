"use strict";
// Loads every .css file in the themes folder.

const fs = require("fs");
const path = require("path");

module.exports = {
    name: "themes",
    description: "Loads every .css file from the themes folder and watches them for edits.",

    start(ctx) {
        const folder = path.join(ctx.dataDir, "themes");
        let last = null;

        const apply = () => {
            let names = [];
            try {
                names = fs
                    .readdirSync(folder)
                    .filter(name => name.toLowerCase().endsWith(".css"))
                    .sort();
            } catch {
                return;
            }

            const parts = [];
            for (const name of names) {
                try {
                    parts.push(`/* ${name} */\n` + fs.readFileSync(path.join(folder, name), "utf8"));
                } catch {
                    // A theme may vanish between the listing and the read.
                }
            }

            const text = parts.join("\n\n");
            if (text !== last) {
                last = text;
                ctx.css("themes", text);
                ctx.log("themes applied:", names.join(", ") || "none");
            }
        };

        apply();
        const timer = setInterval(apply, 1500);

        return () => {
            clearInterval(timer);
            ctx.removeCss("themes");
        };
    }
};
