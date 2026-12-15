//! Install and remove the RiftCord loader.
//!
//! How the Electron part works:
//!
//! 1. Discord starts `resources/app.asar` when `resources/app` does not exist.
//! 2. RiftCord moves the real `app.asar` to `_app.asar` and makes a small
//!    `resources/app` folder. Electron starts that folder instead.
//! 3. The folder loads RiftCord's `patcher.js`, which hands control back to
//!    `_app.asar` after it hooks the window options and the preload script.
//!
//! No archive has to be written by hand, and every file stays readable and
//! easy to remove. `uninstall` puts `app.asar` back.

use std::fs;
use std::path::{Path, PathBuf};

use crate::detect::{Engine, Install};
use crate::json::Json;
use crate::paths;
use crate::payload;

pub const STUB_FOLDER: &str = "app";
pub const STUB_NAME: &str = "riftcord";

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum State {
    /// Plain Discord.
    Clean,
    /// RiftCord is installed, with this version.
    RiftCord(String),
    /// Vencord (or Equicord) is installed.
    Vencord,
    /// Some other mod left `app.asar` in place.
    ForeignMod,
    /// `_app.asar` exists but there is no loader. A broken install.
    HalfInstalled,
}

impl State {
    pub fn describe(&self) -> String {
        match self {
            State::Clean => "clean".to_string(),
            State::RiftCord(version) if version.is_empty() => "RiftCord".to_string(),
            State::RiftCord(version) => format!("RiftCord {}", version),
            State::Vencord => "Vencord".to_string(),
            State::ForeignMod => "another mod".to_string(),
            State::HalfInstalled => "half installed (needs repair)".to_string(),
        }
    }
}

#[derive(Debug, Clone, Default)]
pub struct InstallOptions {
    pub dry_run: bool,
    pub take_over: bool,
}

#[derive(Debug, Clone, Default)]
pub struct Report {
    pub actions: Vec<String>,
    pub dry_run: bool,
}

impl Report {
    pub fn say(&mut self, message: impl Into<String>) {
        self.actions.push(message.into());
    }
}

pub fn inspect(resources: &Path) -> State {
    let stub_folder = resources.join(STUB_FOLDER);
    let stub_asar = resources.join("app.asar");
    let real_asar = resources.join("_app.asar");

    if stub_folder.is_dir() {
        let pkg = fs::read_to_string(stub_folder.join("package.json")).unwrap_or_default();
        if pkg.contains(STUB_NAME) {
            let version = fs::read_to_string(stub_folder.join("index.js"))
                .ok()
                .and_then(|text| find_version(&text))
                .unwrap_or_default();
            return State::RiftCord(version);
        }
        return State::ForeignMod;
    }

    if stub_asar.exists() {
        let head = read_head(&stub_asar, 8192);
        if head.contains(STUB_NAME) {
            return State::RiftCord(find_version(&head).unwrap_or_default());
        }
        if head.contains("Vencord") || head.contains("vencord") {
            return State::Vencord;
        }
        return State::ForeignMod;
    }

    if real_asar.exists() {
        return State::HalfInstalled;
    }

    State::Clean
}

