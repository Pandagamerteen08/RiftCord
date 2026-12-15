# How RiftCord is built

## The two Discords

Discord runs two clients in 2026.

| Client | Built with | What a mod can touch |
| --- | --- | --- |
| Today's Discord (Electron) | JavaScript in Electron | The JavaScript, the CSS and the Electron main process |
| Discord Phoenix | Rust and GPUI | A compiled program. No JavaScript, no CSS, no stable binary interface |

Vencord works only with the first one. It replaces `resources/app.asar` with a
small file that loads Vencord's patcher, then rewrites Discord's JavaScript
with regular expressions at runtime.

RiftCord does not depend on one of the two. It has two modes behind one
program:

```
                 +---------------------------+
                 |   RiftCordInstaller.exe  |
                 |  Rust. No dependencies.   |
                 +------------+--------------+
                              |
         +--------------------+--------------------+
         |                                         |
  Electron mode                              Phoenix mode
  (today)                                    (next batch)
         |                                         |
  loader in resources/app                   local traffic proxy
  + preload hook                            + in-process hooks
  + JavaScript plugins                      + Rust plugins, WASM packages
         |                                         |
         +--------------------+--------------------+
                              |
                    One settings file
                    One plugin list
                    One import from Vencord
```

## Why the plugins are JavaScript on Electron and Rust on Phoenix

Plugin code runs where Discord's logic runs. On Electron that is JavaScript:
a Rust plugin cannot patch a JavaScript function in another process without
writing a JavaScript bridge anyway. On Phoenix there is no JavaScript, so the
plugins must be Rust, or WASM packages that a Rust host loads.

The installer, the updater, the settings file, the network layer and the
Phoenix side are all Rust. Only the Electron plugin runtime is JavaScript.
That keeps the heavy parts native and the moddable parts in the language of
the app it patches.

## What `RiftCordInstaller install` does

1. Find `resources/app.asar` for the chosen channel.
2. If no mod is installed, rename `app.asar` to `_app.asar`.
3. Write a small `resources/app/` folder:
   * `package.json` with `main: index.js`
   * `index.js` that sets `RIFTCORD_DATA` and loads `runtime/main/patcher.js`
4. Write the runtime files to `%APPDATA%\RiftCord\runtime`.

Electron starts `resources/app` when the folder exists, so our `index.js` runs
first. It hooks the window options, swaps the preload script and then starts
`_app.asar` with `require`, so Discord runs its own code unchanged.

`RiftCordInstaller uninstall` removes `resources/app` and renames `_app.asar` back to
`app.asar`. Discord is then byte for byte the same as before.

Nothing is written into `app.asar` itself. That is why a removal always works,
even after a broken release.

## Files

| File | Process | Job |
| --- | --- | --- |
| `runtime/main/patcher.js` | Electron main | Find the real archive, hook windows, start Discord |
| `runtime/main/settings.js` | Electron main | Read and write `settings.json` |
| `runtime/main/features.js` | Electron main | Window and process features |
| `runtime/preload/preload.js` | Preload | Load Discord's preload, expose the bridge, load the renderer |
| `runtime/renderer/index.js` | Renderer | Plugin manager and the settings button |
| `runtime/renderer/webpack.js` | Renderer | Find Discord's webpack modules |
| `runtime/renderer/plugins/*.js` | Renderer | The plugins |
| `runtime/ui/panel.*` | Own window | The settings window |

## Resilience

* **Safe mode.** `safeMode: true` in `settings.json` starts Discord with no
  RiftCord code at all. One edit, one restart, Discord is clean.
* **Discord updates.** A Discord update adds a new `app-<version>` folder and
  leaves the old one alone. The new folder is clean, so Discord starts
  unmodified. `RiftCordInstaller install` picks the newest folder and patches it again.
  The next batch adds an automatic re-patch on start, the same idea as
  Vencord's `persistAfterDiscordUpdates`.
* **Take over.** If Vencord or another mod already holds the slot, RiftCord
  stops and explains. `--take-over` is the explicit second step.
* **No archive building.** RiftCord never writes an `asar` file, so a change
  in the archive format cannot break the installer.

## Phoenix mode (next batch)

Phoenix has no JavaScript to patch, so RiftCord uses two layers:

1. **Network layer.** A local proxy that reads Discord's REST and Gateway
   traffic and changes what the plugins need. Most Vencord plugins are
   client-side filters of server data, so they move here with no UI at all.
2. **Process layer.** Hooks inside the Phoenix program for themes, the settings
   tab and menus. These need per-build signatures, so they are signed updates
   and never block the network layer.

The mode is chosen by `RiftCordInstaller doctor`: if the Phoenix data folder exists, the
program reports Phoenix and plans the network layer. The switch is automatic,
and the settings file is the same file, so plugin choices carry over.
