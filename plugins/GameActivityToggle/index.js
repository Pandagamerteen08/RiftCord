"use strict";
/*
 * RiftCord port of Vencord's GameActivityToggle (GPL-3.0-or-later).
 *
 * Vencord adds a gamepad button next to Mute and Deafen, and toggles Discord's
 * own user setting `status.showCurrentGame`. It reaches the setting through
 * UserSettingsAPI: the module that holds this definition is found by the pair
 * `userSettingsAPIGroup` / `userSettingsAPIName`.
 *
 * RiftCord finds the same definition by searching the modules for that pair,
 * then draws the button in the account panel and calls the definition's own
 * getSetting / updateSetting. The icon is Vencord's, including the old style.
 */

const BUTTON_ID = "riftcord-game-activity-toggle";

const GAMEPAD =
    "M3.06 20.4q-1.53 0-2.37-1.065T.06 16.74l1.26-9q.27-1.8 1.605-2.97T6.06 3.6h11.88q1.8 0 " +
    "3.135 1.17t1.605 2.97l1.26 9q.21 1.53-.63 2.595T20.94 20.4q-.63 0-1.17-.225T18.78 19.5l-2.7-2.7" +
    "H7.92l-2.7 2.7q-.45.45-.99.675t-1.17.225Zm14.94-7.2q.51 0 .855-.345T19.2 12q0-.51-.345-.855" +
    "T18 10.8q-.51 0-.855.345T16.8 12q0 .51.345.855T18 13.2Zm-2.4-3.6q.51 0 .855-.345T16.8 8.4q0-.51" +
    "-.345-.855T15.6 7.2q-.51 0-.855.345T14.4 8.4q0 .51.345.855T15.6 9.6ZM6.9 13.2h1.8v-2.1h2.1v-1.8" +
    "h-2.1v-2.1h-1.8v2.1h-2.1v1.8h2.1v2.1Z";

const LINE_NEW = "M22.7 2.7a1 1 0 0 0-1.4-1.4l-20 20a1 1 0 1 0 1.4 1.4Z";
const LINE_OLD = "M23 2.27 21.73 1 1 21.73 2.27 23 23 2.27Z";
const MASK_NEW = "M23.27 4.73 19.27 .73 -.27 20.27 3.73 24.27Z";
const MASK_OLD = "M23.27 4.54 19.46.73 .73 19.46 4.54 23.27 23.27 4.54Z";

function icon(on, oldIcon) {
    const line = oldIcon ? LINE_OLD : LINE_NEW;
    const mask = oldIcon ? MASK_OLD : MASK_NEW;
    const fill = !on && !oldIcon ? "var(--status-danger)" : "currentColor";

    let out = '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">';
    out += '<path fill="' + fill + '"';
    if (!on) out += ' mask="url(#riftcord-game-mask)"';
    out += ' d="' + GAMEPAD + '"/>';
    if (!on) {
        out += '<path fill="var(--status-danger)" d="' + line + '"/>';
        out += '<mask id="riftcord-game-mask"><rect fill="white" x="0" y="0" width="24" height="24"/>';
        out += '<path fill="black" d="' + mask + '"/></mask>';
    }
    return out + "</svg>";
}

/** The module that holds the status.showCurrentGame definition. */
function findSettingsModule(ctx) {
    return ctx.webpack.find(exports => {
        if (!exports || typeof exports !== "object") return false;
        for (const key of Object.keys(exports)) {
            const value = exports[key];
            if (
                value &&
                typeof value === "object" &&
                value.userSettingsAPIGroup === "status" &&
                value.userSettingsAPIName === "showCurrentGame"
            ) {
                return true;
            }
        }
        return false;
    });
}

function pickDefinition(module) {
    for (const key of Object.keys(module)) {
        const value = module[key];
        if (
            value &&
            typeof value === "object" &&
            value.userSettingsAPIGroup === "status" &&
            value.userSettingsAPIName === "showCurrentGame"
        ) {
            return value;
        }
    }
    return null;
}

