// RiftCord command line tool.
//
//   riftcord doctor          show every Discord install on this computer
//   riftcord install         load RiftCord into Discord
//   riftcord uninstall       put Discord back
//   riftcord status          show what is installed where
//   riftcord import          copy Vencord settings into RiftCord
//   riftcord path            print the RiftCord data folder
//   riftcord version         print the RiftCord version

use std::env;
use std::process::ExitCode;

use riftcord_core::{detect, import, install, paths, payload, Channel, Engine, Install};

const HELP: &str = "\
RiftCord - a Discord client mod that is built to survive Discord's move to Rust

Usage: riftcord <command> [options]

Commands:
  doctor                       Show Discord installs, state and data folder
  install [options]            Load RiftCord into Discord
  uninstall [options]          Remove RiftCord and restore Discord
  status                       Short status of every install
  import [options]             Copy plugin switches from Vencord or Equicord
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
";

fn main() -> ExitCode {
    let args: Vec<String> = env::args().skip(1).collect();
    let command = args.first().map(String::as_str).unwrap_or("help");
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
        "doctor" => doctor(),
        "status" => status(),
        "install" => run_install(rest),
        "uninstall" => run_uninstall(rest),
        "import" => run_import(rest),
        other => Err(format!("unknown command '{other}'. Try `riftcord help`.")),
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
                "no {wanted}{} install found. Run `riftcord doctor`.",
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
