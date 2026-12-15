# RiftCord

RiftCord adds plugins and themes to Discord. It works with the Discord you
have now, and it is built to keep working when Discord switches to Phoenix.

RiftCord is free software under the GPL-3.0-or-later licence.

## What works now (0.1.0)

* Finds Discord Stable, PTB, Canary and Development on Windows, macOS and Linux.
* Adds the RiftCord loader to Electron Discord, and removes it cleanly.
* Keeps the original `app.asar` safe, so removal always brings Discord back.
* Loads plugins and applies changes while Discord runs.
* Built-in features: `quickCss`, `themes`, `enableDevtools`,
  `disableBackgroundOptimization`, `winCtrlQ`.
* 161 ported Vencord plugins in `plugins/`, one folder each. See
  [docs/NAMES.md](docs/NAMES.md) for the name of every one.
* Opens a settings window with plugin switches.
* Imports plugin switches from Vencord, Equicord or Vesktop.
* Safe mode, so one bad plugin cannot lock you out of Discord.

## Plan

The agreed plan for the remix work - plugin option controls, presets, new
plugins, theme import and portable packages - is in
[docs/PLAN.md](docs/PLAN.md).

## Not done yet

* Phoenix mode. The POST/PUT proxy and the in-process hooks come next.
* A run in Discord for each port. All 161 plugins are in `plugins/` and load,
  but each one was written from Vencord's source and not yet seen working in
  the app. See [docs/PARITY.md](docs/PARITY.md).
* Plugin option controls in the settings window.
* Plugin install from a list inside the settings window.

## Plugins

`plugins/<Name>/index.js` is one plugin. The folder name is what you see in
the settings window. The name inside the file (`messageLogger`) is the key in
`settings.json`, so a Vencord settings file still applies.

A plugin exports `{ name, displayName, description, authors, start(ctx) }`.
`start` returns a cleanup function. A new plugin goes in `plugins/`, then in
`payload::PLUGINS` in `crates/riftcord-core/src/payload.rs`.

## Build

You need Rust 1.80 or newer. There are no other dependencies.

```sh
cargo build --release
```

The program is `target/release/riftcord`.

## Use

```sh
riftcord doctor               # what is on this computer
riftcord install              # load RiftCord into Discord
riftcord install --dry-run    # show the steps, change nothing
riftcord uninstall            # put Discord back
riftcord import               # copy Vencord settings
```

Restart Discord after `install` or `uninstall`.

## Where files live

| What | Path |
| --- | --- |
| Program files | `%APPDATA%\RiftCord` (`~/Library/Application Support/RiftCord`, `~/.config/RiftCord`) |
| Settings | `settings\settings.json` in that folder |
| Themes | `themes\*.css` |
| Quick CSS | `quickCss.css` |
| Log | `logs\riftcord.log` |
| Loader in Discord | `resources\app\` next to the original `_app.asar` |

## How it behaves on a Discord update

Discord replaces its `app-<version>` folder on update. The new folder is
clean, so RiftCord stops loading until you run `riftcord install` again.
`riftcord` remembers the resource folder in `install.json`, so one command
puts it back. The next batch adds the same re-patch on start that Vencord has.

## Licence

GPL-3.0-or-later. RiftCord ports logic from Vencord, which is
GPL-3.0-or-later. See `LICENSE`.