pub fn install(install: &Install, opts: &InstallOptions) -> Result<Report, String> {
    if install.engine == Engine::Phoenix {
        return Err(format!(
            "{} is the Phoenix build. RiftCord does not patch Phoenix yet.\n\
             The Phoenix mode lands in the next batch. Use the Electron install for now.",
            install.channel.display()
        ));
    }

    let resources = install
        .resources
        .clone()
        .ok_or("this Discord install has no resources folder")?;

    let state = inspect(&resources);
    match &state {
        State::Vencord | State::ForeignMod if !opts.take_over => {
            return Err(format!(
                "{} is already modified by {}. Vencord will stop working if RiftCord takes the slot.\n\
                 Run with --take-over to replace it. RiftCord keeps the original app.asar, and Vencord's own files are left alone.",
                resources.display(),
                state.describe()
            ));
        }
        _ => {}
    }

    let mut report = Report { dry_run: opts.dry_run, ..Default::default() };
    let data_dir = paths::data_dir();

    report.say(format!("Discord: {}", install.app_dir.display()));
    report.say(format!("Channel: {}", install.channel.as_str()));
    report.say(format!("State: {}", state.describe()));
    report.say(format!("Data folder: {}", data_dir.display()));

    write_payload(&data_dir, opts.dry_run, &mut report)?;
    write_defaults(&data_dir, opts.dry_run, &mut report)?;

    // 1. Keep the real app.asar at _app.asar.
    let real_asar = resources.join("_app.asar");
    let stub_asar = resources.join("app.asar");

    if !real_asar.exists() {
        if stub_asar.exists() {
            report.say("Backing up app.asar to _app.asar");
            if !opts.dry_run {
                fs::rename(&stub_asar, &real_asar).map_err(|e| format!("cannot rename app.asar: {e}"))?;
            }
        } else {
            return Err("app.asar is missing. Repair Discord first.".to_string());
        }
    } else if stub_asar.exists() {
        report.say("Removing the old mod stub (app.asar)");
        if !opts.dry_run {
            fs::remove_file(&stub_asar).map_err(|e| format!("cannot remove app.asar: {e}"))?;
        }
    }

    // 2. Write the loader folder.
    let stub_folder = resources.join(STUB_FOLDER);
    let index_js = format!(
        "// RiftCord loader {}. Generated by `RiftCordInstaller install`. Do not edit.\n\
         process.env.RIFTCORD_DATA = {};\n\
         process.env.RIFTCORD_VERSION = \"{}\";\n\
         require({});\n",
        payload::VERSION,
        js_string(&data_dir),
        payload::VERSION,
        js_string(&data_dir.join("runtime").join("main").join("patcher.js")),
    );
    let package_json = format!(
        "{{\n  \"name\": \"{}\",\n  \"version\": \"{}\",\n  \"main\": \"index.js\"\n}}\n",
        STUB_NAME,
        payload::VERSION
    );

    report.say(format!("Writing loader to {}", stub_folder.display()));
    if !opts.dry_run {
        fs::create_dir_all(&stub_folder).map_err(|e| format!("cannot create loader folder: {e}"))?;
        write_if_changed(&stub_folder.join("index.js"), &index_js)?;
        write_if_changed(&stub_folder.join("package.json"), &package_json)?;
    }

    // 3. Remember what we did, so uninstall needs no guessing.
    let manifest = Json::Object(vec![
        ("version".into(), Json::String(payload::VERSION.into())),
        (
            "resources".into(),
            Json::String(resources.display().to_string()),
        ),
        ("channel".into(), Json::String(install.channel.as_str().into())),
        (
            "replacedMod".into(),
            if matches!(state, State::Vencord | State::ForeignMod) {
                Json::String(state.describe())
            } else {
                Json::Null
            },
        ),
    ]);
    report.say("Writing install manifest");
    if !opts.dry_run {
        if let Some(parent) = paths::manifest_file().parent() {
            fs::create_dir_all(parent).map_err(|e| format!("cannot create data folder: {e}"))?;
        }
        write_if_changed(&paths::manifest_file(), &manifest.to_pretty())?;
    }

    report.say("Restart Discord to load RiftCord");
    Ok(report)
}

pub fn uninstall(install: &Install, dry_run: bool) -> Result<Report, String> {
    let resources = install
        .resources
        .clone()
        .ok_or("this Discord install has no resources folder")?;

    let mut report = Report { dry_run, ..Default::default() };
    let stub_folder = resources.join(STUB_FOLDER);
    let stub_asar = resources.join("app.asar");
    let real_asar = resources.join("_app.asar");

    let state = inspect(&resources);
    if !matches!(state, State::RiftCord(_)) && state != State::HalfInstalled {
        return Err(format!(
            "RiftCord is not installed in {}. Current state: {}",
            resources.display(),
            state.describe()
        ));
    }

    if stub_folder.is_dir() {
        report.say(format!("Removing {}", stub_folder.display()));
        if !dry_run {
            fs::remove_dir_all(&stub_folder).map_err(|e| format!("cannot remove loader: {e}"))?;
        }
    }

    if stub_asar.exists() {
        report.say("Removing the loader stub (app.asar)");
        if !dry_run {
            fs::remove_file(&stub_asar).map_err(|e| format!("cannot remove stub: {e}"))?;
        }
    }

    if real_asar.exists() {
        report.say("Restoring the original app.asar");
        if !dry_run {
            fs::rename(&real_asar, &resources.join("app.asar"))
                .map_err(|e| format!("cannot restore app.asar: {e}"))?;
        }
    }

    if paths::manifest_file().exists() && !dry_run {
        let _ = fs::remove_file(paths::manifest_file());
    }

    report.say("Restart Discord to finish");
    Ok(report)
}

