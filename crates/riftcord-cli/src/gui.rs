//! The installer and uninstaller GUI.
//!
//! On Windows the whole program is one native dialog: Yes installs, No
//! uninstalls, Cancel closes. The dialog comes straight from user32.dll, so
//! there is no extra crate and the build stays offline.
//!
//! On Linux and macOS the same flow runs as a small numbered text menu.
//!
//! The dialog itself cannot be unit tested (it waits for a click), so every
//! decision lives in pure functions above the `Ui` trait: `plan`, `summary`
//! and `Choice::from_menu_answer`. The tests at the bottom cover those.

#[cfg(not(windows))]
use std::io::{self, BufRead, Write};

use riftcord_core::{detect, install, Engine, Install, State};

pub const TITLE: &str = "RiftCord Installer";

pub const MENU_TEXT: &str = "Yes    = install RiftCord into Discord\n\
                             No     = uninstall RiftCord\n\
                             Cancel = close";

pub const TAKE_OVER_TEXT: &str =
    "Vencord or another mod already holds Discord's slot.\n\n\
     Yes = take the slot for RiftCord. The original app.asar is kept, and\n\
     Vencord's own files are left alone.\n\
     No  = leave it as it is.";

pub const CANCELLED: &str = "Closed without changes.";
pub const NO_DISCORD: &str =
    "Discord was not found on this computer. Install Discord first, then run this again.";
pub const NOT_INSTALLED: &str =
    "RiftCord is not installed in Discord, so there is nothing to remove.";

/// What the person picked in the first dialog or menu.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Choice {
    Install,
    Uninstall,
    TakeOver,
    Cancel,
}

impl Choice {
    /// Map a MessageBoxW answer (IDYES 6, IDNO 7, IDCANCEL 2, 0 on failure).
    pub fn from_menu_answer(answer: i32) -> Choice {
        match answer {
            6 => Choice::Install,
            7 => Choice::Uninstall,
            _ => Choice::Cancel,
        }
    }

    /// Map a Yes/No answer to "take the slot?".
    pub fn from_take_over_answer(answer: i32) -> Choice {
        if answer == 6 {
            Choice::TakeOver
        } else {
            Choice::Cancel
        }
    }
}

/// What actually happens.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Action {
    Install { take_over: bool },
    Uninstall,
}

/// The result of one decision, with no side effects.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Plan {
    Run(Action),
    AskTakeOver,
    Notice(&'static str),
}

/// Decide what one choice means for a given Discord state.
///
/// `has_resources` is false when Discord was found but has no resources
/// folder to patch.
pub fn plan(choice: Choice, state: &State, has_resources: bool) -> Plan {
    if choice == Choice::Cancel {
        return Plan::Notice(CANCELLED);
    }
    if !has_resources {
        return Plan::Notice(NO_DISCORD);
    }

    match choice {
        Choice::Cancel => Plan::Notice(CANCELLED),
        Choice::TakeOver => Plan::Run(Action::Install { take_over: true }),
        Choice::Install => match state {
            State::Clean | State::RiftCord(_) | State::HalfInstalled => {
                Plan::Run(Action::Install { take_over: false })
            }
            State::Vencord | State::ForeignMod => Plan::AskTakeOver,
        },
        Choice::Uninstall => match state {
            State::RiftCord(_) | State::HalfInstalled => Plan::Run(Action::Uninstall),
            _ => Plan::Notice(NOT_INSTALLED),
        },
    }
}

/// Turn a report into the text the last dialog shows.
pub fn summary(actions: &[String]) -> String {
    let mut out = String::from("Done.\n");
    for action in actions {
        out.push_str("\n  - ");
        out.push_str(action);
    }
    out.trim_end().to_string()
}

/// The UI the flow talks to. The dialog and the text menu both implement it.
pub trait Ui {
    fn menu(&mut self) -> Choice;
    fn ask_take_over(&mut self) -> Choice;
    fn say(&mut self, text: &str);
    /// True when the flow should show the menu again.
    fn again(&mut self) -> bool;
}

