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

The command `riftcord preset apply <name>` copies the values into
`settings/settings.json`. Discord applies them at its next start; plugin
switches apply at once.

Planned presets:

| Name | What it does |
| --- | --- |
| `minimal` | Quiet plugins only: themes, quick CSS, no message logging |
| `vencord` | The same switches as a typical Vencord install |
| `full` | Every ported plugin on, with the safe default of each option |

`vencord` is the planned default, because an imported settings file is the
normal first run.
