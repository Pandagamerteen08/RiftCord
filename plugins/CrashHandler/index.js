"use strict";
/*
 * RiftCord port of Vencord's CrashHandler plugin.
 * Original: Vencord, GPL-3.0-or-later. This file is GPL-3.0-or-later.
 *
 * Vencord rewrites Discord's error screen so it can clear the crashed state and
 * carry on. RiftCord cannot replace a React component, so this port does the
 * part that is still possible: it sees the error, clears what is stuck (open
 * modals, the expression picker, a context menu, the profile popout, devtools),
 * and offers one button to reload Discord. It never reloads by itself unless
 * you ask for it, because an automatic reload can loop.
 *
 * RiftCord additions on top of Vencord:
 *   - `writeLog`: append every error line to <dataDir>/logs/crashHandler.log
 *   - `copyButton`: a "Copy error" button in the banner
 *   - `autoReloadSeconds`: 0 by default. When set above 0, Discord reloads by
 *     itself that many seconds after an error, once per plugin run
 */

const BANNER_ID = "riftcord-crash-banner";

module.exports = {
    name: "crashHandler",
    displayName: "CrashHandler",
    description: "Clears stuck menus and modals after a Discord error and offers a reload button.",
    authors: ["Nuckyz", "RiftCord"],

    start(ctx) {
        const prevent = ctx.option("attemptToPreventCrashes", true) !== false;
        const goHome = ctx.option("attemptToNavigateToHome", false) === true;

        // New RiftCord options.
        const writeLog = ctx.option("writeLog", true) !== false;
        const copyButton = ctx.option("copyButton", true) !== false;
        const rawReload = Number(ctx.option("autoReloadSeconds", 0));
        const autoReloadMs =
            Number.isFinite(rawReload) && rawReload > 0 ? Math.min(rawReload, 300) * 1000 : 0;
        const logFile = ctx.path.join(ctx.dataDir, "logs", "crashHandler.log");

        let recovered = false;
        let banner = null;
        let lastErrorText = "";
        let autoReloadTimer = null;
        let autoReloadUsed = false;

        ctx.css(
            "crashHandler",
            [
                "#" + BANNER_ID + "{position:fixed;right:16px;bottom:16px;z-index:2147483000;",
                "max-width:320px;background:#111214;border:1px solid #2b2d31;border-radius:8px;",
                "box-shadow:0 8px 24px rgba(0,0,0,.45);padding:12px 14px;",
                "font:400 13px/18px system-ui,sans-serif;color:#dbdee1}",
                "#" + BANNER_ID + " b{color:#f0b232}",
                "#" + BANNER_ID + " button{margin-top:8px;margin-right:6px;border:0;border-radius:4px;",
                "padding:6px 10px;font:500 13px system-ui,sans-serif;cursor:pointer;",
                "background:#5865f2;color:#fff}",
                "#" + BANNER_ID + " button.plain{background:#2b2d31;color:#dbdee1}"
            ].join("")
        );

        function module(names) {
            try {
                return ctx.webpack.findByProps(...names) || null;
            } catch {
                return null;
            }
        }

        /** Same clean-up list as Vencord's handlePreventCrash, as far as it goes. */
        function clearStuckState() {
            const report = [];
            const dispatcher = module(["dispatch", "subscribe", "register"]);

            const events = [
                "CONTEXT_MENU_CLOSE",
                "USER_PROFILE_MODAL_CLOSE",
                "LAYER_POP_ALL"
            ];
            for (const type of events) {
                try {
                    dispatcher.dispatch({ type });
                    report.push(type);
                } catch {
                    // Discord may not know this event in the current build.
                }
            }

            try {
                const picker = module(["closeExpressionPicker"]);
                if (picker) {
                    picker.closeExpressionPicker();
                    report.push("expression picker");
                }
            } catch {
                // No picker open, or no module.
            }

            try {
                const stack = module(["pushLazy", "popAll"]);
                if (stack) {
                    stack.popAll();
                    report.push("modal stack");
                }
            } catch {
                // Ignore.
            }

            try {
                dispatcher.dispatch({
                    type: "DEV_TOOLS_SETTINGS_UPDATE",
                    settings: { displayTools: false, lastOpenTabId: "analytics" }
                });
                report.push("devtools");
            } catch {
                // Ignore.
            }

            if (goHome) {
                try {
                    const router = module(["transitionTo", "transitionToGuild"]);
                    if (router) {
                        router.transitionToGuild("@me");
                        report.push("home");
                    }
                } catch {
                    // Ignore.
                }
            }

            return report;
        }

        function appendLog(line) {
            if (!writeLog) return;
            try {
                ctx.fs.mkdirSync(ctx.path.dirname(logFile), { recursive: true });
                ctx.fs.appendFileSync(logFile, "[" + new Date().toISOString() + "] " + line + "\n");
            } catch (error) {
                ctx.log("crashHandler: cannot write the crash log:", String(error));
            }
        }

        function showBanner(error) {
            if (banner && banner.isConnected) return;

            banner = document.createElement("div");
            banner.id = BANNER_ID;

            const title = document.createElement("div");
            title.innerHTML = "<b>Discord hit an error.</b>";
            const text = document.createElement("div");
            text.textContent = error ? String(error).slice(0, 160) : "The screen may be stuck.";

            const reload = document.createElement("button");
            reload.textContent = "Reload Discord";
            reload.addEventListener("click", () => window.location.reload());
            banner.append(title, text, reload);

            // New behaviour: copy the full error text to the clipboard.
            if (copyButton) {
                const copy = document.createElement("button");
                copy.className = "plain";
                copy.textContent = "Copy error";
                copy.addEventListener("click", () => {
                    const full = lastErrorText || "unknown error";
                    try {
                        if (navigator.clipboard && navigator.clipboard.writeText) {
                            navigator.clipboard.writeText(full).catch(() => {});
                        }
                    } catch {
                        // The click still logs the text.
                    }
                    ctx.log("crashHandler: copied the error text");
                });
                banner.append(copy);
            }

            const close = document.createElement("button");
            close.className = "plain";
            close.textContent = "Dismiss";
            close.addEventListener("click", () => {
                if (banner) banner.remove();
                banner = null;
            });
            banner.append(close);
            document.body.appendChild(banner);
        }

        const onError = event => {
            const error = event && (event.error || event.message);
            lastErrorText = error
                ? error.stack
                    ? String(error.stack)
                    : String(error)
                : event && event.message
                  ? String(event.message)
                  : "unknown error";
            ctx.log("crashHandler saw an error:", error ? String(error).slice(0, 200) : "unknown");
            appendLog(lastErrorText.slice(0, 4000));

            if (prevent) {
                const done = clearStuckState();
                if (done.length) ctx.log("crashHandler cleared:", done.join(", "));
            }

            if (!recovered) {
                recovered = true;
                setTimeout(() => {
                    recovered = false;
                }, 1500);
            }

            if (document.body) showBanner(error);

            // New behaviour: optional reload, once, when the user asked for it.
            if (autoReloadMs > 0 && !autoReloadUsed && !autoReloadTimer) {
                autoReloadUsed = true;
                ctx.log("crashHandler: reload in", autoReloadMs / 1000, "seconds");
                autoReloadTimer = setTimeout(() => {
                    autoReloadTimer = null;
                    try {
                        window.location.reload();
                    } catch {
                        // Ignore a refused reload.
                    }
                }, autoReloadMs);
            }
        };

        const onRejection = event => {
            // A rejected promise is not a crash. One log line is enough.
            const reason = event && event.reason;
            ctx.log("crashHandler saw a rejected promise:", reason ? String(reason).slice(0, 120) : "unknown");
        };

        window.addEventListener("error", onError);
        window.addEventListener("unhandledrejection", onRejection);

        return () => {
            window.removeEventListener("error", onError);
            window.removeEventListener("unhandledrejection", onRejection);
            if (autoReloadTimer) clearTimeout(autoReloadTimer);
            autoReloadTimer = null;
            if (banner) banner.remove();
            banner = null;
            ctx.removeCss("crashHandler");
        };
    }
};
