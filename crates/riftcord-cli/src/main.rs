// RiftCordInstaller, the installer and command line tool.
//
//   RiftCordInstaller doctor          show every Discord install on this computer
//   RiftCordInstaller install         load RiftCord into Discord
//   RiftCordInstaller uninstall       put Discord back
//   RiftCordInstaller status          show what is installed where
//   RiftCordInstaller import          copy Vencord settings into RiftCord
//   RiftCordInstaller preset          list or apply a preset
//   RiftCordInstaller gui             open the installer window (no arguments does the same on Windows)
//   RiftCordInstaller path            print the RiftCord data folder
//   RiftCordInstaller version         print the RiftCord version

mod gui;

use std::env;
use std::process::ExitCode;

use riftcord_core::{detect, import, install, paths, payload, preset, Channel, Engine, Install};

const HELP: &str = "\
RiftCord - a Discord client mod that is built to survive Discord's move to Rust

Usage: RiftCordInstaller <command> [options]

Commands:
  gui                          Open the installer window (install or uninstall)
  doctor                       Show Discord installs, state and data folder
  install [options]            Load RiftCord into Discord
  uninstall [options]          Remove RiftCord and restore Discord
  status                       Short status of every install
  import [options]             Copy plugin switches from Vencord or Equicord
  preset list                  Show the presets in this build and in your data folder
  preset apply <name>          Set switch and option values from a preset
  path                         Print the RiftCord data folder
  version                      Print the version

install options:
  --channel <stable|ptb|canary|development>  Pick one install
  --dry-run                    Show the steps, change nothing
  --take-over                  Replace Vencord or another mod in the same slot

uninstall options:
  --channel <name>             Pick one install
  --dry-run                    Show the steps, change nothing

import options:
  --from <file>                Use this settings file
  --dry-run                    Show the result, write nothing

preset options:
  --from <file>                Use this preset file instead of a name
  --dry-run                    Show what would change, write nothing
";

fn main() -> ExitCode {
    let args: Vec<String> = env::args().skip(1).collect();
    // A double click on RiftCordInstaller.exe has no arguments. On Windows that
    // opens the window; other systems have no window, so they get the help.
    let default_command = if cfg!(windows) { "gui" } else { "help" };
    let command = args.first().map(String::as_str).unwrap_or(default_command);
    let rest = if args.is_empty() { &args[..] } else { &args[1..] };

    let result = match command {
        "help" | "-h" | "--help" => {
            print!("{HELP}");
            Ok(())
        }
        "version" | "-v" | "--version" => {
            println!("RiftCord {}", payload::VERSION);
            Ok(())
        }
        "path" => {
            println!("{}", paths::data_dir().display());
            Ok(())
        }
        "gui" => gui::run(),
        "doctor" => doctor(),
        "status" => status(),
        "install" => run_install(rest),
        "uninstall" => run_uninstall(rest),
        "import" => run_import(rest),
        "preset" => run_preset(rest),
        other => Err(format!("unknown command '{other}'. Try `RiftCordInstaller help`.")),
    };

    match result {
        Ok(()) => ExitCode::SUCCESS,
        Err(message) => {
            eprintln!("error: {message}");
            ExitCode::FAILURE
        }
    }
}

fn doctor() -> Result<(), String> {
    let installs = detect::find_all();
    println!("RiftCord {}", payload::VERSION);
    println!("Data folder: {}", paths::data_dir().display());
    println!();

    if installs.is_empty() {
        println!("No Discord install found.");
        println!("Looked in the usual folders for Discord, PTB, Canary and Development.");
        return Ok(());
    }

    for install in &installs {
        println!("{}", install.channel.display());
        println!("  engine:   {}", install.engine.as_str());
        println!("  folder:   {}", install.app_dir.display());
        if let Some(version) = &install.version {
            println!("  version:  {version}");
        }
        if let Some(resources) = &install.resources {
            println!("  resources: {}", resources.display());
            println!("  state:    {}", install::inspect(resources).describe());
        }
        if let Some(data) = &install.phoenix_data {
            println!("  phoenix:  {}", data.display());
        }
        println!();
    }

    match import::find_first() {
        Some(file) => println!("Vencord settings: {}", file.display()),
        None => println!("Vencord settings: not found"),
    }

    Ok(())
}

