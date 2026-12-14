//! Read an existing Vencord (or Equicord, or Vesktop) settings file and turn
//! its plugin switches into RiftCord settings.

use std::fs;
use std::path::{Path, PathBuf};

use crate::json::Json;
use crate::paths;

#[derive(Debug, Clone)]
pub struct ImportResult {
    pub source: PathBuf,
    pub enabled_plugins: Vec<String>,
    pub total_plugins: usize,
}

pub fn candidate_files() -> Vec<PathBuf> {
    let mut out = Vec::new();

    #[cfg(windows)]
    {
        if let Some(roaming) = std::env::var_os("APPDATA").map(PathBuf::from) {
            out.push(roaming.join("Vencord").join("settings").join("settings.json"));
            out.push(roaming.join("Equicord").join("settings").join("settings.json"));
            out.push(roaming.join("Vesktop").join("settings").join("settings.json"));
            out.push(roaming.join("discord").join("Vencord").join("settings").join("settings.json"));
            out.push(roaming.join("discordptb").join("Vencord").join("settings").join("settings.json"));
            out.push(roaming.join("discordcanary").join("Vencord").join("settings").join("settings.json"));
        }
    }

    #[cfg(target_os = "macos")]
    {
        if let Some(home) = std::env::var_os("HOME").map(PathBuf::from) {
            out.push(home.join("Library/Application Support/Vencord/settings/settings.json"));
            out.push(home.join("Library/Application Support/Equicord/settings/settings.json"));
            out.push(home.join("Library/Application Support/Vesktop/settings/settings.json"));
        }
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        if let Some(home) = std::env::var_os("HOME").map(PathBuf::from) {
            out.push(home.join(".config/Vencord/settings/settings.json"));
            out.push(home.join(".config/Equicord/settings/settings.json"));
            out.push(home.join(".config/Vesktop/settings/settings.json"));
            out.push(home.join(".config/vesktop/settings/settings.json"));
        }
    }

    out
}

pub fn find_first() -> Option<PathBuf> {
    candidate_files().into_iter().find(|path| path.is_file())
}

/// Read a Vencord settings file. Returns the names of every enabled plugin.
pub fn read_enabled_plugins(path: &Path) -> Result<(Vec<String>, usize), String> {
    let text = fs::read_to_string(path).map_err(|e| format!("cannot read {}: {e}", path.display()))?;
    let json = Json::parse(&text).map_err(|e| format!("{} is not valid JSON: {e}", path.display()))?;

    let Some(plugins) = json.get("plugins").and_then(Json::as_object) else {
        return Err(format!("{} has no plugins object", path.display()));
    };

    let mut enabled = Vec::new();
    for (name, value) in plugins {
        let is_enabled = value
            .get("enabled")
            .and_then(Json::as_bool)
            .unwrap_or(false);
        if is_enabled {
            enabled.push(normalize_name(name));
        }
    }
    enabled.sort();
    enabled.dedup();
    Ok((enabled, plugins.len()))
}

/// Write RiftCord settings from a Vencord file.
pub fn import(path: &Path, dry_run: bool) -> Result<ImportResult, String> {
    let (enabled_plugins, total_plugins) = read_enabled_plugins(path)?;

    let mut entries: Vec<(String, Json)> = enabled_plugins
        .iter()
        .map(|name| {
            (
                name.clone(),
                Json::Object(vec![("enabled".into(), Json::Bool(true))]),
            )
        })
        .collect();
    entries.sort_by(|a, b| a.0.cmp(&b.0));

    let settings = Json::Object(vec![
        ("version".into(), Json::Number(1.0)),
        ("safeMode".into(), Json::Bool(false)),
        ("importedFrom".into(), Json::String(path.display().to_string())),
        ("plugins".into(), Json::Object(entries)),
    ]);

    if !dry_run {
        let target = paths::settings_file();
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("cannot create settings folder: {e}"))?;
        }
        fs::write(&target, settings.to_pretty())
            .map_err(|e| format!("cannot write {}: {e}", target.display()))?;
    }

    Ok(ImportResult {
        source: path.to_path_buf(),
        enabled_plugins,
        total_plugins,
    })
}

/// Vencord names plugins in PascalCase and adds a platform suffix, such as
/// `WebContextMenus.web`. RiftCord uses the folder-style id, such as
/// `webContextMenus`.
pub fn normalize_name(name: &str) -> String {
    let base = name.split('.').next().unwrap_or(name);
    let mut chars = base.chars();
    match chars.next() {
        Some(first) => first.to_lowercase().collect::<String>() + chars.as_str(),
        None => String::new(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_vencord_names() {
        assert_eq!(normalize_name("MessageLogger"), "messageLogger");
        assert_eq!(normalize_name("WebContextMenus.web"), "webContextMenus");
        assert_eq!(normalize_name("quickCss"), "quickCss");
    }

    #[test]
    fn reads_enabled_plugins() {
        let dir = std::env::temp_dir().join(format!("riftcord-import-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let file = dir.join("settings.json");
        fs::write(
            &file,
            r#"{"plugins":{"quickCss":{"enabled":true},"themes":{"enabled":false}}}"#,
        )
        .unwrap();

        let (enabled, total) = read_enabled_plugins(&file).unwrap();
        assert_eq!(enabled, vec!["quickCss".to_string()]);
        assert_eq!(total, 2);

        fs::remove_dir_all(dir).unwrap();
    }
}
