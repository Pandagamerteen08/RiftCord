# Vencord parity

Every folder in Vencord's `src/plugins` (170 on 2026-12-14) is listed here.
The stage column says when RiftCord gets it.

* **Shipped** - in this repository and working.
* **Next** - batch 2, the plugins people turn on first.
* **Later** - batch 3 and after.
* **Skip** - a web-only plugin. The desktop build has no use for it.

Core features that Vencord keeps outside the plugin folders are tracked at the
end of this file.

| Plugin | Stage |
| --- | --- |
| accountPanelServerProfile | Later |
| addAttachments | Later |
| alwaysAnimate | Later |
| alwaysExpandRoles | Later |
| alwaysTrust | Later |
| anonymiseFileNames | Later |
| arRPC.web | Skip (web) |
| autoDndWhilePlaying.discordDesktop | Next |
| betterFolders | Next |
| betterGifAltText | Later |
| betterGifPicker | Later |
| betterRoleContext | Later |
| betterRoleDot | Later |
| betterSearch | Later |
| betterSessions | Later |
| betterSettings | Later |
| betterUploadButton | Later |
| betterYoutubeEmbeds.desktop | Later |
| biggerStreamPreview | Later |
| blurNsfw | Later |
| callTimer | Next |
| characterCounter | Later |
| clearURLs | Later |
| clientTheme | Next |
| colorSighted | Later |
| consoleJanitor | Later |
| consoleShortcuts | Later |
| copyEmojiMarkdown | Later |
| copyFileContents | Later |
| copyUserURLs | Later |
| crashHandler | Later |
| customCommands | Later |
| customIdle | Later |
| customRPC | Later |
| dearrow | Later |
| decor | Later |
| devCompanion.dev | Later |
| directFileDownload.desktop | Later |
| disableCallIdle | Later |
| dontRoundMyTimestamps | Later |
| editUsers | Later |
| experiments | Later |
| expressionManager | Later |
| f8break | Later |
| fakeNitro | Next |
| fakeProfileThemes | Later |
| favEmojiFirst | Later |
| fixCodeblockGap | Later |
| fixImagesQuality | Later |
| fixSpotifyEmbeds.desktop | Later |
| forceOwnerCrown | Later |
| friendInvites | Later |
| fullSearchContext | Later |
| gameActivityToggle | Later |
| gifPaste | Later |
| gifProviderSwitcher | Later |
| greetStickerPicker | Later |
| hideAttachments | Later |
| iLoveSpam | Later |
| ignoreActivities | Later |
| imageFilename | Later |
| imageLink | Later |
| imageZoom | Next |
| implicitRelationships | Later |
| ircColors | Later |
| jumpToTop | Later |
| keepCurrentChannel | Later |
| loadingQuotes | Later |
| memberCount | Next |
| mentionAvatars | Later |
| messageClickActions | Later |
| messageLatency | Later |
| messageLinkEmbeds | Next |
| messageLogger | Next |
| moreQuickReactions | Later |
| musicRichPresence | Later |
| mutedServersActivityBadge | Later |
| mutualGroupDMs | Later |
| newGuildSettings | Later |
| noBlockedMessages | Later |
| noDeepLinks.web | Skip (web) |
| noDevtoolsWarning | Later |
| noF1 | Later |
| noMaskedUrlPaste | Later |
| noMiddleClickPaste | Later |
| noMosaic | Later |
| noOnboardingDelay | Later |
| noPendingCount | Later |
| noProfileThemes | Later |
| noReplyMention | Next |
| noServerEmojis | Later |
| noSystemBadge.discordDesktop | Later |
| noTypingAnimation | Later |
| noUnblockToJump | Later |
| notificationVolume | Later |
| onePingPerDM | Later |
| oneko | Later |
| openInApp | Later |
| overrideForumDefaults | Later |
| pauseInvitesForever | Later |
| permissionFreeWill | Later |
| permissionsViewer | Next |
| petpet | Next |
| pictureInPicture | Later |
| pinDms | Next |
| plainFolderIcon | Later |
| platformIndicators | Next |
| previewMessage | Later |
| quickMention | Later |
| quickReply | Later |
| reactErrorDecoder | Later |
| readAllNotificationsButton | Later |
| relationshipNotifier | Later |
| replaceGoogleSearch | Later |
| replyTimestamp | Later |
| revealAllSpoilers | Next |
| reverseImageSearch | Later |
| reviewDB | Later |
| roleColorEverywhere | Later |
| secretRingTone | Later |
| sendTimestamps | Later |
| serverInfo | Next |
| serverListIndicators | Next |
| shikiCodeblocks.desktop | Later |
| showAllMessageButtons | Later |
| showConnections | Later |
| showHiddenChannels | Next |
| showHiddenThings | Later |
| showMeYourName | Later |
| showTimeoutDuration | Later |
| silentMessageToggle | Later |
| silentTyping | Next |
| sortFriendRequests | Later |
| spotifyControls | Next |
| spotifyCrack | Later |
| spotifyShareCommands | Later |
| startupTimings | Later |
| stickerPaste | Later |
| streamerModeOnStream | Later |
| superReactionTweaks | Later |
| textReplace | Later |
| themeAttributes | Next |
| translate | Next |
| typingIndicator | Next |
| typingTweaks | Later |
| unindent | Later |
| unlockedAvatarZoom | Later |
| unsuppressEmbeds | Later |
| userMessagesPronouns | Later |
| userVoiceShow | Next |
| usrbg | Later |
| validReply | Later |
| validUser | Later |
| vcDoubleClick | Later |
| vcNarrator | Later |
| vencordToolbox | Later |
| viewIcons | Next |
| viewRaw | Later |
| voiceDownload | Later |
| voiceMessages | Next |
| volumeBooster | Next |
| webContextMenus.web | Skip (web) |
| webKeybinds.web | Skip (web) |
| webPWA.browser | Skip (web) |
| webScreenShare.browser | Skip (web) |
| webScreenShareFixes.web | Skip (web) |
| whoReacted | Later |
| xsOverlay | Later |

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
4. Add it to `runtime/renderer/plugins/index.js`.
5. Set the stage in this file.
