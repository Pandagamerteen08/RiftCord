"use strict";
// Start, stop and toggle every plugin in a fake Discord.
//
//   node --test tests/
//
// This does NOT start Discord and does NOT touch a real Discord client. It
// uses the small fake in tests/harness/discord-mock.js: a DOM stub, tracked
// timers, and a webpack module graph with plausible stores. That is enough to
// run a plugin's start(ctx), its cleanup and the runtime's ctx.undo().
//
// A plugin passes when, twice in a row (start and toggle):
//   * start(ctx) does not throw
//   * the cleanup and ctx.undo() do not throw
//   * no ctx.patch wrapper is still in place after stop
//   * no setInterval, animation frame loop or idle callback it created is
//     still alive after stop
//   * no MutationObserver is still connected, no window/document listener is
//     still registered and no style it added is still in the page
//   * no timer callback and no waitFor callback threw
//
// A pass proves start/stop hygiene only. It does not prove behaviour: that
// still needs a real client.

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const { startStop } = require("./harness/run-plugin.js");

const ROOT = path.join(__dirname, "..");
const PLUGINS = path.join(ROOT, "plugins");

/**
 * Plugins that are not started in this test. Keep this list short and put the
 * reason in tests/README.md. A real bug does not belong here: a failing test
 * names the plugin so the bug gets fixed.
 */
const SKIP = new Map([]);

function pluginFolders() {
    return fs
        .readdirSync(PLUGINS, { withFileTypes: true })
        .filter(entry => entry.isDirectory())
        .map(entry => entry.name)
        .filter(name => fs.existsSync(path.join(PLUGINS, name, "index.js")))
        .sort();
}

test("the harness catches a plugin that throws, leaks a timer, a listener or an observer", async () => {
    const throwing = {
        name: "throwsInStart",
        displayName: "ThrowsInStart",
        start() {
            throw new Error("boom");
        }
    };
    const first = await startStop(throwing, { settleMs: 3, afterStopMs: 2 });
    assert.strictEqual(first.ok, false, "a throwing plugin must fail");
    assert.match(first.failures.join("\n"), /start\(\) threw - Error: boom/, "the throw must be named");

    const leaky = {
        name: "leaksEverything",
        displayName: "LeaksEverything",
        start() {
            setInterval(() => {}, 25);
            new MutationObserver(() => {}).observe({});
            document.addEventListener("keydown", () => {});
            window.addEventListener("focus", () => {});
            document.createElement("style").remove();
            return () => {
                // Forgets to clear anything.
            };
        }
    };
    const second = await startStop(leaky, { settleMs: 3, afterStopMs: 2 });
    assert.strictEqual(second.ok, false, "a leaking plugin must fail");
    const text = second.failures.join("\n");
    assert.match(text, /setInterval still running after stop/);
    assert.match(text, /MutationObserver left connected after stop/);
    assert.match(text, /listener left after stop \(/, "the listener leak must be named");
    assert.match(text, /document:keydown/);
    assert.match(text, /window:focus/);

    const clean = {
        name: "cleanPlugin",
        displayName: "CleanPlugin",
        start(ctx) {
            const style = ctx.css("cleanPlugin", "body{color:red}");
            void style;
            return () => ctx.removeCss("cleanPlugin");
        }
    };
    const third = await startStop(clean, { settleMs: 3, afterStopMs: 2 });
    assert.strictEqual(third.ok, true, "a clean plugin must pass: " + third.failures.join("; "));
});

test("the skip list only names real plugin folders and gives a reason", () => {
    const folders = pluginFolders();
    for (const [folder, reason] of SKIP) {
        assert.ok(folders.includes(folder), "skip list names a folder that is not a plugin: " + folder);
        assert.ok(typeof reason === "string" && reason.length > 10, "skip reason missing for " + folder);
    }
});

test("every plugin starts, stops and toggles cleanly in the fake Discord", async t => {
    const folders = pluginFolders();
    assert.ok(folders.length > 0, "no plugin folders found");

    const failures = [];
    let passed = 0;
    let skipped = 0;

    for (const folder of folders) {
        if (SKIP.has(folder)) {
            skipped++;
            continue;
        }
        let result;
        try {
            result = await startStop(folder, { settleMs: 12, afterStopMs: 4 });
        } catch (error) {
            failures.push(folder + ": the harness itself failed - " + String(error && error.stack ? error.stack.split("\n").slice(0, 3).join(" | ") : error));
            continue;
        }
        if (result.ok) {
            passed++;
        } else {
            failures.push(folder + " (" + (result.id || "no id") + "): " + result.failures.join("; "));
        }
    }

    t.diagnostic("plugins clean: " + passed + " of " + folders.length + ", skipped: " + skipped + ", failed: " + failures.length);
    for (const failure of failures) t.diagnostic(failure);

    assert.deepStrictEqual(failures, [], "plugins that did not start and stop cleanly:\n" + failures.join("\n"));
});
