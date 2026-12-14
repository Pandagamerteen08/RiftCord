//! Find Discord installations on this computer.

use std::fs;
use std::path::{Path, PathBuf};

use crate::json::Json;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Channel {
    Stable,
    Ptb,
    Canary,
    Development,
}

impl Channel {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Stable => "stable",
            Self::Ptb => "ptb",
            Self::Canary => "canary",
            Self::Development => "development",
        }
    }

    pub fn display(self) -> &'static str {
        match self {
            Self::Stable => "Discord",
            Self::Ptb => "Discord PTB",
            Self::Canary => "Discord Canary",
            Self::Development => "Discord Development",
        }
    }

    #[allow(dead_code)]
    fn parse(name: &str) -> Option<Self> {
        match name.to_ascii_lowercase().as_str() {
            "discord" => Some(Self::Stable),
            "discordptb" | "discord ptb" | "discord-ptb" => Some(Self::Ptb),
            "discordcanary" | "discord canary" | "discord-canary" => Some(Self::Canary),
            "discorddevelopment" | "discord development" | "discord-development" => {
                Some(Self::Development)
            }
            _ => None,
        }
    }
}

/// Which kind of program Discord is on this computer.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Engine {
    /// The JavaScript app in Electron. RiftCord loads its plugins here.
    Electron,
    /// Project Phoenix: the Rust program. RiftCord uses its own mode here.
    Phoenix,
}

impl Engine {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Electron => "electron",
            Self::Phoenix => "phoenix",
        }
    }
}

#[derive(Debug, Clone)]
pub struct Install {
    pub channel: Channel,
    pub engine: Engine,
    /// The program folder. For Electron this is the versioned `app-*` folder.
    pub app_dir: PathBuf,
    /// The `resources` folder that holds `app.asar`. Electron only.
    pub resources: Option<PathBuf>,
    pub version: Option<String>,
    /// The Phoenix data folder, when it exists.
    pub phoenix_data: Option<PathBuf>,
}

impl Install {
    pub fn label(&self) -> String {
        format!("{} ({})", self.channel.display(), self.engine.as_str())
    }
}

pub fn find_all() -> Vec<Install> {
    let mut out = Vec::new();

    #[cfg(windows)]
    scan_windows(&mut out);
    #[cfg(target_os = "macos")]
    scan_macos(&mut out);
    #[cfg(all(unix, not(target_os = "macos")))]
    scan_linux(&mut out);

    out.sort_by(|a, b| (a.channel as u8, a.app_dir.as_os_str()).cmp(&(b.channel as u8, b.app_dir.as_os_str())));
    out.dedup_by(|a, b| a.channel == b.channel && a.app_dir == b.app_dir);
    out
}

#[cfg(windows)]
fn scan_windows(out: &mut Vec<Install>) {
    let Some(local) = std::env::var_os("LOCALAPPDATA").map(PathBuf::from) else {
        return;
    };

    for (channel, folder) in [
        (Channel::Stable, "Discord"),
        (Channel::Ptb, "DiscordPTB"),
        (Channel::Canary, "DiscordCanary"),
        (Channel::Development, "DiscordDevelopment"),
    ] {
        let base = local.join(folder);
        if !base.is_dir() {
            continue;
        }

        let phoenix_data = Some(base.join("phoenix")).filter(|p| p.is_dir());

        if let Ok(entries) = fs::read_dir(&base) {
            let mut app_dirs: Vec<PathBuf> = entries
                .flatten()
                .map(|entry| entry.path())
                .filter(|path| {
                    path.is_dir()
                        && path
                            .file_name()
                            .and_then(|name| name.to_str())
                            .map(|name| name.starts_with("app-"))
                            .unwrap_or(false)
                })
                .filter(|path| path.join("resources").is_dir())
                .collect();
            app_dirs.sort_by(|a, b| natural_cmp(a, b));

            for app_dir in app_dirs {
                let resources = app_dir.join("resources");
                out.push(Install {
                    channel,
                    engine: Engine::Electron,
                    version: read_version(&resources, &app_dir),
                    resources: Some(resources),
                    phoenix_data: None,
                    app_dir,
                });
            }
        }

        if phoenix_data.is_some() {
            out.push(Install {
                channel,
                engine: Engine::Phoenix,
                app_dir: base.clone(),
                resources: None,
                version: None,
                phoenix_data,
            });
        }
    }
}