fn status() -> Result<(), String> {
    let installs = detect::find_all();
    if installs.is_empty() {
        println!("No Discord install found.");
        return Ok(());
    }

    for install in &installs {
        let state = install
            .resources
            .as_deref()
            .map(install::inspect)
            .map(|state| state.describe())
            .unwrap_or_else(|| "not patched".to_string());
        println!(
            "{:<20} {:<9} {}",
            install.channel.display(),
            install.engine.as_str(),
            state
        );
    }
    Ok(())
}

fn run_install(args: &[String]) -> Result<(), String> {
    let dry_run = has_flag(args, "--dry-run");
    let take_over = has_flag(args, "--take-over");
    let channel = parse_channel(args)?;

    let target = pick(channel, Engine::Electron)?;
    let report = install::install(
        &target,
        &install::InstallOptions { dry_run, take_over },
    )?;

    print_report(&report.actions, report.dry_run);
    Ok(())
}

fn run_uninstall(args: &[String]) -> Result<(), String> {
    let dry_run = has_flag(args, "--dry-run");
    let channel = parse_channel(args)?;
    let target = pick(channel, Engine::Electron)?;

    let report = install::uninstall(&target, dry_run)?;
    print_report(&report.actions, report.dry_run);
    Ok(())
}

fn run_import(args: &[String]) -> Result<(), String> {
    let dry_run = has_flag(args, "--dry-run");
    let source = match value_of(args, "--from") {
        Some(path) => std::path::PathBuf::from(path),
        None => import::find_first().ok_or(
            "no Vencord settings found. Pass the file with --from <file>.".to_string(),
        )?,
    };

    let result = import::import(&source, dry_run)?;

    println!("Read: {}", result.source.display());
    println!(
        "Enabled plugins: {} of {}",
        result.enabled_plugins.len(),
        result.total_plugins
    );
    if !result.enabled_plugins.is_empty() {
        println!("  {}", result.enabled_plugins.join(", "));
    }
    if dry_run {
        println!("Dry run: settings not written.");
    } else {
        println!("Wrote: {}", paths::settings_file().display());
        println!("Plugins RiftCord does not have yet keep their switch for a later batch.");
    }
    Ok(())
}

fn run_preset(args: &[String]) -> Result<(), String> {
    let sub = args.first().map(String::as_str).unwrap_or("list");

    match sub {
        "list" => {
            let presets = preset::list();
            if presets.is_empty() {
                println!("No presets found.");
                return Ok(());
            }

            println!("Presets:");
            for (name, description, is_file) in presets {
                let suffix = if is_file { "  (yours, in the data folder)" } else { "" };
                println!("  {name:<10}{suffix}");
                if !description.is_empty() {
                    println!("            {description}");
                }
            }
            println!();
            println!("Apply one with `RiftCordInstaller preset apply <name>`.");
            Ok(())
        }
        "apply" => {
            let dry_run = has_flag(args, "--dry-run");
            let name = match value_of(args, "--from") {
                Some(path) => path,
                None => args
                    .iter()
                    .skip(1)
                    .find(|arg| !arg.starts_with('-'))
                    .cloned()
                    .ok_or(
                        "name a preset: `RiftCordInstaller preset apply minimal`".to_string(),
                    )?,
            };

            let report = preset::apply(&name, dry_run)?;

            println!("Preset: {}", report.preset);
            match &report.file {
                Some(file) => println!("From:   {}", file.display()),
                None => println!("From:   built into RiftCord {}", payload::VERSION),
            }

            println!("Switched on:  {}", report.changes.turned_on.len());
            if !report.changes.turned_on.is_empty() {
                println!("  {}", report.changes.turned_on.join(", "));
            }
            println!("Switched off: {}", report.changes.turned_off.len());
            if !report.changes.turned_off.is_empty() {
                println!("  {}", report.changes.turned_off.join(", "));
            }
            println!("Option values set: {}", report.changes.options);

            if report.dry_run {
                println!("Dry run: settings not written.");
            } else {
                println!("Wrote: {}", paths::settings_file().display());
                println!("Restart Discord to load the plugin switches.");
            }
            Ok(())
        }
        other => Err(format!(
            "unknown preset command '{other}'. Use `preset list` or `preset apply <name>`."
        )),
    }
}

