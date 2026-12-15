# Plugin names

Every plugin has two names, and both matter.

* **Folder name** - the folder under `plugins/`, and the name the settings
  window shows. Plain words with capitals, such as `MessageLogger`.
* **Settings id** - Vencord's name with a lower-case first letter, such as
  `messageLogger`. It is the key in `settings/settings.json`, so an
  imported Vencord file keeps working.

There are 164 plugins. The rule is simple: the folder name is
the id with a capital first letter. The list below is the whole truth, and
`node tools/sync-docs.js` writes it again from the plugin files.

## Names that do not follow the rule

| Folder name | Settings id | Why |
| --- | --- | --- |
| F8Break | f8break | Reads better than the plain capital |
| HiddenChannels | showHiddenChannels | Reads better than the plain capital |
| MessageLinkPreview | messageLinkEmbeds | Reads better than the plain capital |
| PermissionViewer | permissionsViewer | Reads better than the plain capital |
| PetPet | petpet | Reads better than the plain capital |
| USRBG | usrbg | Reads better than the plain capital |
| VoiceChannelInProfile | userVoiceShow | Reads better than the plain capital |
| VoiceChannelNarrator | vcNarrator | Reads better than the plain capital |

Vencord adds a platform suffix to a few plugins. RiftCord drops the
suffix, because the desktop build has no other platform.

| RiftCord id | Vencord name |
| --- | --- |
| autoDndWhilePlaying | `autoDndWhilePlaying.discordDesktop` |
| betterYoutubeEmbeds | `betterYoutubeEmbeds.desktop` |
| devCompanion | `devCompanion.dev` |
| directFileDownload | `directFileDownload.desktop` |
| fixSpotifyEmbeds | `fixSpotifyEmbeds.desktop` |
| noSystemBadge | `noSystemBadge.discordDesktop` |
| shikiCodeblocks | `shikiCodeblocks.desktop` |

## Old or other names that still switch a plugin on

Vencord renamed a few plugins. A settings file that holds the old name
still works, because the plugin declares the old name as an alias.

| Settings id | Also accepted |
| --- | --- |
| hideAttachments | `hideMedia` |
| secretRingTone | `secretRingToneEnabler` |
| vcDoubleClick | `voiceChatDoubleClick` |
| xsOverlay | `xSOverlay`, `XSOverlay` |

## Every plugin

