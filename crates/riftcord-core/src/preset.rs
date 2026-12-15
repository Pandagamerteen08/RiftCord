//! Presets: a named set of plugin switches and option values.
//!
//! A preset is a JSON file with the same shape as the `plugins` part of
//! `settings.json`:
//!
//! ```json
//! { "name": "minimal", "description": "...", "plugins": { "quickCss": { "enabled": true } } }
//! ```
//!
//! Applying one is a merge, never a replace:
//!
//! * a plugin the preset does not name keeps its current switch and options
//! * a key the preset does name replaces the old value
//! * `safeMode` is never touched, and neither is any other top-level key
//!
//! The three presets in the repository are compiled into the program, so
//! `preset apply minimal` works on a computer that has no copy of the repo.

use std::fs;
use std::path::{Path, PathBuf};

use crate::json::Json;
use crate::paths;

/// Presets that travel inside the binary.
pub const BUILTIN: &[(&str, &str)] = &[
    ("full", include_str!("../../../config/presets/full.json")),
    ("minimal", include_str!("../../../config/presets/minimal.json")),
    ("standard", include_str!("../../../config/presets/standard.json")),
];

/// What one apply changed.
#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub struct Changes {
    pub turned_on: Vec<String>,
    pub turned_off: Vec<String>,
    /// How many option values were set, `enabled` not counted.
    pub options: usize,
}

/// The result of an apply, for the command line to print.
#[derive(Debug, Clone)]
pub struct Applied {
    pub preset: String,
    /// The file the preset came from, or `None` for a built-in preset.
    pub file: Option<PathBuf>,
    pub dry_run: bool,
    pub changes: Changes,
}

/// Where a user keeps their own presets. A file here wins over a built-in one.
pub fn presets_dir() -> PathBuf {
    paths::data_dir().join("presets")
}

/// Every preset, as `(name, description, is_a_file_of_the_user_s)`.
pub fn list() -> Vec<(String, String, bool)> {
    let mut out: Vec<(String, String, bool)> = Vec::new();
    let folder = presets_dir();

    let mut names: Vec<String> = Vec::new();
    if let Ok(entries) = fs::read_dir(&folder) {
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_file() || path.extension().and_then(|ext| ext.to_str()) != Some("json") {
                continue;
            }
            if let Some(stem) = path.file_stem().and_then(|stem| stem.to_str()) {
                names.push(stem.to_string());
            }
        }
    }
    names.sort();

    for name in names {
        let path = folder.join(format!("{name}.json"));
        let description = fs::read_to_string(&path)
            .ok()
            .and_then(|text| Json::parse(&text).ok())
            .and_then(|json| json.get("description").and_then(Json::as_str).map(str::to_string))
            .unwrap_or_default();
        out.push((name, description, true));
    }

    for (name, text) in BUILTIN {
        if out.iter().any(|(existing, _, _)| existing == name) {
            continue;
        }
        let description = Json::parse(text)
            .ok()
            .and_then(|json| json.get("description").and_then(Json::as_str).map(str::to_string))
            .unwrap_or_default();
        out.push(((*name).to_string(), description, false));
    }

    out
}

/// Find a preset by name. The order is: a file path, the user's folder, then
/// the presets built into the program.
pub fn find(name: &str) -> Result<(String, Json, Option<PathBuf>), String> {
    let direct = Path::new(name);
    if direct.is_file() {
        return read_file(direct);
    }

    let local = presets_dir().join(format!("{name}.json"));
    if local.is_file() {
        return read_file(&local);
    }

    for (builtin, text) in BUILTIN {
        if *builtin == name {
            let json = Json::parse(text)
                .map_err(|error| format!("the built-in preset '{name}' is broken: {error}"))?;
            return Ok(((*builtin).to_string(), json, None));
        }
    }

    Err(format!(
        "no preset named '{name}'. Run `RiftCordInstaller preset list` to see the names."
    ))
}

fn read_file(path: &Path) -> Result<(String, Json, Option<PathBuf>), String> {
    let text = fs::read_to_string(path).map_err(|e| format!("cannot read {}: {e}", path.display()))?;
    let json =
        Json::parse(&text).map_err(|e| format!("{} is not valid JSON: {e}", path.display()))?;
    let name = json
        .get("name")
        .and_then(Json::as_str)
        .map(str::to_string)
        .or_else(|| path.file_stem().and_then(|stem| stem.to_str()).map(str::to_string))
        .unwrap_or_else(|| "preset".to_string());
    Ok((name, json, Some(path.to_path_buf())))
}

/// Merge a preset into a settings object. Nothing is written here.
pub fn merge(settings: &mut Json, preset: &Json) -> Result<Changes, String> {
    let wanted_plugins = preset
        .get("plugins")
        .and_then(Json::as_object)
        .ok_or("this preset has no plugins object")?;

    let root = ensure_object(settings);
    let plugins = {
        let index = match root.iter().position(|(key, _)| key == "plugins") {
            Some(index) => index,
            None => {
                root.push(("plugins".to_string(), Json::Object(Vec::new())));
                root.len() - 1
            }
        };
        ensure_object(&mut root[index].1)
    };

    let mut changes = Changes::default();

    for (id, wanted) in wanted_plugins {
        let wanted = wanted
            .as_object()
            .ok_or_else(|| format!("preset entry '{id}' is not an object"))?;

        let index = match plugins.iter().position(|(key, _)| key == id) {
            Some(index) => index,
            None => {
                plugins.push((id.clone(), Json::Object(Vec::new())));
                plugins.len() - 1
            }
        };

        let current = ensure_object(&mut plugins[index].1);
        let before = get_bool(current, "enabled").unwrap_or(false);

        for (key, value) in wanted {
            set(current, key, value.clone());
            if key != "enabled" {
                changes.options += 1;
            }
        }

        let after = get_bool(current, "enabled").unwrap_or(false);
        if !before && after {
            changes.turned_on.push(id.clone());
        }
        if before && !after {
            changes.turned_off.push(id.clone());
        }
    }

    Ok(changes)
}