/// The whole flow, shared by the dialogs and the text menu.
pub fn drive(ui: &mut dyn Ui) -> Result<(), String> {
    loop {
        let choice = ui.menu();
        if choice == Choice::Cancel {
            ui.say(CANCELLED);
            return Ok(());
        }

        let installs: Vec<Install> = detect::find_all()
            .into_iter()
            .filter(|install| install.engine == Engine::Electron)
            .collect();
        let Some(target) = choose_install(installs) else {
            ui.say(NO_DISCORD);
            return Ok(());
        };

        let state = target
            .resources
            .as_deref()
            .map(install::inspect)
            .unwrap_or(State::Clean);
        let has_resources = target.resources.is_some();

        let action = match plan(choice, &state, has_resources) {
            Plan::Notice(text) => {
                ui.say(text);
                if !ui.again() {
                    return Ok(());
                }
                continue;
            }
            Plan::AskTakeOver => {
                if ui.ask_take_over() == Choice::TakeOver {
                    Action::Install { take_over: true }
                } else {
                    ui.say(CANCELLED);
                    if !ui.again() {
                        return Ok(());
                    }
                    continue;
                }
            }
            Plan::Run(action) => action,
        };

        match run_action(action, &target) {
            Ok(text) => ui.say(&text),
            Err(error) => ui.say(&format!("Could not finish.\n\n{error}")),
        }

        if !ui.again() {
            return Ok(());
        }
    }
}