| Folder name | Settings id |
| --- | --- |
| AccountPanelServerProfile | accountPanelServerProfile |
| AddAttachments | addAttachments |
| AlwaysAnimate | alwaysAnimate |
| AlwaysExpandRoles | alwaysExpandRoles |
| AlwaysTrust | alwaysTrust |
| AnonymiseFileNames | anonymiseFileNames |
| AutoDndWhilePlaying | autoDndWhilePlaying |
| BetterFolders | betterFolders |
| BetterGifAltText | betterGifAltText |
| BetterGifPicker | betterGifPicker |
| BetterRoleContext | betterRoleContext |
| BetterRoleDot | betterRoleDot |
| BetterSearch | betterSearch |
| BetterSessions | betterSessions |
| BetterSettings | betterSettings |
| BetterUploadButton | betterUploadButton |
| BetterYoutubeEmbeds | betterYoutubeEmbeds |
| BiggerStreamPreview | biggerStreamPreview |
| BlurNsfw | blurNsfw |
| CallTimer | callTimer |
| ChannelNotes | channelNotes |
| CharacterCounter | characterCounter |
| ClearURLs | clearURLs |
| ClientTheme | clientTheme |
| ColorSighted | colorSighted |
| ConsoleJanitor | consoleJanitor |
| ConsoleShortcuts | consoleShortcuts |
| CopyEmojiMarkdown | copyEmojiMarkdown |
| CopyFileContents | copyFileContents |
| CopyUserURLs | copyUserURLs |
| CrashHandler | crashHandler |
| CustomCommands | customCommands |
| CustomIdle | customIdle |
| CustomRPC | customRPC |
| Dearrow | dearrow |
| Decor | decor |
| DevCompanion | devCompanion |
| DirectFileDownload | directFileDownload |
| DisableCallIdle | disableCallIdle |
| DontRoundMyTimestamps | dontRoundMyTimestamps |
| EditUsers | editUsers |
| Experiments | experiments |
| ExpressionManager | expressionManager |
| F8Break | f8break |
| FakeNitro | fakeNitro |
| FakeProfileThemes | fakeProfileThemes |
| FavEmojiFirst | favEmojiFirst |
| FixCodeblockGap | fixCodeblockGap |
| FixImagesQuality | fixImagesQuality |
| FixSpotifyEmbeds | fixSpotifyEmbeds |
| ForceOwnerCrown | forceOwnerCrown |
| FriendInvites | friendInvites |
| FullSearchContext | fullSearchContext |
| GameActivityToggle | gameActivityToggle |
| GifPaste | gifPaste |
| GifProviderSwitcher | gifProviderSwitcher |
| GreetStickerPicker | greetStickerPicker |
| HiddenChannels | showHiddenChannels |
| HideAttachments | hideAttachments |
| ILoveSpam | iLoveSpam |
| IgnoreActivities | ignoreActivities |
| ImageFilename | imageFilename |
| ImageLink | imageLink |
| ImageZoom | imageZoom |
| ImplicitRelationships | implicitRelationships |
| IrcColors | ircColors |
| JumpToTop | jumpToTop |
| KeepCurrentChannel | keepCurrentChannel |
| LoadingQuotes | loadingQuotes |
| MemberCount | memberCount |
| MentionAvatars | mentionAvatars |
| MessageClickActions | messageClickActions |
| MessageDrafts | messageDrafts |
| MessageLatency | messageLatency |
| MessageLinkPreview | messageLinkEmbeds |
| MessageLogger | messageLogger |
| MoreQuickReactions | moreQuickReactions |
| MusicRichPresence | musicRichPresence |
| MutedServersActivityBadge | mutedServersActivityBadge |
| MutualGroupDMs | mutualGroupDMs |
| NewGuildSettings | newGuildSettings |
| NoBlockedMessages | noBlockedMessages |
| NoDevtoolsWarning | noDevtoolsWarning |
| NoF1 | noF1 |
| NoMaskedUrlPaste | noMaskedUrlPaste |
| NoMiddleClickPaste | noMiddleClickPaste |
| NoMosaic | noMosaic |
| NoOnboardingDelay | noOnboardingDelay |
| NoPendingCount | noPendingCount |
| NoProfileThemes | noProfileThemes |
| NoReplyMention | noReplyMention |
| NoServerEmojis | noServerEmojis |
| NoSystemBadge | noSystemBadge |
| NoTypingAnimation | noTypingAnimation |
| NoUnblockToJump | noUnblockToJump |
| NotificationVolume | notificationVolume |
| OnePingPerDM | onePingPerDM |
| Oneko | oneko |
| OpenInApp | openInApp |
| OverrideForumDefaults | overrideForumDefaults |
| PauseInvitesForever | pauseInvitesForever |
| PermissionFreeWill | permissionFreeWill |
| PermissionViewer | permissionsViewer |
| PetPet | petpet |
| PictureInPicture | pictureInPicture |
| PinDms | pinDms |
| PlainFolderIcon | plainFolderIcon |
| PlatformIndicators | platformIndicators |
| PreviewMessage | previewMessage |
| QuickMention | quickMention |
| QuickReply | quickReply |
| QuickSwitcherPlus | quickSwitcherPlus |
| ReactErrorDecoder | reactErrorDecoder |
| ReadAllNotificationsButton | readAllNotificationsButton |
| RelationshipNotifier | relationshipNotifier |
| ReplaceGoogleSearch | replaceGoogleSearch |
| ReplyTimestamp | replyTimestamp |
| RevealAllSpoilers | revealAllSpoilers |
| ReverseImageSearch | reverseImageSearch |
| ReviewDB | reviewDB |
| RoleColorEverywhere | roleColorEverywhere |
| SecretRingTone | secretRingTone |
| SendTimestamps | sendTimestamps |
| ServerInfo | serverInfo |
| ServerListIndicators | serverListIndicators |
| ShikiCodeblocks | shikiCodeblocks |
| ShowAllMessageButtons | showAllMessageButtons |
| ShowConnections | showConnections |
| ShowHiddenThings | showHiddenThings |
| ShowMeYourName | showMeYourName |
| ShowTimeoutDuration | showTimeoutDuration |
| SilentMessageToggle | silentMessageToggle |
| SilentTyping | silentTyping |
| SortFriendRequests | sortFriendRequests |
| SpotifyControls | spotifyControls |
| SpotifyCrack | spotifyCrack |
| SpotifyShareCommands | spotifyShareCommands |
| StartupTimings | startupTimings |
| StickerPaste | stickerPaste |
| StreamerModeOnStream | streamerModeOnStream |
| SuperReactionTweaks | superReactionTweaks |
| TextReplace | textReplace |
| ThemeAttributes | themeAttributes |
| Translate | translate |
| TypingIndicator | typingIndicator |
| TypingTweaks | typingTweaks |
| USRBG | usrbg |
| Unindent | unindent |
| UnlockedAvatarZoom | unlockedAvatarZoom |
| UnsuppressEmbeds | unsuppressEmbeds |
| UserMessagesPronouns | userMessagesPronouns |
| ValidReply | validReply |
| ValidUser | validUser |
| VcDoubleClick | vcDoubleClick |
| VencordToolbox | vencordToolbox |
| ViewIcons | viewIcons |
| ViewRaw | viewRaw |
| VoiceChannelInProfile | userVoiceShow |
| VoiceChannelNarrator | vcNarrator |
| VoiceDownload | voiceDownload |
| VoiceMessages | voiceMessages |
| VolumeBooster | volumeBooster |
| WhoReacted | whoReacted |
| XsOverlay | xsOverlay |

## Built-in features

These have no Vencord plugin folder of their own. They are core features
that Vencord keeps in its main program.

| Folder name | Settings id | Vencord feature |
| --- | --- | --- |
| QuickCss | quickCss | Custom CSS |
| Themes | themes | Themes folder |
| EnableDevtools | enableDevtools | Devtools on Stable |
| DisableBackgroundOptimization | disableBackgroundOptimization | No background throttling |
| WinCtrlQ | winCtrlQ | Control+Q quits Discord |