fn pick(channel: Option<Channel>, engine: Engine) -> Result<Install, String> {
    let installs = detect::find_all();
    let matching: Vec<Install> = installs
        .into_iter()
        .filter(|install| install.engine == engine)
        .filter(|install| channel.map_or(true, |wanted| install.channel == wanted))
        .collect();

    match matching.len() {
        0 => {
            let wanted = match channel {
                Some(channel) => format!("{} on ", channel.display()),
                None => String::new(),
            };
            Err(format!(
                "no {wanted}{} install found. Run `RiftCordInstaller doctor`.",
                engine.as_str()
            ))
        }
        1 => Ok(matching.into_iter().next().unwrap()),
        _ => {
            // Several folders for one channel means Discord updated and left
            // the old folder behind. The newest one is the live install.
            let mut channels: Vec<u8> = matching.iter().map(|i| i.channel as u8).collect();
            channels.sort_unstable();
            channels.dedup();

            if channels.len() == 1 {
                let mut sorted = matching;
                sorted.sort_by(|a, b| version_key(b).cmp(&version_key(a)));
                let newest = sorted.remove(0);
                println!(
                    "Several folders for {}; using the newest: {}",
                    newest.channel.display(),
                    newest.version.clone().unwrap_or_default()
                );
                return Ok(newest);
            }

            println!("More than one channel matched:");
            for install in &matching {
                println!("  {}  {}", install.channel.as_str(), install.app_dir.display());
            }
            Err("pick one with --channel <name>".to_string())
        }
    }
}

fn version_key(install: &Install) -> Vec<u64> {
    install
        .version
        .as_deref()
        .unwrap_or("0")
        .split(|c: char| !c.is_ascii_digit())
        .filter(|part| !part.is_empty())
        .map(|part| part.parse::<u64>().unwrap_or(0))
        .collect()
}

fn parse_channel(args: &[String]) -> Result<Option<Channel>, String> {
    let Some(value) = value_of(args, "--channel") else {
        return Ok(None);
    };
    match value.to_ascii_lowercase().as_str() {
        "stable" | "discord" => Ok(Some(Channel::Stable)),
        "ptb" | "discordptb" => Ok(Some(Channel::Ptb)),
        "canary" | "discordcanary" => Ok(Some(Channel::Canary)),
        "development" | "dev" => Ok(Some(Channel::Development)),
        other => Err(format!(
            "unknown channel '{other}'. Use stable, ptb, canary or development."
        )),
    }
}

fn has_flag(args: &[String], name: &str) -> bool {
    args.iter().any(|arg| arg == name)
}

fn value_of(args: &[String], name: &str) -> Option<String> {
    let mut iter = args.iter();
    while let Some(arg) = iter.next() {
        if arg == name {
            return iter.next().cloned();
        }
        if let Some(rest) = arg.strip_prefix(&format!("{name}=")) {
            return Some(rest.to_string());
        }
    }
    None
}

fn print_report(actions: &[String], dry_run: bool) {
    let prefix = if dry_run { "would " } else { "" };
    for action in actions {
        println!("  {prefix}{}", lower_first(action));
    }
}

fn lower_first(text: &str) -> String {
    let mut chars = text.chars();
    match chars.next() {
        Some(first) => first.to_lowercase().collect::<String>() + chars.as_str(),
        None => String::new(),
    }
}
