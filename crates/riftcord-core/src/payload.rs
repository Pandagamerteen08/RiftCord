//! Files that RiftCord writes to the data folder. They are compiled into the
//! binary, so one small program is all a user needs.

pub const VERSION: &str = env!("CARGO_PKG_VERSION");

/// Runtime files, relative to the data folder's `runtime` directory.
pub const FILES: &[(&str, &str)] = &[
    ("main/patcher.js", include_str!("../../../runtime/main/patcher.js")),
    ("main/settings.js", include_str!("../../../runtime/main/settings.js")),
    ("main/features.js", include_str!("../../../runtime/main/features.js")),
    ("preload/preload.js", include_str!("../../../runtime/preload/preload.js")),
    ("renderer/index.js", include_str!("../../../runtime/renderer/index.js")),
    ("renderer/webpack.js", include_str!("../../../runtime/renderer/webpack.js")),
    ("renderer/patcher.js", include_str!("../../../runtime/renderer/patcher.js")),
    ("renderer/plugins/index.js", include_str!("../../../runtime/renderer/plugins/index.js")),
    ("renderer/plugins/quickCss.js", include_str!("../../../runtime/renderer/plugins/quickCss.js")),
    ("renderer/plugins/themes.js", include_str!("../../../runtime/renderer/plugins/themes.js")),
    ("ui/panel.html", include_str!("../../../runtime/ui/panel.html")),
    ("ui/panel.css", include_str!("../../../runtime/ui/panel.css")),
    ("ui/panel.js", include_str!("../../../runtime/ui/panel.js")),
];

/// Batch 1 plugins. Each folder name is the display name; the settings id is
/// written inside the file. The list must stay in step with `plugins/`.
pub const PLUGINS: &[(&str, &str)] = &[
    ("AutoDndWhilePlaying", include_str!("../../../plugins/AutoDndWhilePlaying/index.js")),
    ("BetterFolders", include_str!("../../../plugins/BetterFolders/index.js")),
    ("CallTimer", include_str!("../../../plugins/CallTimer/index.js")),
    ("ClientTheme", include_str!("../../../plugins/ClientTheme/index.js")),
    ("FakeNitro", include_str!("../../../plugins/FakeNitro/index.js")),
    ("HiddenChannels", include_str!("../../../plugins/HiddenChannels/index.js")),
    ("MessageLinkPreview", include_str!("../../../plugins/MessageLinkPreview/index.js")),
    ("MessageLogger", include_str!("../../../plugins/MessageLogger/index.js")),
    ("NoReplyMention", include_str!("../../../plugins/NoReplyMention/index.js")),
    ("PermissionViewer", include_str!("../../../plugins/PermissionViewer/index.js")),
    ("PetPet", include_str!("../../../plugins/PetPet/index.js")),
    ("PlatformIndicators", include_str!("../../../plugins/PlatformIndicators/index.js")),
    ("RevealAllSpoilers", include_str!("../../../plugins/RevealAllSpoilers/index.js")),
    ("ServerInfo", include_str!("../../../plugins/ServerInfo/index.js")),
    ("ServerListIndicators", include_str!("../../../plugins/ServerListIndicators/index.js")),
    ("SilentTyping", include_str!("../../../plugins/SilentTyping/index.js")),
    ("SpotifyControls", include_str!("../../../plugins/SpotifyControls/index.js")),
    ("ThemeAttributes", include_str!("../../../plugins/ThemeAttributes/index.js")),
    ("Translate", include_str!("../../../plugins/Translate/index.js")),
    ("TypingIndicator", include_str!("../../../plugins/TypingIndicator/index.js")),
    ("VoiceChannelInProfile", include_str!("../../../plugins/VoiceChannelInProfile/index.js")),
    ("VoiceChannelNarrator", include_str!("../../../plugins/VoiceChannelNarrator/index.js")),
    ("VoiceMessages", include_str!("../../../plugins/VoiceMessages/index.js")),
    ("VolumeBooster", include_str!("../../../plugins/VolumeBooster/index.js")),
];