fn write_payload(data_dir: &Path, dry_run: bool, report: &mut Report) -> Result<(), String> {
    let runtime = data_dir.join("runtime");
    let plugins_dir = data_dir.join("plugins");
    report.say(format!("Writing runtime files to {}", runtime.display()));
    report.say(format!(
        "Writing {} plugins to {}",
        payload::PLUGINS.len(),
        plugins_dir.display()
    ));
    if dry_run {
        return Ok(());
    }
    for (relative, contents) in payload::FILES {
        let target: PathBuf = runtime.join(relative);
        write_if_changed(&target, contents)?;
    }

    // Shipped plugins live in the plugins folder, next to the plugins a user
    // adds by hand. Older builds kept them in runtime/plugins; remove that
    // copy so each plugin appears once.
    for (folder, contents) in payload::PLUGINS {
        let target = plugins_dir.join(folder).join("index.js");
        write_if_changed(&target, contents)?;
    }
    let legacy = runtime.join("plugins");
    if legacy.is_dir() {
        fs::remove_dir_all(&legacy).map_err(|e| format!("cannot remove old plugins copy: {e}"))?;
    }
    Ok(())
}

fn write_defaults(data_dir: &Path, dry_run: bool, report: &mut Report) -> Result<(), String> {
    if !data_dir.exists() {
        report.say(format!("Creating {}", data_dir.display()));
        if !dry_run {
            fs::create_dir_all(data_dir).map_err(|e| format!("cannot create data folder: {e}"))?;
        }
    }
    if dry_run {
        return Ok(());
    }

    let settings = paths::settings_file();
    if !settings.exists() {
        let defaults = Json::Object(vec![
            ("version".into(), Json::Number(1.0)),
            ("safeMode".into(), Json::Bool(false)),
            (
                "plugins".into(),
                Json::Object(vec![
                    ("quickCss".into(), enabled(true)),
                    ("themes".into(), enabled(true)),
                    ("enableDevtools".into(), enabled(false)),
                    ("disableBackgroundOptimization".into(), enabled(true)),
                    ("winCtrlQ".into(), enabled(true)),
                ]),
            ),
        ]);
        if let Some(parent) = settings.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("cannot create settings folder: {e}"))?;
        }
        write_if_changed(&settings, &defaults.to_pretty())?;
    }

    let quick_css = paths::quick_css_file();
    if !quick_css.exists() {
        write_if_changed(
            &quick_css,
            "/* RiftCord quick CSS. Changes apply while Discord runs. */\n",
        )?;
    }

    fs::create_dir_all(paths::themes_dir()).map_err(|e| format!("cannot create themes folder: {e}"))?;
    fs::create_dir_all(paths::external_plugins_dir())
        .map_err(|e| format!("cannot create plugins folder: {e}"))?;
    fs::create_dir_all(paths::data_dir().join("logs"))
        .map_err(|e| format!("cannot create logs folder: {e}"))?;

    Ok(())
}

fn enabled(value: bool) -> Json {
    Json::Object(vec![("enabled".into(), Json::Bool(value))])
}

fn write_if_changed(path: &Path, contents: &str) -> Result<(), String> {
    if let Ok(existing) = fs::read_to_string(path) {
        if existing == contents {
            return Ok(());
        }
    }
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("cannot create {}: {e}", parent.display()))?;
    }
    fs::write(path, contents).map_err(|e| format!("cannot write {}: {e}", path.display()))
}

fn read_head(path: &Path, limit: usize) -> String {
    let Ok(bytes) = fs::read(path) else {
        return String::new();
    };
    let slice = &bytes[..bytes.len().min(limit)];
    String::from_utf8_lossy(slice).to_string()
}

fn find_version(text: &str) -> Option<String> {
    let marker = "// RiftCord loader ";
    let start = text.find(marker)? + marker.len();
    let mut version = String::new();
    for ch in text[start..].chars() {
        if ch.is_ascii_digit() || ch == '.' {
            version.push(ch);
        } else {
            break;
        }
    }
    if version.is_empty() {
        None
    } else {
        Some(version)
    }
}

/// Make a JavaScript string literal from a path. Forward slashes work on
/// Windows and avoid escape problems.
pub fn js_string(path: &Path) -> String {
    let text = path.display().to_string().replace('\\', "/");
    format!("\"{}\"", text.replace('"', "\\\""))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("riftcord-test-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn finds_clean_state() {
        let dir = temp_dir("clean");
        assert_eq!(inspect(&dir), State::Clean);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn finds_vencord_state() {
        let dir = temp_dir("vencord");
        fs::write(dir.join("_app.asar"), "real").unwrap();
        fs::write(
            dir.join("app.asar"),
            "require(\"C:\\Users\\x\\AppData\\Roaming\\Vencord\\dist\\patcher.js\")",
        )
        .unwrap();
        assert_eq!(inspect(&dir), State::Vencord);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn js_string_uses_forward_slashes() {
        let text = js_string(Path::new(r"C:\Users\Panda\AppData"));
        assert_eq!(text, "\"C:/Users/Panda/AppData\"");
    }
}
