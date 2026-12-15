# RiftCord

RiftCord adds plugins and themes to Discord. It works with the Discord you have
now, and it is built to keep working when Discord switches to its new Rust
client, Phoenix.

One file does the install: **RiftCordInstaller**. It never edits Discord's
`app.asar`. It keeps the real file safe beside the loader, so an uninstall
always puts Discord back exactly as it was.

RiftCord is free software under the GPL-3.0-or-later licence.

## Install

1. Run `RiftCordInstaller.exe install` (on Linux or macOS: `RiftCordInstaller install`).
2. Restart Discord.

To take the place of Vencord, add `--take-over`. Vencord's own files are left
alone.

To go back to plain Discord, run `RiftCordInstaller uninstall` and restart.

The installer is unsigned, so Windows SmartScreen shows a warning. Click "More
info", then "Run anyway".

## What it does

* Finds Discord Stable, PTB, Canary and Development on Windows, macOS and Linux.
* Adds the RiftCord loader to Electron Discord, and removes it cleanly.
* **161 plugins** in `plugins/`, one folder each. That is every desktop plugin
  from Vencord, with the same settings ids, so a Vencord `settings.json` still
  applies. See [docs/CATALOGUE.md](docs/CATALOGUE.md) for the full list.
* Imports plugin switches and options from Vencord, Equicord or Vesktop.
* A settings window with a switch for every plugin. Open it with the "R"
  button in the corner of Discord.
* Built-in features: Quick CSS, themes, devtools on Stable, no background
  throttling, and Control+Q to quit on Windows.
* Presets: `minimal`, `standard` and `full`. One command sets every switch.
* Plugin options: open "Options" under a plugin in the settings window to
  change its switches, numbers and text without editing a file.
* Three plugins written for RiftCord: MessageDrafts, ChannelNotes and
  QuickSwitcherPlus.
* An installer window: run `RiftCordInstaller.exe` with no arguments for a
  dialog with Install, Uninstall and Cancel.
* Themes: every `.css` file in the themes folder loads and reloads on edit.
  Start from `themes/starter.css`.
* Lazy plugin start: Discord draws first, then plugins start one idle slot at a
  time. This keeps memory and CPU low at start.
* Safe mode, so one bad plugin cannot lock you out of Discord.

## Commands

| Command | What it does |
| --- | --- |
| `RiftCordInstaller doctor` | Show every Discord install on this computer |
| `RiftCordInstaller install` | Load RiftCord into Discord |
| `RiftCordInstaller install --dry-run` | Show the steps, change nothing |
| `RiftCordInstaller install --take-over` | Replace Vencord or another mod |
| `RiftCordInstaller uninstall` | Put Discord back |
| `RiftCordInstaller status` | Short status of every install |
| `RiftCordInstaller import` | Copy Vencord settings into RiftCord |
| `RiftCordInstaller preset list` | List the presets |
| `RiftCordInstaller preset apply <name>` | Apply a preset to your settings |
| `RiftCordInstaller path` | Print the RiftCord data folder |
| `RiftCordInstaller version` | Print the version |

## Plugins

A plugin is one folder: `plugins/<Name>/index.js`. The folder name is what the
settings window shows (`MessageLogger`). The name inside the file is the key in
`settings.json` (`messageLogger`). The whole list of pairs is in
[docs/NAMES.md](docs/NAMES.md).

Each port does more than the Vencord original: it keeps Vencord's options and
adds a few of its own, plus one extra behaviour.

### Add your own plugin

The RiftCord plugins folder in your data folder holds every plugin that ships with RiftCord. Drop your own folder next to them:

```
%APPDATA%\RiftCord\plugins\MyPlugin\index.js
```

It loads at the next Discord start. No rebuild, no installer run. A
`plugin.json` next to it can hold `id`, `displayName`, `description`, `authors`
and `version`. An example:

```json
{
    "id": "myPlugin",
    "displayName": "MyPlugin",
    "description": "What my plugin does.",
    "authors": ["Your name"],
    "version": "1.0.0"
}
```

Turn it on by adding `"myPlugin": { "enabled": true }` under `plugins` in
`settings.json`.

## Themes

Put a `.css` file in the themes folder in your data folder. RiftCord loads
every one and reloads it when it changes. To build your own, copy
`themes/starter.css`. For imports, BetterDiscord files and asking a theme
author for permission, see [docs/THEMES.md](docs/THEMES.md).

## Where files live

| What | Path |
| --- | --- |
| Installer | `RiftCordInstaller` next to where you put it |
| Program files | `%APPDATA%\RiftCord` (`~/Library/Application Support/RiftCord`, `~/.config/RiftCord`) |
| Settings | `settings\settings.json` in that folder |
| Themes | `themes\*.css` |
| Quick CSS | `quickCss.css` |
| Your plugins | `plugins\<Name>\index.js` |
| Log | `logs\riftcord.log` |
| Loader in Discord | `resources\app\` next to the original `_app.asar` |

## After a Discord update

Discord replaces its `app-<version>` folder on update, so RiftCord stops
loading until you run `RiftCordInstaller install` again. It remembers the
resource folder, so one command puts it back.

## Build

You need Rust 1.80 or newer. There are no other dependencies.

```sh
cargo build --release
```

The installer is `target/release/RiftCordInstaller` (`RiftCordInstaller.exe` on
Windows). Every plugin is inside it. To check the code: `cargo test` and
`node --test tests/`.

## Docs

* [docs/CATALOGUE.md](docs/CATALOGUE.md) - every plugin and what it does
* [docs/NAMES.md](docs/NAMES.md) - folder name and settings id of every plugin
* [docs/PARITY.md](docs/PARITY.md) - every Vencord plugin and its stage
* [docs/PLAN.md](docs/PLAN.md) - the plan for the remix work
* [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) - how the two modes work
* [docs/THEMES.md](docs/THEMES.md) - themes and permission
* [docs/PORTING.md](docs/PORTING.md) - how a port is written

## Licence

GPL-3.0-or-later. RiftCord ports logic from Vencord, which is also
GPL-3.0-or-later. See `LICENSE`.
