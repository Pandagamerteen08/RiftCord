//! Files that RiftCord writes to the data folder. They are compiled into the
//! binary, so one small program is all a user needs.

pub const VERSION: &str = env!("CARGO_PKG_VERSION");

pub const FILES: &[(&str, &str)] = &[
    ("main/patcher.js", include_str!("../../../runtime/main/patcher.js")),
    ("main/settings.js", include_str!("../../../runtime/main/settings.js")),
    ("main/features.js", include_str!("../../../runtime/main/features.js")),
    ("preload/preload.js", include_str!("../../../runtime/preload/preload.js")),
    ("renderer/index.js", include_str!("../../../runtime/renderer/index.js")),
    ("renderer/webpack.js", include_str!("../../../runtime/renderer/webpack.js")),
    ("renderer/plugins/index.js", include_str!("../../../runtime/renderer/plugins/index.js")),
    ("renderer/plugins/quickCss.js", include_str!("../../../runtime/renderer/plugins/quickCss.js")),
    ("renderer/plugins/themes.js", include_str!("../../../runtime/renderer/plugins/themes.js")),
    ("ui/panel.html", include_str!("../../../runtime/ui/panel.html")),
    ("ui/panel.css", include_str!("../../../runtime/ui/panel.css")),
    ("ui/panel.js", include_str!("../../../runtime/ui/panel.js")),
];
