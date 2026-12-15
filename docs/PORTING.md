# How to port one Vencord plugin

This is the rule book for every port. Follow it exactly. Vencord is
GPL-3.0-or-later and RiftCord is GPL-3.0-or-later, so the licence matches.

## 1. Where the file goes

One folder per plugin, under `plugins/`:

```
plugins/<FolderName>/index.js
```

* Folder name = the plugin id with a capital first letter (`messageLogger` ->
  `MessageLogger`). A few ids have their own capitals: `noF1` -> `NoF1`,
  `usrbg` -> `USRBG`, `customRPC` -> `CustomRPC`, `f8break` -> `F8Break`,
  `ircColors` -> `IrcColors`, `vcDoubleClick` -> `VcDoubleClick`,
  `gifProviderSwitcher` -> `GifProviderSwitcher`, `vencordToolbox` ->
  `VencordToolbox`, `dontRoundMyTimestamps` -> `DontRoundMyTimestamps`.
* `name` inside the file = the Vencord plugin name with a lower-case first
  letter (`messageLogger`). This is the settings key, so an imported Vencord
  settings file still works. Never change it.
* `displayName` = the folder name.

If the plugin only has a platform folder in Vencord, such as
`betterYoutubeEmbeds.desktop` or `shikiCodeblocks.desktop`, drop the suffix:
the id is `betterYoutubeEmbeds`.

## 2. File shape

```js
"use strict";
// Port of Vencord's <plugin> (GPL-3.0-or-later).
// <one or two lines: what it does and which Discord module it uses>

module.exports = {
    name: "exampleId",
    displayName: "ExampleFolder",
    description: "One line for the settings window.",
    authors: ["Vendicated and Vencord contributors", "RiftCord"],
    start(ctx) {
        // ...
        return () => { /* undo everything */ };
    }
};
```

Rules:

* CommonJS only. No `import`, no TypeScript, no JSX, no build step.
* The only allowed dependencies are Node's `fs` and `path`, plus `ctx`.
* Never throw while the file loads. A missing Discord module logs one line and
  leaves Discord alone.
* No timers or observers that outlive the plugin. Return a cleanup, or register
  the undo with `ctx.waitFor` / `ctx.patch`, which run on stop.
* Keep it under about 200 lines. Small and honest beats big and fragile.

## 3. The tools a plugin gets (`ctx`)

```
ctx.dataDir   the RiftCord data folder
ctx.fs        Node's fs
ctx.path      Node's path
ctx.log(...)  one line to console and to logs/riftcord.log
ctx.webpack   .find(fn) .findAll(fn) .findByProps(...names) .findByCode(code) .modules()
ctx.css(id, text) / ctx.removeCss(id)
ctx.react()   Discord's React module, or null while Discord starts
ctx.patch(target, key, {before, after, instead})   returns unpatch, undone on stop
ctx.waitFor(predicate, callback, {interval, timeout})  returns cancel, cancelled on stop
ctx.getOptions()   the plugin entry from settings/settings.json
ctx.option(key, fallback)
```

`ctx.patch` handlers:

* `before(args)` runs first; return a value to skip the original.
* `after(args, result)` runs after; return a value to replace the result.
* `instead(args, original)` replaces the call.

Always look Discord's modules up inside `ctx.waitFor`, never at load time.

## 4. Settings

Keep Vencord's option keys. Examples: `ignoreUsers`, `hideUnreads`, `timezone`,
`openInApp`. Read them with `ctx.option(key, fallback)`. A key that does not
exist in Vencord must not be invented, because an import would not carry it.

Option types in Vencord (switch, slider, select, text) become plain reads:
`!!ctx.option("x", true)`, `Number(ctx.option("n", 20))`,
`String(ctx.option("s", "a"))`.

## 5. How to read the Vencord source

In Git Bash on Windows:

```sh
curl -s https://api.github.com/repos/Vencord/Vencord/contents/src/plugins/<name>
curl -s https://raw.githubusercontent.com/Vencord/Vencord/main/src/plugins/<name>/index.tsx
curl -s https://raw.githubusercontent.com/Vencord/Vencord/main/src/plugins/<name>/index.ts
```

The API listing gives the real file names. Some plugins keep extra files
(`style.css`, `utils.ts`, `settings.ts`). Read the ones the plugin needs.

Discord module names to reuse: Vencord's `findByProps("...")` calls show the
exact property names. Copy those names into `ctx.webpack.findByProps(...)`.

## 6. What is different from Vencord

| Vencord | RiftCord |
| --- | --- |
| Source patcher rewrites Discord code | No source rewrite. Patch a function on a module object with `ctx.patch` |
| `definePluginSettings` UI | `ctx.option(key, fallback)`; the settings window only shows switches for now |
| React component patch (`patchComponent`) | `ctx.react()` and DOM, or skip and say so |
| Context menu patch | A small DOM overlay, or skip and say so |
| Settings components | Not possible yet |
| `@webpack/common` imports | `ctx.webpack` lookups |

If a feature needs a React component replacement or a context menu item and no
safe way exists, skip that part and say so in the report. Do not fake it.

## 7. Rules that keep the account safe

* Local behaviour only. What this client draws and what the user presses.
* No token, no self-bot, no scraping other users, no server-side bypass.
* A plugin that only worked because Discord had a feature that is gone gets an
  honest no-op `start` that logs one line.
* Third-party services: keep the user's own key in settings, and do nothing
  without it.

## 8. Checks before you report

```sh
node --check plugins/<FolderName>/index.js
node -e 'const p=require("./plugins/<FolderName>/index.js"); console.log(p.name, p.displayName, typeof p.start)'
```

Both must pass. Then report, in at most 8 lines:

1. the files you created
2. the two check results
3. the option keys you kept
4. each part you could not port, in a few words

Do not edit any other file. Do not edit `docs/`, `runtime/`, `crates/` or
another plugin. The payload list and `PARITY.md` are updated by the main agent
after all ports land.