/// Read a preset and write it into `settings/settings.json`.
pub fn apply(name: &str, dry_run: bool) -> Result<Applied, String> {
    let (preset_name, preset, file) = find(name)?;

    let settings_file = paths::settings_file();
    let mut settings = if settings_file.is_file() {
        let text = fs::read_to_string(&settings_file)
            .map_err(|e| format!("cannot read {}: {e}", settings_file.display()))?;
        Json::parse(&text)
            .map_err(|e| format!("{} is not valid JSON: {e}", settings_file.display()))?
    } else {
        Json::Object(vec![
            ("version".to_string(), Json::Number(1.0)),
            ("safeMode".to_string(), Json::Bool(false)),
            ("plugins".to_string(), Json::Object(Vec::new())),
        ])
    };

    let changes = merge(&mut settings, &preset)?;

    if !dry_run {
        if let Some(parent) = settings_file.parent() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("cannot create settings folder: {e}"))?;
        }
        fs::write(&settings_file, settings.to_pretty())
            .map_err(|e| format!("cannot write {}: {e}", settings_file.display()))?;
    }

    Ok(Applied {
        preset: preset_name,
        file,
        dry_run,
        changes,
    })
}

fn get_bool(entries: &[(String, Json)], key: &str) -> Option<bool> {
    entries
        .iter()
        .find(|(entry_key, _)| entry_key == key)
        .and_then(|(_, value)| value.as_bool())
}

fn set(entries: &mut Vec<(String, Json)>, key: &str, value: Json) {
    match entries.iter_mut().find(|(entry_key, _)| entry_key == key) {
        Some(slot) => slot.1 = value,
        None => entries.push((key.to_string(), value)),
    }
}

fn ensure_object(value: &mut Json) -> &mut Vec<(String, Json)> {
    if !matches!(value, Json::Object(_)) {
        *value = Json::Object(Vec::new());
    }
    match value {
        Json::Object(entries) => entries,
        _ => unreachable!("the value was just replaced with an object"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("riftcord-preset-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn merge_keeps_what_the_preset_does_not_name() {
        let mut settings = Json::parse(
            r#"{"version":1,"safeMode":true,"plugins":{"quickCss":{"enabled":false,"note":"keep"},"petpet":{"enabled":true}}}"#,
        )
        .unwrap();
        let preset = Json::parse(
            r#"{"name":"t","plugins":{"quickCss":{"enabled":true,"note":"new"}}}"#,
        )
        .unwrap();

        let changes = merge(&mut settings, &preset).unwrap();

        assert_eq!(changes.turned_on, vec!["quickCss".to_string()]);
        assert!(changes.turned_off.is_empty());
        assert_eq!(changes.options, 1);

        // safeMode is not a plugin option, so it stays as it was.
        assert_eq!(settings.get("safeMode").unwrap().as_bool(), Some(true));

        let plugins = settings.get("plugins").unwrap().as_object().unwrap();
        assert_eq!(plugins.len(), 2);
        // petpet is not in the preset, so its switch stays as it was.
        let petpet = plugins.iter().find(|(key, _)| key == "petpet").unwrap();
        assert_eq!(petpet.1.get("enabled").unwrap().as_bool(), Some(true));

        let quick = plugins.iter().find(|(key, _)| key == "quickCss").unwrap();
        assert_eq!(quick.1.get("enabled").unwrap().as_bool(), Some(true));
        assert_eq!(quick.1.get("note").unwrap().as_str(), Some("new"));
    }

    #[test]
    fn merge_reports_a_switch_turned_off() {
        let mut settings =
            Json::parse(r#"{"plugins":{"messageLogger":{"enabled":true}}}"#).unwrap();
        let preset =
            Json::parse(r#"{"plugins":{"messageLogger":{"enabled":false}}}"#).unwrap();

        let changes = merge(&mut settings, &preset).unwrap();

        assert_eq!(changes.turned_off, vec!["messageLogger".to_string()]);
        assert!(changes.turned_on.is_empty());
    }

    #[test]
    fn applies_a_builtin_preset_to_a_settings_file() {
        let dir = temp_dir("apply");
        std::env::set_var("RIFTCORD_DATA", &dir);

        let settings_file = paths::settings_file();
        fs::create_dir_all(settings_file.parent().unwrap()).unwrap();
        fs::write(
            &settings_file,
            r#"{"version":1,"safeMode":true,"plugins":{"quickCss":{"enabled":false,"note":"keep"}}}"#,
        )
        .unwrap();

        let report = apply("minimal", false).unwrap();
        assert_eq!(report.preset, "minimal");
        assert!(report.file.is_none());

        let saved = Json::parse(&fs::read_to_string(&settings_file).unwrap()).unwrap();
        assert_eq!(saved.get("safeMode").unwrap().as_bool(), Some(true));

        let plugins = saved.get("plugins").unwrap().as_object().unwrap();
        let quick = plugins.iter().find(|(key, _)| key == "quickCss").unwrap();
        assert_eq!(quick.1.get("enabled").unwrap().as_bool(), Some(true));
        assert_eq!(quick.1.get("note").unwrap().as_str(), Some("keep"));
        assert!(report.changes.turned_on.iter().any(|id| id == "quickCss"));

        std::env::remove_var("RIFTCORD_DATA");
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn names_an_unknown_preset_clearly() {
        let error = find("no-such-preset").unwrap_err();
        assert!(error.contains("no preset named 'no-such-preset'"), "{error}");
    }
}
