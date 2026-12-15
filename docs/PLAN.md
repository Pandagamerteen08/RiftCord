# RiftCord remix plan

Status: agreed, step 1 not started. The parts marked **done** are in the
repository now.

The brief asks for a remix: every Vencord plugin, more adjustable, plus new
plugins, a portable package for three operating systems, and a clean
repository. This file is the plan we follow before the code grows.

## 1. Name

**Decided: the name stays `RiftCord`.** "Bencord" came from a speech-to-text
slip, so nothing is renamed. The folder, the repository, the binary, the data
folder (`%APPDATA%\RiftCord`) and the settings path all keep the name they have
today.

## 1a. Decisions already taken

These are fixed, and the rest of this file follows them.

| Topic | Decision |
| --- | --- |
| Name | RiftCord, no rename |
| Plugin options | Real controls in the settings window, from a schema in each plugin |
| Installer | Portable zip or tar with a small script per OS |
| Code signing | No certificates yet, so builds are unsigned and said to be unsigned |
| FakeNitro | Local rendering only, nothing that pretends the account has Nitro |
| Phoenix | Finish Electron parity first; Phoenix when a build can be tested |
| New plugins | MessageDrafts, ChannelNotes, QuickSwitcherPlus first, then more |
| Settings window | Stays the Electron window |
| Binary name | `RiftCordInstaller`, one word, in the repo root build output |
| Installer size | Grow with features, never with padding |
| Third-party plugins | Folders in the data folder, loaded at runtime, optional `plugin.json` |
| "More" per plugin | Extra options, plus one extra behaviour that Vencord does not have |
| Plugin start | One idle slot at a time, to keep RAM low |
| README | Rewritten for people who want to install it |
| First work inside the repo | Assets, tests, presets, example themes, catalogue page, Phoenix crate |
| First "more" group | MessageLogger, FakeNitro, SpotifyControls, VoiceMessages, ServerInfo |

## 2. What "remix" means here

Discord's rules and the safety of your account come first. Three lines are firm:

1. No token theft, no self-botting, no scraping of other users' data.
2. No server-side bypass. Everything is local: what your client draws and what
   it sends when you press a button.
3. FakeNitro stays a local renderer. It does not make Discord believe you own
   Nitro, and it does not unlock server-side perks.

Inside those lines there is a lot of room. Every port gets:

* **An options schema.** A plugin declares its settings, so the settings window
  can draw real controls (switch, slider, choice, text list) instead of one on/off
  switch. Same keys as Vencord, so an import still works.
* **Presets.** A named set of option values, saved in `config/presets/*.json`.
  `riftcord preset apply minimal` writes the values and restarts nothing.
* **A safe default.** A plugin starts in the state Vencord uses, unless the
  preset says otherwise.

## 3. Plugin model

Today one plugin is one file:

```js
module.exports = {
    name: "messageLogger",
    displayName: "MessageLogger",
    description: "...",
    authors: [...],
    start(ctx) { /* returns cleanup */ }
};
```

The remix adds one field, `settings`:

```js
settings: [
    { key: "deleteStyle", type: "choice", default: "text",
      label: "Deleted message style", choices: ["text", "overlay", "none"] },
    { key: "ignoreUsers", type: "idList", default: [],
      label: "Users to ignore" },
    { key: "maxPerChannel", type: "number", default: 100, min: 10, max: 1000 }
]
```

The settings window reads this list and draws the controls. `ctx.option(key)`
keeps working, so a plugin body does not change. A port only gains the schema.

Types: `switch`, `choice`, `number`, `text`, `idList`, `color`, `keybind`.

## 4. FakeNitro, expanded safely

Local only, and each part is a switch:

| Feature | How | Rule |
| --- | --- | --- |
| Custom emoji anywhere | send as a link, draw at the size you pick | local text, no fake permission |
| Sticker as image | send the sticker PNG, size selectable | local text |
| Emoji picker bypass | let the picker show every server's emoji | local UI |
| Theme colours in client | apply your own theme colours | local CSS |
| Stream quality list | show the higher list, keep the stream local | local UI |
| Upload quality names | show the names, keep the file as it is | local UI |
| Profile and banner preview | draw a preview, never claim an upload | local UI only |

What it will not do: unlock server-side emoji in a server that blocks them,
change your account's Nitro state, or touch billing. The README will say this in
one line.

