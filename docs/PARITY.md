# Vencord parity

Every folder in Vencord's `src/plugins` (170 on 2026-12-14) is listed here.
The stage column says when RiftCord gets it.

* **Shipped** - in this repository. The stage also names the folder.
* **Skip** - a web-only plugin. The desktop build has no use for it.

All 161 desktop plugins are shipped. Each one is a folder under `plugins/`, and
the pair of names (folder name and settings id) is in [NAMES.md](NAMES.md).

A port is a RiftCord plugin with Vencord's behaviour and Vencord's settings
keys. It is not a copy of Vencord's code: every port was rewritten for this
runtime. Each ported plugin file starts with a line that names the Vencord
plugin it came from. What a port leaves out is listed in its own report and in
`docs/PARITY.md` no further than a one-line stage, so the honest position is
this: every plugin is here and loads, and each one needs a run in Discord
before it can be called working.

Core features that Vencord keeps outside the plugin folders are tracked at the
end of this file.

| Plugin | Stage |
| --- | --- |
| accountPanelServerProfile | Shipped (`AccountPanelServerProfile`) |
| addAttachments | Shipped (`AddAttachments`) |
| alwaysAnimate | Shipped (`AlwaysAnimate`) |
| alwaysExpandRoles | Shipped (`AlwaysExpandRoles`) |
| alwaysTrust | Shipped (`AlwaysTrust`) |
| anonymiseFileNames | Shipped (`AnonymiseFileNames`) |
| arRPC.web | Skip (web) |
| autoDndWhilePlaying.discordDesktop | Shipped (`AutoDndWhilePlaying`) |
| betterFolders | Shipped (`BetterFolders`) |
| betterGifAltText | Shipped (`BetterGifAltText`) |
| betterGifPicker | Shipped (`BetterGifPicker`) |
| betterRoleContext | Shipped (`BetterRoleContext`) |
| betterRoleDot | Shipped (`BetterRoleDot`) |
| betterSearch | Shipped (`BetterSearch`) |
| betterSessions | Shipped (`BetterSessions`) |
| betterSettings | Shipped (`BetterSettings`) |
| betterUploadButton | Shipped (`BetterUploadButton`) |
| betterYoutubeEmbeds.desktop | Shipped (`BetterYoutubeEmbeds`) |
| biggerStreamPreview | Shipped (`BiggerStreamPreview`) |
| blurNsfw | Shipped (`BlurNsfw`) |
| callTimer | Shipped (`CallTimer`) |
| characterCounter | Shipped (`CharacterCounter`) |
| clearURLs | Shipped (`ClearURLs`) |
| clientTheme | Shipped (`ClientTheme`) |
| colorSighted | Shipped (`ColorSighted`) |
| consoleJanitor | Shipped (`ConsoleJanitor`) |
| consoleShortcuts | Shipped (`ConsoleShortcuts`) |
| copyEmojiMarkdown | Shipped (`CopyEmojiMarkdown`) |
| copyFileContents | Shipped (`CopyFileContents`) |
| copyUserURLs | Shipped (`CopyUserURLs`) |
| crashHandler | Shipped (`CrashHandler`) |
| customCommands | Shipped (`CustomCommands`) |
| customIdle | Shipped (`CustomIdle`) |
| customRPC | Shipped (`CustomRPC`) |
| dearrow | Shipped (`Dearrow`) |
| decor | Shipped (`Decor`) |
| devCompanion.dev | Shipped (`DevCompanion`) |
| directFileDownload.desktop | Shipped (`DirectFileDownload`) |
| disableCallIdle | Shipped (`DisableCallIdle`) |
| dontRoundMyTimestamps | Shipped (`DontRoundMyTimestamps`) |
| editUsers | Shipped (`EditUsers`) |
| experiments | Shipped (`Experiments`) |
| expressionManager | Shipped (`ExpressionManager`) |
| f8break | Shipped (`F8Break`) |
| fakeNitro | Shipped (`FakeNitro`) |
| fakeProfileThemes | Shipped (`FakeProfileThemes`) |
| favEmojiFirst | Shipped (`FavEmojiFirst`) |
| fixCodeblockGap | Shipped (`FixCodeblockGap`) |
| fixImagesQuality | Shipped (`FixImagesQuality`) |
| fixSpotifyEmbeds.desktop | Shipped (`FixSpotifyEmbeds`) |
| forceOwnerCrown | Shipped (`ForceOwnerCrown`) |
| friendInvites | Shipped (`FriendInvites`) |
| fullSearchContext | Shipped (`FullSearchContext`) |
| gameActivityToggle | Shipped (`GameActivityToggle`) |
| gifPaste | Shipped (`GifPaste`) |
| gifProviderSwitcher | Shipped (`GifProviderSwitcher`) |
| greetStickerPicker | Shipped (`GreetStickerPicker`) |
| hideAttachments | Shipped (`HideAttachments`) |
| iLoveSpam | Shipped (`ILoveSpam`) |
| ignoreActivities | Shipped (`IgnoreActivities`) |
| imageFilename | Shipped (`ImageFilename`) |
| imageLink | Shipped (`ImageLink`) |
| imageZoom | Shipped (`ImageZoom`) |
| implicitRelationships | Shipped (`ImplicitRelationships`) |
| ircColors | Shipped (`IrcColors`) |
| jumpToTop | Shipped (`JumpToTop`) |
| keepCurrentChannel | Shipped (`KeepCurrentChannel`) |
| loadingQuotes | Shipped (`LoadingQuotes`) |
| memberCount | Shipped (`MemberCount`) |
| mentionAvatars | Shipped (`MentionAvatars`) |
| messageClickActions | Shipped (`MessageClickActions`) |
| messageLatency | Shipped (`MessageLatency`) |
| messageLinkEmbeds | Shipped (`MessageLinkPreview`) |
| messageLogger | Shipped (`MessageLogger`) |
| moreQuickReactions | Shipped (`MoreQuickReactions`) |
| musicRichPresence | Shipped (`MusicRichPresence`) |
| mutedServersActivityBadge | Shipped (`MutedServersActivityBadge`) |
| mutualGroupDMs | Shipped (`MutualGroupDMs`) |
| newGuildSettings | Shipped (`NewGuildSettings`) |
| noBlockedMessages | Shipped (`NoBlockedMessages`) |
| noDeepLinks.web | Skip (web) |
| noDevtoolsWarning | Shipped (`NoDevtoolsWarning`) |
| noF1 | Shipped (`NoF1`) |
| noMaskedUrlPaste | Shipped (`NoMaskedUrlPaste`) |
| noMiddleClickPaste | Shipped (`NoMiddleClickPaste`) |
| noMosaic | Shipped (`NoMosaic`) |
| noOnboardingDelay | Shipped (`NoOnboardingDelay`) |
| noPendingCount | Shipped (`NoPendingCount`) |
| noProfileThemes | Shipped (`NoProfileThemes`) |
| noReplyMention | Shipped (`NoReplyMention`) |
| noServerEmojis | Shipped (`NoServerEmojis`) |
| noSystemBadge.discordDesktop | Shipped (`NoSystemBadge`) |
| noTypingAnimation | Shipped (`NoTypingAnimation`) |
| noUnblockToJump | Shipped (`NoUnblockToJump`) |
| notificationVolume | Shipped (`NotificationVolume`) |
| onePingPerDM | Shipped (`OnePingPerDM`) |
| oneko | Shipped (`Oneko`) |
| openInApp | Shipped (`OpenInApp`) |
| overrideForumDefaults | Shipped (`OverrideForumDefaults`) |
| pauseInvitesForever | Shipped (`PauseInvitesForever`) |
| permissionFreeWill | Shipped (`PermissionFreeWill`) |
| permissionsViewer | Shipped (`PermissionViewer`) |
| petpet | Shipped (`PetPet`) |
| pictureInPicture | Shipped (`PictureInPicture`) |
| pinDms | Shipped (`PinDms`) |
| plainFolderIcon | Shipped (`PlainFolderIcon`) |
| platformIndicators | Shipped (`PlatformIndicators`) |
| previewMessage | Shipped (`PreviewMessage`) |
| quickMention | Shipped (`QuickMention`) |
| quickReply | Shipped (`QuickReply`) |
| reactErrorDecoder | Shipped (`ReactErrorDecoder`) |
| readAllNotificationsButton | Shipped (`ReadAllNotificationsButton`) |
| relationshipNotifier | Shipped (`RelationshipNotifier`) |
| replaceGoogleSearch | Shipped (`ReplaceGoogleSearch`) |
| replyTimestamp | Shipped (`ReplyTimestamp`) |
| revealAllSpoilers | Shipped (`RevealAllSpoilers`) |
| reverseImageSearch | Shipped (`ReverseImageSearch`) |
| reviewDB | Shipped (`ReviewDB`) |
| roleColorEverywhere | Shipped (`RoleColorEverywhere`) |
| secretRingTone | Shipped (`SecretRingTone`) |
| sendTimestamps | Shipped (`SendTimestamps`) |
| serverInfo | Shipped (`ServerInfo`) |
| serverListIndicators | Shipped (`ServerListIndicators`) |
| shikiCodeblocks.desktop | Shipped (`ShikiCodeblocks`) |
| showAllMessageButtons | Shipped (`ShowAllMessageButtons`) |
| showConnections | Shipped (`ShowConnections`) |
| showHiddenChannels | Shipped (`HiddenChannels`) |
| showHiddenThings | Shipped (`ShowHiddenThings`) |
| showMeYourName | Shipped (`ShowMeYourName`) |
| showTimeoutDuration | Shipped (`ShowTimeoutDuration`) |
| silentMessageToggle | Shipped (`SilentMessageToggle`) |
| silentTyping | Shipped (`SilentTyping`) |
| sortFriendRequests | Shipped (`SortFriendRequests`) |
| spotifyControls | Shipped (`SpotifyControls`) |
| spotifyCrack | Shipped (`SpotifyCrack`) |
| spotifyShareCommands | Shipped (`SpotifyShareCommands`) |
| startupTimings | Shipped (`StartupTimings`) |
| stickerPaste | Shipped (`StickerPaste`) |
| streamerModeOnStream | Shipped (`StreamerModeOnStream`) |
| superReactionTweaks | Shipped (`SuperReactionTweaks`) |
| textReplace | Shipped (`TextReplace`) |
| themeAttributes | Shipped (`ThemeAttributes`) |
| translate | Shipped (`Translate`) |
| typingIndicator | Shipped (`TypingIndicator`) |
| typingTweaks | Shipped (`TypingTweaks`) |
| unindent | Shipped (`Unindent`) |
| unlockedAvatarZoom | Shipped (`UnlockedAvatarZoom`) |
| unsuppressEmbeds | Shipped (`UnsuppressEmbeds`) |
| userMessagesPronouns | Shipped (`UserMessagesPronouns`) |
| userVoiceShow | Shipped (`VoiceChannelInProfile`) |
| usrbg | Shipped (`USRBG`) |
| validReply | Shipped (`ValidReply`) |
| validUser | Shipped (`ValidUser`) |
| vcDoubleClick | Shipped (`VcDoubleClick`) |
| vcNarrator | Shipped (`VoiceChannelNarrator`) |
| vencordToolbox | Shipped (`VencordToolbox`) |
| viewIcons | Shipped (`ViewIcons`) |
| viewRaw | Shipped (`ViewRaw`) |
| voiceDownload | Shipped (`VoiceDownload`) |
| voiceMessages | Shipped (`VoiceMessages`) |
| volumeBooster | Shipped (`VolumeBooster`) |
| webContextMenus.web | Skip (web) |
| webKeybinds.web | Skip (web) |
| webPWA.browser | Skip (web) |
| webScreenShare.browser | Skip (web) |
| webScreenShareFixes.web | Skip (web) |
| whoReacted | Shipped (`WhoReacted`) |
| xsOverlay | Shipped (`XsOverlay`) |