module.exports = {
    name: "gameActivityToggle",
    displayName: "GameActivityToggle",
    description: "A gamepad button next to Mute and Deafen that turns game activity on or off.",
    authors: ["Nuckyz", "RuukuLada"],

    start(ctx) {
        const oldIcon = !!ctx.option("oldIcon", false);
        const location = String(ctx.option("location", "PANEL"));

        if (location !== "PANEL") {
            ctx.log(
                "gameActivityToggle: location is " + location +
                    ", which needs the VencordToolbox plugin, so no button is drawn"
            );
            return;
        }

        let definition = null;
        let button = null;
        let timer = null;

        ctx.css(
            "gameActivityToggle",
            [
                "#" + BUTTON_ID + "{display:flex;align-items:center;justify-content:center;",
                "width:32px;height:32px;min-width:32px;border-radius:4px;color:var(--interactive-normal);",
                "cursor:pointer;pointer-events:auto}",
                "#" + BUTTON_ID + ":hover{background:var(--background-modifier-hover);color:var(--interactive-hover)}",
                "#" + BUTTON_ID + '.off{color:var(--status-danger)}',
                '[class*="panels"] [class*="accountPopoutButtonWrapper"]{min-width:0}'
            ].join("")
        );

        function current() {
            try {
                return !!definition.getSetting();
            } catch {
                return true;
            }
        }

        function paint() {
            if (!button) return;
            const on = current();
            button.innerHTML = icon(on, oldIcon);
            button.title = on ? "Disable Game Activity" : "Enable Game Activity";
            button.setAttribute("aria-checked", String(on));
            button.classList.toggle("off", !on);
        }

        function toggle() {
            const next = !current();
            try {
                Promise.resolve(definition.updateSetting(next)).then(() => {
                    paint();
                    // Discord redraws the panel after the request, so look again.
                    setTimeout(paint, 400);
                }, error => ctx.log("gameActivityToggle: update failed:", String(error)));
            } catch (error) {
                ctx.log("gameActivityToggle: update threw:", String(error));
            }
        }

        function place() {
            const existing = document.getElementById(BUTTON_ID);
            if (existing) {
                button = existing;
                paint();
                return;
            }

            const mute = document.querySelector('button[aria-label="Mute"], button[aria-label*="Mute"]');
            const row = (mute && mute.parentElement) ||
                document.querySelector('[class*="panels"] [class*="actionButtons"]');
            if (!row) return;

            button = document.createElement("div");
            button.id = BUTTON_ID;
            button.setAttribute("role", "switch");
            button.setAttribute("tabindex", "0");
            button.addEventListener("click", toggle);
            button.addEventListener("keydown", event => {
                if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    toggle();
                }
            });

            row.insertBefore(button, row.firstChild);
            paint();
        }

        function schedule() {
            if (timer) return;
            timer = setTimeout(() => {
                timer = null;
                try {
                    place();
                } catch (error) {
                    ctx.log("gameActivityToggle: place failed:", String(error));
                }
            }, 300);
        }

        const observer = new MutationObserver(schedule);

        const stopLookup = ctx.waitFor(
            () => findSettingsModule(ctx),
            module => {
                definition = pickDefinition(module);
                if (!definition) {
                    ctx.log("gameActivityToggle: status.showCurrentGame not found, plugin off");
                    return;
                }
                observer.observe(document.body || document.documentElement, {
                    childList: true,
                    subtree: true
                });
                schedule();
                ctx.log("gameActivityToggle ready");
            },
            {
                interval: 250,
                onTimeout: () => ctx.log("gameActivityToggle: user settings module not found, plugin off")
            }
        );

        return () => {
            stopLookup();
            observer.disconnect();
            if (timer) clearTimeout(timer);
            if (button) button.remove();
            button = null;
            ctx.removeCss("gameActivityToggle");
        };
    }
};