## 5. Phoenix mode

`RiftCordInstaller doctor` already finds the Phoenix data folder (it is on this PC now).
Phoenix is Rust and GPUI, so there is no JavaScript to patch. The plan keeps two
layers, and the second one waits for a release build:

1. **Network layer (Rust).** A local proxy for Discord's REST and Gateway
   traffic. It filters and rewrites what the client sees. This is where
   client-side filters belong: hidden channels, platform badges, presence
   tweaks.
2. **Process layer (Rust, signed per build).** Themes, the RiftCord tab and
   menus, through hooks that need per-build signatures.

Both layers read the same `settings.json`. A switch you set on Electron keeps
its value on Phoenix.

Question 6 asks how far to go now, before Phoenix ships.

## 6. Themes

* **Import.** Read a `.css` file, a BetterDiscord `.theme.css` with its
  `@name`/`@version` comment block, or a Vencord theme folder.
* **Variables.** Resolve `@import` to a local file, and keep `--custom-*`
  variables working.
* **Build.** `riftcord theme new <name>` makes a starter file with the colour
  variables Discord uses, and `riftcord theme check <file>` warns about the
  class names Discord changed.
* **Share.** `docs/THEMES.md` gets a template message for asking a theme author
  for permission to port, and a credit block that goes at the top of every
  ported file.

## 7. Installer

One binary, one install per OS. CI builds all three (see `.github/workflows/ci.yml`).
The decision is a portable package and a small script, not a native installer:
no admin rights, no certificate, no build that differs per OS.

| OS | Package | Notes |
| --- | --- | --- |
| Windows | `.zip` with `RiftCordInstaller.exe` and `install.cmd` | unsigned, SmartScreen shows a warning |
| Linux | `.tar.gz` with `install.sh` | no root needed, user install |
| macOS | `.tar.gz` with `install.sh` | unsigned, so right-click > Open the first time |

`RiftCordInstaller install` stays the one action that touches Discord. An
uninstall always puts `app.asar` back. A native installer for any OS is a later
step, and only if the portable package turns out to be awkward for people.

## 8. Binary size

The release binary carries all 161 plugins and it runs. It is not a stub:

```
$ ./target/release/RiftCordInstaller.exe version
RiftCord 0.1.0
$ ./target/release/RiftCordInstaller.exe doctor
Discord  engine: phoenix ...
Discord  engine: electron  version: 1.0.9273  state: Vencord
Vencord settings: C:\Users\Panda\AppData\Roaming\Vencord\settings\settings.json
```

It is small because it has no dependencies (one Rust crate tree, no `clap`, no
`serde`), the JavaScript is stored as text and written at install time, and the
release profile uses `lto`, `strip` and `opt-level = "s"`. A bigger size would
come from a GUI toolkit, which the installer does not need. If you want a
larger, self-contained build, that is a different decision (a GUI settings app
in Rust), and question 8 covers it.

## 9. Repository layout

**done** = already in the repository today.

```
RiftCord/
├── .gitattributes                  done  language detection, line endings
├── .gitignore                      done  only /target/
├── .github/
│   ├── workflows/ci.yml            done  build + test on Windows, Linux, macOS
│   ├── ISSUE_TEMPLATE/
│   │   ├── bug_report.md           done
│   │   └── plugin_request.md       done
│   └── PULL_REQUEST_TEMPLATE.md    done
├── Cargo.toml, Cargo.lock          done
├── LICENSE                         done  GPL-3.0-or-later
├── README.md                       done
├── crates/
│   ├── riftcord-core/              done  detect, install, import, json, paths, payload
│   │   └── src/…                   next: options.rs, presets.rs, themes.rs
│   └── riftcord-cli/               done  doctor, install, uninstall, status, import, path
│       └── src/main.rs             next: preset, theme, repair
├── runtime/
│   ├── main/                       done  patcher.js, settings.js, features.js
│   ├── preload/                    done  preload.js
│   ├── renderer/                   done  index.js, webpack.js, patcher.js
│   │   └── plugins/                done  quickCss.js, themes.js, loader
│   └── ui/                         done  panel.html, panel.css, panel.js
├── plugins/                        done  24 folders, one per plugin
├── config/
│   ├── presets/                    next  minimal.json, full.json, your own
│   └── schema.example.json         next  an option schema, as a reference
├── docs/
│   ├── ARCHITECTURE.md             done
│   ├── PARITY.md                   done  all 170 Vencord plugins, by stage
│   ├── NAMES.md                    done  folder name <-> settings id
│   ├── PLAN.md                     done  this file
│   ├── THEMES.md                   next  import, build, ask for permission
│   └── PHOENIX.md                  next  the two Phoenix layers
└── target/                         ignored
```