#[cfg(target_os = "macos")]
fn scan_macos(out: &mut Vec<Install>) {
    let Ok(entries) = fs::read_dir("/Applications") else {
        return;
    };

    for entry in entries.flatten() {
        let path = entry.path();
        let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        if !name.ends_with(".app") {
            continue;
        }
        let stem = name.trim_end_matches(".app");
        let Some(channel) = Channel::parse(&stem.replace(' ', "")) else {
            continue;
        };
        let resources = path.join("Contents").join("Resources");
        if !resources.join("app.asar").exists() && !resources.join("_app.asar").exists() {
            continue;
        }
        out.push(Install {
            channel,
            engine: Engine::Electron,
            version: read_version(&resources, &path),
            resources: Some(resources),
            phoenix_data: None,
            app_dir: path,
        });
    }
}

#[cfg(all(unix, not(target_os = "macos")))]
fn scan_linux(out: &mut Vec<Install>) {
    let home = std::env::var_os("HOME").map(PathBuf::from).unwrap_or_default();

    let candidates: Vec<(Channel, PathBuf)> = vec![
        (Channel::Stable, home.join(".config/discord")),
        (Channel::Ptb, home.join(".config/discordptb")),
        (Channel::Canary, home.join(".config/discordcanary")),
        (Channel::Development, home.join(".config/discorddevelopment")),
        (
            Channel::Stable,
            home.join(".var/app/com.discordapp.Discord/config/discord"),
        ),
        (Channel::Stable, PathBuf::from("/opt/discord")),
        (Channel::Stable, PathBuf::from("/usr/lib/discord")),
        (Channel::Stable, PathBuf::from("/usr/share/discord")),
    ];

    for (channel, base) in candidates {
        let resources = base.join("resources");
        if !resources.join("app.asar").exists() && !resources.join("_app.asar").exists() {
            continue;
        }
        out.push(Install {
            channel,
            engine: Engine::Electron,
            version: read_version(&resources, &base),
            resources: Some(resources),
            phoenix_data: Some(base.join("phoenix")).filter(|p| p.is_dir()),
            app_dir: base,
        });
    }
}

fn read_version(resources: &Path, app_dir: &Path) -> Option<String> {
    let build_info = resources.join("build_info.json");
    if let Ok(text) = fs::read_to_string(&build_info) {
        if let Ok(json) = Json::parse(&text) {
            if let Some(version) = json.get("version").and_then(Json::as_str) {
                return Some(version.to_string());
            }
        }
    }

    app_dir
        .file_name()
        .and_then(|name| name.to_str())
        .and_then(|name| name.strip_prefix("app-"))
        .map(|version| version.to_string())
}

fn natural_cmp(a: &Path, b: &Path) -> std::cmp::Ordering {
    let name = |p: &Path| {
        p.file_name()
            .and_then(|n| n.to_str())
            .unwrap_or_default()
            .to_string()
    };
    name(a).cmp(&name(b))
}

#[cfg(test)]
mod tests {
    use super::Channel;

    #[test]
    fn reads_channel_names() {
        assert_eq!(Channel::parse("Discord"), Some(Channel::Stable));
        assert_eq!(Channel::parse("Discord PTB"), Some(Channel::Ptb));
        assert_eq!(Channel::parse("DiscordCanary"), Some(Channel::Canary));
        assert_eq!(Channel::parse("Firefox"), None);
    }
}