## Core features

| Feature | Stage |
| --- | --- |
| Custom CSS with hot reload | Shipped (`quickCss`) |
| Theme folder and hot reload | Shipped (`themes`) |
| Force devtools on Stable | Shipped (`enableDevtools`) |
| No background throttling | Shipped (`disableBackgroundOptimization`) |
| Control+Q to quit (Windows) | Shipped (`winCtrlQ`) |
| Settings window | Shipped |
| Import from Vencord | Shipped |
| Safe mode | Shipped |
| Clean uninstall | Shipped |
| Native title bar option | Next |
| No minimum window size | Next |
| Transparent window and Windows materials | Next |
| macOS vibrancy | Next |
| Tray menu entry | Next |
| Re-patch after a Discord update | Next |
| Plugin install from a list | Next |
| External plugin files | Next |
| Platform indicators and badges | Next |
| Notification sound and volume controls | Later |
| Phoenix network layer | Next |
| Phoenix in-process hooks | Later |

## How a port works

1. Read the Vencord plugin (GPL-3.0-or-later, so the licence matches).
2. Move its Discord module lookups to `runtime/renderer/webpack.js`.
3. Keep its settings shape, so an imported `settings.json` still applies.
4. Write it as `plugins/<FolderName>/index.js`.
5. Set the stage in this file.
