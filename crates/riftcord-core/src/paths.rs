//! Where RiftCord keeps its own data.

use std::path::PathBuf;

pub const APP_NAME: &str = "RiftCord";

/// The folder that holds settings, runtime files, logs and plugins.
pub fn data_dir() -> PathBuf {
    if let Some(explicit) = std::env::var_os("RIFTCORD_DATA") {
        return PathBuf::from(explicit);
    }

    #[cfg(windows)]
    {
        if let Some(roaming) = std::env::var_os("APPDATA") {
            return PathBuf::from(roaming).join(APP_NAME);
        }
    }

    #[cfg(target_os = "macos")]
    {
        if let Some(home) = std::env::var_os("HOME") {
            return PathBuf::from(home)
                .join("Library")
                .join("Application Support")
                .join(APP_NAME);
        }
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        if let Some(xdg) = std::env::var_os("XDG_CONFIG_HOME") {
            return PathBuf::from(xdg).join(APP_NAME);
        }
        if let Some(home) = std::env::var_os("HOME") {
            return PathBuf::from(home).join(".config").join(APP_NAME);
        }
    }

    PathBuf::from(APP_NAME)
}

pub fn settings_file() -> PathBuf {
    data_dir().join("settings").join("settings.json")
}

pub fn runtime_dir() -> PathBuf {
    data_dir().join("runtime")
}

pub fn external_plugins_dir() -> PathBuf {
    data_dir().join("plugins")
}

pub fn themes_dir() -> PathBuf {
    data_dir().join("themes")
}

pub fn quick_css_file() -> PathBuf {
    data_dir().join("quickCss.css")
}

pub fn log_file() -> PathBuf {
    data_dir().join("logs").join("riftcord.log")
}

pub fn manifest_file() -> PathBuf {
    data_dir().join("install.json")
}