## 10. Order of work

1. Option schema and the settings window controls. Without this, "more
   customizable" is only words.
2. Presets: three built-in sets, plus `riftcord preset`.
3. FakeNitro expansion, switch by switch.
4. The three new plugins: MessageDrafts, ChannelNotes, QuickSwitcherPlus.
5. Themes: import, build, check, and the permission template.
6. The next 24 Vencord plugins, then the rest of the list in `PARITY.md`.
7. Portable packages per OS, built in CI.
8. Phoenix network layer, when a Phoenix build can be tested.

## 11. Questions

Questions 1 to 8 are answered, and the answers are in section 1a. The rest can
wait; I will ask each one when the work reaches it.

1. ~~Keep the name `RiftCord`, or rename everything to `Bencord`?~~ Answered:
   keep RiftCord.
2. ~~Real controls in the settings window, or JSON only?~~ Answered: real
   controls.
3. ~~Portable zip/tar plus a script, or native installers?~~ Answered:
   portable.
4. ~~Code-signing certificates?~~ Answered: none, so builds are unsigned.
5. ~~FakeNitro: local rendering only, or the riskier parts?~~ Answered: local
   rendering only.
6. ~~Phoenix: network layer now, or Electron parity first?~~ Answered:
   Electron parity first.
7. ~~New plugins: which three custom ones do you want first?~~ Answered:
   MessageDrafts, ChannelNotes, QuickSwitcherPlus, then more after those.
8. ~~Settings app: keep the current Electron window, or build a Rust GUI
   window?~~ Answered: keep the Electron window.
9. Which Discord channel do you want tested first: Stable only, or all four?
10. Should `riftcord install` take over from Vencord automatically, or keep
    asking for `--take-over`?
11. Should RiftCord import Vencord themes on first run, or only settings?
12. Should the settings window show plugin option changes without a restart of
    Discord? (Today, plugin start is a restart; switches are live.)
13. Which preset should be the default: Vencord-like, minimal, or all on?
14. Do you want a tray icon with quick switches?
15. Should `riftcord` support portable mode (a settings folder next to the exe)?
16. Should the log rotate or cap at a size?
17. Do you want crash reports written to a file, and never sent anywhere?
18. User plugins: load any file in `plugins/`, or only ones with a signature
    and a manifest?
19. Should a plugin be able to declare a Discord version it needs, and show a
    warning instead of failing?
20. Do you want `docs/THEMES.md` to list the communities where theme authors
    are found, or only a message template?
21. Should theme import also convert BetterDiscord's `@import` of remote URLs
    into a local copy, or refuse it?
22. FakeNitro: which emoji size should be the default?
23. FakeNitro: should it also keep a fallback copy of sticker links in the log?
24. MessageLogger: keep a log file forever, or cap it by size?
25. MessageLogger: show a copy button for a deleted message's text?
26. Translate: is Google enough, or do you want a provider list with keys?
27. SpotifyControls: do you want the player in the account panel or above the
    server list?
28. ServerInfo: which extra fields matter to you (roles, invites, boosts)?
29. VoiceMessages: is WebM upload acceptable, or is Ogg worth the extra module?
30. Do you want an `riftcord self-update` command, or is a new zip enough?
31. Should the repository stay public, and should the README have screenshots?
32. Do you want a `CONTRIBUTING.md`, a code of conduct, or neither?
33. Version scheme: stay at 0.x until Phoenix support lands, or go 1.0 at
    Electron parity?
34. Do you want a build that includes debug symbols for bug reports?
35. Should the data folder be `RiftCord` even if the app is renamed `Bencord`,
    to keep existing settings in place?

## 12. Licence and credit

Vencord is GPL-3.0-or-later, and RiftCord is GPL-3.0-or-later, so ports are
allowed. Every ported file keeps a header that names the Vencord plugin, and
`README.md` credits Vencord. A theme port keeps its author's name and needs
that author's permission before it is shared in this repository.
