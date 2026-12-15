//! RiftCord core: Discord detection, installer, settings import.
//!
//! This crate has no dependencies. It builds offline and stays small.

pub mod detect;
pub mod import;
pub mod install;
pub mod json;
pub mod paths;
pub mod payload;
pub mod preset;

pub use detect::{find_all, Channel, Engine, Install};
pub use install::{inspect, install, uninstall, InstallOptions, State};
