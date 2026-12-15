//! Phoenix mode for RiftCord: payload rules, and the plan for the local proxy.
//!
//! # What works now
//!
//! * [`rules`]: pure functions that filter or rewrite a Discord payload that is
//!   already parsed as JSON. Four unit tests cover them.
//! * [`proxy::plan`]: the steps of a working proxy, the loopback address and
//!   the upstream hosts, as data. A test checks the address is loopback only.
//!
//! # What does not exist yet
//!
//! There is no socket, no TLS, no certificate, no Gateway decoding and no
//! in-process Phoenix hook. [`proxy::MISSING`] lists those items so a CLI or a
//! user reads the limit, not a guess.
//!
//! The crate exists now so the rule set and the plan can be built and tested
//! while Phoenix is still in development. When a Phoenix build can be tried,
//! the proxy steps become code and the rules do not change.

pub mod proxy;
pub mod rules;

/// The crate version, taken from `Cargo.toml`.
pub const VERSION: &str = env!("CARGO_PKG_VERSION");

/// A short line for `RiftCordInstaller doctor` to print.
pub fn status() -> String {
    format!(
        "Phoenix mode {}: rules ready, proxy planned ({} steps, {} not built)",
        VERSION,
        proxy::plan().steps.len(),
        proxy::MISSING.len()
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn status_names_both_halves() {
        let text = status();
        assert!(text.contains("rules ready"));
        assert!(text.contains("proxy planned"));
        assert!(text.contains("not built"));
    }
}
