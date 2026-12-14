"use strict";
// Window and process changes that live in Electron's main process.
// Each entry matches a plugin name in settings.json.

module.exports = {
    // Vencord feature: keep devtools available on Stable builds.
    enableDevtools(ctx) {
        onceDefined(global, "appSettings", appSettings => {
            appSettings.set(
                "DANGEROUS_ENABLE_DEVTOOLS_ONLY_ENABLE_IF_YOU_KNOW_WHAT_YOURE_DOING",
                true
            );
        });
    },

    // Vencord feature: Discord normally throttles windows that are not visible.
    disableBackgroundOptimization(ctx) {
        ctx.app.commandLine.appendSwitch("disable-backgrounding-occluded-windows");
    },

    // Vencord feature: Control+Q quits Discord on Windows.
    winCtrlQ(ctx) {
        if (process.platform !== "win32") return;
        const { Menu } = require("electron");
        const original = Menu.buildFromTemplate;
        Menu.buildFromTemplate = function (template) {
            if (Array.isArray(template) && template[0] && template[0].label === "&File") {
                const submenu = template[0].submenu;
                if (Array.isArray(submenu)) {
                    submenu.push({
                        label: "Quit (Hidden)",
                        visible: false,
                        acceleratorWorksWhenHidden: true,
                        accelerator: "Control+Q",
                        click: () => ctx.app.quit()
                    });
                }
            }
            return original.call(this, template);
        };
    },

    // Extra window options, applied for every Discord window.
    windowOptions(ctx, options) {
        // Reserved for the next batch: native title bar, no minimum size,
        // transparency and Windows materials.
        void ctx;
        void options;
    }
};

function onceDefined(object, key, callback) {
    if (key in object) {
        callback(object[key]);
        return;
    }
    const timer = setInterval(() => {
        if (key in object) {
            clearInterval(timer);
            callback(object[key]);
        }
    }, 100);
    // Give up after a minute; the property may never appear.
    setTimeout(() => clearInterval(timer), 60_000);
}
