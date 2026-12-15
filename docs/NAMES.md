# Plugin names

A RiftCord plugin has two names, and both matter.

* **Folder name** - plain words with capitals, such as `MessageLogger`. It is
  the folder under `plugins/` and the name the settings window shows.
* **Settings id** - the Vencord name with a lower-case first letter, such as
  `messageLogger`. It is the key in `settings/settings.json`, so an imported
  Vencord file keeps working.

Vencord adds a platform suffix to a few plugins, such as
`autoDndWhilePlaying.discordDesktop`. RiftCord drops the suffix, because the
desktop build has no other platform.

## Batch 1

| Folder name | Settings id | Vencord plugin |
| --- | --- | --- |
| AutoDndWhilePlaying | autoDndWhilePlaying | autoDndWhilePlaying.discordDesktop |
| BetterFolders | betterFolders | betterFolders |
| CallTimer | callTimer | callTimer |
| ClientTheme | clientTheme | clientTheme |
| FakeNitro | fakeNitro | fakeNitro |
| HiddenChannels | showHiddenChannels | showHiddenChannels |
| MessageLinkPreview | messageLinkEmbeds | messageLinkEmbeds |
| MessageLogger | messageLogger | messageLogger |
| NoReplyMention | noReplyMention | noReplyMention |
| PermissionViewer | permissionsViewer | permissionsViewer |
| PetPet | petpet | petpet |
| PlatformIndicators | platformIndicators | platformIndicators |
| RevealAllSpoilers | revealAllSpoilers | revealAllSpoilers |
| ServerInfo | serverInfo | serverInfo |
| ServerListIndicators | serverListIndicators | serverListIndicators |
| SilentTyping | silentTyping | silentTyping |
| SpotifyControls | spotifyControls | spotifyControls |
| ThemeAttributes | themeAttributes | themeAttributes |
| Translate | translate | translate |
| TypingIndicator | typingIndicator | typingIndicator |
| VoiceChannelInProfile | userVoiceShow | userVoiceShow |
| VoiceChannelNarrator | vcNarrator | vcNarrator |
| VoiceMessages | voiceMessages | voiceMessages |
| VolumeBooster | volumeBooster | volumeBooster |

## Built-in features

These have no Vencord plugin folder of their own. They are core features that
Vencord keeps in its main program.

| Folder name | Settings id | Vencord feature |
| --- | --- | --- |
| QuickCss | quickCss | Custom CSS |
| Themes | themes | Themes folder |
| EnableDevtools | enableDevtools | Devtools on Stable |
| DisableBackgroundOptimization | disableBackgroundOptimization | No background throttling |
| WinCtrlQ | winCtrlQ | Control+Q quits Discord |

## Rules for a port

1. Keep the settings id. Options under `plugins.messageLogger.*` in a Vencord
   file must still read the same in RiftCord.
2. Put the folder name in `displayName`, inside the plugin file.
3. Write the pair in the table above, so the name of a plugin is never lost.

## Imported option names

Option keys inside a plugin entry (for example `ignoreUsers`) are copied as
they are. A port reads the same keys Vencord writes.
