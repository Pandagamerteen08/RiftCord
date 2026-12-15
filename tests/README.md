# Tests

```sh
node --test tests/
```

Two test files, with different jobs.

## plugins.test.js - the shape of a plugin

Checks every folder in `plugins/` without starting Discord:

* the file loads, and it has `name`, `displayName`, `description`, `authors`
  and `start`;
* the settings id is the folder name with a lower-case first letter, except the
  names in [../docs/NAMES.md](../docs/NAMES.md);
* no two plugins share an id;
* the file is plain CommonJS: `"use strict"`, no `import`, no `export`, no JSX;
* the file is not a network client, unless its id is on the list below;
* `docs/NAMES.md` lists exactly the folders that exist.

## plugin-run.test.js - the start/stop life of a plugin

Runs every plugin in a **fake Discord** (`tests/harness/`), never in a real one:

* `harness/discord-mock.js` gives a stub `window` and `document`, stub browser
  classes (`MutationObserver`, `AudioContext`, `WebSocket`, `fetch`, and so on),
  tracked timers, and a webpack module graph with plausible stores (`getChannel`,
  `getCurrentUser`, `getMessage`, `can`, `sendMessage`, the Flux dispatcher ...).
* `harness/run-plugin.js` gives the plugin the same `ctx` the runtime gives it
  (`dataDir`, `fs`, `path`, `log`, `webpack`, `css`, `removeCss`, `react`,
  `patch`, `waitFor`, `getOptions`, `option`), calls `start(ctx)`, waits a
  moment, calls the cleanup, then `ctx.undo()`.

Every plugin is started, stopped, and then started and stopped again (the
toggle). A plugin fails when, in either run:

* `start(ctx)`, the cleanup or `ctx.undo()` throws;
* a `ctx.patch` wrapper is still on its target after stop;
* a `setInterval`, animation frame loop or idle callback it made is still alive
  after stop;
* a `MutationObserver` is still connected after stop;
* a `window` or `document` listener it added is still registered after stop;
* a style it added with `ctx.css` is still in the page after stop;
* a timer callback or a `waitFor` callback threw.

The test file also runs the harness against three fake plugins (one that throws,
one that leaks everything, one that is clean) so the checks are proven to catch
what they say they catch.

**What a pass means:** the plugin starts and stops cleanly, and switching it
off leaves nothing behind. **What it does not mean:** the plugin works. The fake
Discord has no real Discord DOM and its stores return fixed sample data. Real
behaviour needs a real client.

## Skip list

`SKIP` in `plugin-run.test.js` holds plugins that must not be started in the
harness, with the reason, which is also written in the table below. Keep it
short. A real bug is not a skip reason: a failing test names the plugin so the
bug gets fixed.

| Plugin | Reason | 
| --- | --- |
| _(none)_ | |

## Known failure right now

`PinDms` fails this test, and the failure is real, not a mock gap:

```
PinDms (pinDms): start: setInterval still running after stop (1);
start: waitFor callback threw - ReferenceError: Cannot access 'timer' before initialization
```

The cause is in `plugins/PinDms/index.js`: the `ctx.waitFor` callback does
`timer = setInterval(render, 1000)` at line 369, but `let timer = null;` is at
line 375. The predicate is true at once, so the callback runs before `timer` is
declared. The interval is created, the assignment throws, and the handle is
lost, so the plugin can never clear it. In a real client the error is caught by
the runtime and only logged, which hides it. The fix is one line: declare
`let timer = null;` before the `ctx.waitFor` call.

## What the regex checks do and do not catch

The CommonJS check removes comments, strings and template bodies, then looks for
`import`, `export` and tag-like code. A cleverly written plugin hides from it,
and a comparison such as `a < b` does not trip it. It catches the usual mistake,
not every mistake.

## The network list

`NETWORK_ALLOWED` in `plugins.test.js` names the plugins that may call `fetch`
or `XMLHttpRequest`, and why. Being on that list means the network use was
written on purpose. It is not a claim that the plugin is safe.

| Plugin | What it talks to |
| --- | --- |
| addAttachments | the upload URL Discord hands out |
| clearURLs | the ClearURLs rule list, once |
| clientTheme | Discord's own stylesheet |
| copyFileContents | an attachment on Discord's CDN |
| dearrow | the DeArrow service |
| decor | the Decor avatar service |
| gifProviderSwitcher | Tenor and Giphy |
| musicRichPresence | Last.fm or ListenBrainz, with the user's key |
| openInApp | a short link, HEAD only |
| reactErrorDecoder | React's error page |
| reviewDB | the ReviewDB service, read-only |
| translate | the translation endpoint |
| usrbg | the USRBG banner list |
| xsOverlay | an avatar image, to send to XSOverlay |

A new plugin that needs the network has to add one line to that list, with a
reason, and one row to this table. If a plugin stops using the network, remove
the line: a second test fails on a stale entry.