/// Pick the Electron install to work on: the newest version wins, the same
/// rule the command line uses.
pub fn choose_install(mut installs: Vec<Install>) -> Option<Install> {
    installs.sort_by(|a, b| version_key(b).cmp(&version_key(a)));
    installs.into_iter().next()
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

/// Do the work and return the text to show.
fn run_action(action: Action, target: &Install) -> Result<String, String> {
    let report = match action {
        Action::Install { take_over } => install::install(
            target,
            &install::InstallOptions {
                dry_run: false,
                take_over,
            },
        )?,
        Action::Uninstall => install::uninstall(target, false)?,
    };
    Ok(summary(&report.actions))
}

// --- Windows: native dialog ------------------------------------------------

#[cfg(windows)]
mod win {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;

    use super::TITLE;

    #[link(name = "user32")]
    extern "system" {
        fn MessageBoxW(
            hwnd: *mut core::ffi::c_void,
            text: *const u16,
            caption: *const u16,
            utype: u32,
        ) -> i32;
    }

    pub const MB_YESNOCANCEL: u32 = 0x3;
    pub const MB_YESNO: u32 = 0x4;
    pub const MB_OK: u32 = 0x0;
    pub const ICON_QUESTION: u32 = 0x20;
    pub const ICON_INFO: u32 = 0x40;

    fn wide(text: &str) -> Vec<u16> {
        OsStr::new(text)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect()
    }

    /// Show one dialog and return the button number that was pressed.
    pub fn show(text: &str, flags: u32) -> i32 {
        let text = wide(text);
        let title = wide(TITLE);
        // SAFETY: both strings are valid, null-terminated UTF-16 buffers that
        // live for the whole call, and hwnd is left null for "no parent".
        unsafe { MessageBoxW(std::ptr::null_mut(), text.as_ptr(), title.as_ptr(), flags) }
    }
}

#[cfg(windows)]
struct Dialogs;

#[cfg(windows)]
impl Ui for Dialogs {
    fn menu(&mut self) -> Choice {
        Choice::from_menu_answer(win::show(
            MENU_TEXT,
            win::MB_YESNOCANCEL | win::ICON_QUESTION,
        ))
    }

    fn ask_take_over(&mut self) -> Choice {
        Choice::from_take_over_answer(win::show(
            TAKE_OVER_TEXT,
            win::MB_YESNO | win::ICON_QUESTION,
        ))
    }

    fn say(&mut self, text: &str) {
        println!("{text}");
        win::show(text, win::MB_OK | win::ICON_INFO);
    }

    fn again(&mut self) -> bool {
        // One action per launch in the dialog: the summary is the last window.
        false
    }
}

// --- Linux and macOS: text menu --------------------------------------------

#[cfg(not(windows))]
fn read_line() -> Option<String> {
    let mut line = String::new();
    match io::stdin().lock().read_line(&mut line) {
        Ok(0) | Err(_) => None,
        Ok(_) => Some(line.trim().to_string()),
    }
}

#[cfg(not(windows))]
struct TextMenu;

#[cfg(not(windows))]
impl Ui for TextMenu {
    fn menu(&mut self) -> Choice {
        println!();
        println!("{TITLE}");
        println!("  1) Install RiftCord into Discord");
        println!("  2) Uninstall RiftCord");
        println!("  3) Quit");
        print!("Choose 1, 2 or 3: ");
        let _ = io::stdout().flush();

        match read_line().as_deref() {
            Some("1") => Choice::Install,
            Some("2") => Choice::Uninstall,
            _ => Choice::Cancel,
        }
    }

    fn ask_take_over(&mut self) -> Choice {
        println!();
        println!("{TAKE_OVER_TEXT}");
        print!("Take the slot? [y/N] ");
        let _ = io::stdout().flush();
        match read_line() {
            Some(answer) if answer.eq_ignore_ascii_case("y") || answer.eq_ignore_ascii_case("yes") => {
                Choice::TakeOver
            }
            _ => Choice::Cancel,
        }
    }

    fn say(&mut self, text: &str) {
        println!();
        println!("{text}");
    }

    fn again(&mut self) -> bool {
        print!("Do something else? [y/N] ");
        let _ = io::stdout().flush();
        match read_line() {
            Some(answer) if answer.eq_ignore_ascii_case("y") || answer.eq_ignore_ascii_case("yes") => {
                true
            }
            _ => false,
        }
    }
}

/// Open the installer GUI (Windows dialog) or the text menu (other systems).
pub fn run() -> Result<(), String> {
    #[cfg(windows)]
    {
        let mut ui = Dialogs;
        drive(&mut ui)
    }
    #[cfg(not(windows))]
    {
        let mut ui = TextMenu;
        drive(&mut ui)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn menu_answers_map_to_choices() {
        assert_eq!(Choice::from_menu_answer(6), Choice::Install);
        assert_eq!(Choice::from_menu_answer(7), Choice::Uninstall);
        assert_eq!(Choice::from_menu_answer(2), Choice::Cancel);
        assert_eq!(Choice::from_menu_answer(0), Choice::Cancel);
        assert_eq!(Choice::from_take_over_answer(6), Choice::TakeOver);
        assert_eq!(Choice::from_take_over_answer(7), Choice::Cancel);
    }

    #[test]
    fn clean_discord_installs_without_take_over() {
        assert_eq!(
            plan(Choice::Install, &State::Clean, true),
            Plan::Run(Action::Install { take_over: false })
        );
    }

    #[test]
    fn vencond_slot_asks_before_taking_over() {
        assert_eq!(plan(Choice::Install, &State::Vencord, true), Plan::AskTakeOver);
        assert_eq!(
            plan(Choice::TakeOver, &State::Vencord, true),
            Plan::Run(Action::Install { take_over: true })
        );
    }

    #[test]
    fn uninstall_only_when_riftcord_is_there() {
        assert_eq!(
            plan(Choice::Uninstall, &State::RiftCord("0.1.0".into()), true),
            Plan::Run(Action::Uninstall)
        );
        assert_eq!(
            plan(Choice::Uninstall, &State::HalfInstalled, true),
            Plan::Run(Action::Uninstall)
        );
        assert_eq!(
            plan(Choice::Uninstall, &State::Clean, true),
            Plan::Notice(NOT_INSTALLED)
        );
        assert_eq!(
            plan(Choice::Uninstall, &State::Vencord, true),
            Plan::Notice(NOT_INSTALLED)
        );
    }

    #[test]
    fn no_discord_and_cancel_are_notices() {
        assert_eq!(plan(Choice::Install, &State::Clean, false), Plan::Notice(NO_DISCORD));
        assert_eq!(plan(Choice::Cancel, &State::Clean, true), Plan::Notice(CANCELLED));
    }

    #[test]
    fn summary_lists_each_action() {
        let text = summary(&[
            "Backing up app.asar to _app.asar".to_string(),
            "Restart Discord to load RiftCord".to_string(),
        ]);
        assert!(text.starts_with("Done."));
        assert!(text.contains("  - Backing up app.asar to _app.asar"));
        assert!(text.contains("  - Restart Discord to load RiftCord"));
        assert_eq!(summary(&[]), "Done.");
    }
}
