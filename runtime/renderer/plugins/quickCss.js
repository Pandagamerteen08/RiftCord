"use strict";
// Loads quickCss.css and applies edits while Discord runs.

const fs = require("fs");
const path = require("path");

module.exports = {
    name: "quickCss",
    description: "Applies quickCss.css to Discord and reloads it when the file changes.",

    start(ctx) {
        const file = path.join(ctx.dataDir, "quickCss.css");
        let last = null;

        const apply = () => {
            let text;
            try {
                text = fs.readFileSync(file, "utf8");
            } catch {
                if (last !== "") {
                    last = "";
                    ctx.css("quickCss", "");
                }
                return;
            }
            if (text !== last) {
                last = text;
                ctx.css("quickCss", text);
                ctx.log("quickCss applied", text.length, "bytes");
            }
        };

        apply();
        const timer = setInterval(apply, 1000);

        return () => {
            clearInterval(timer);
            ctx.removeCss("quickCss");
        };
    }
};
