# Presets

A preset is a named set of plugin option values. It is a small JSON file, so it
can be edited by hand, committed, or shared.

```json
{
    "name": "minimal",
    "description": "Only the quiet features. Safe for a slow computer.",
    "plugins": {
        "quickCss": { "enabled": true },
        "themes": { "enabled": true },
        "messageLogger": {
            "enabled": true,
            "deleteStyle": "text",
            "ignoreBots": true
        }
    }
}
```

Rules:

* `plugins.<name>.enabled` is the switch.
* Every other key in that object is the value of one plugin option.
* A plugin that the preset does not name keeps its current values.
* A preset never changes `safeMode`.

The three files here are built into the program, so these commands work on a
computer that has no copy of this repository:

```sh
RiftCordInstaller preset list                 # what is available
RiftCordInstaller preset apply vencord        # write the values
RiftCordInstaller preset apply vencord --dry-run
RiftCordInstaller preset apply --from my.json
```

`apply` merges into `settings/settings.json`. Discord applies plugin switches
at once; a changed plugin option is read the next time its plugin starts.

## The three presets

| Name | What it does |
| --- | --- |
| `minimal` | Quiet features only: themes and quick CSS, no logging, no badges |
| `vencord` | The switches a typical Vencord install has, so an import feels normal |
| `full` | Every plugin on, for trying the whole set |

## Your own presets

Put a `.json` file in the `presets` folder of your data folder
(`RiftCordInstaller path` prints it). A file there wins over a built-in preset
with the same name. The same rules apply: only the plugins you name change.
