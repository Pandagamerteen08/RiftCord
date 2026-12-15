//! The plan for the local proxy, as data.
//!
//! Nothing in this file opens a socket. `plan()` returns the steps a working
//! proxy would take, the loopback address it would listen on, and the upstream
//! it would forward to. The installer and the CLI can print that plan, and a
//! test can check that the address is loopback only.
//!
//! What is missing is written down in `MISSING` so no one reads this module as
//! a finished network layer.

/// The only address the proxy may ever listen on.
pub const LOOPBACK: &str = "127.0.0.1";

/// Default port. High and unlikely to clash with Discord or a local server.
pub const DEFAULT_PORT: u16 = 41230;

/// Things this crate does not do yet. Kept as data, so the CLI can print them.
pub const MISSING: &[&str] = &[
    "a listening socket",
    "TLS to Discord, and a local certificate the client trusts",
    "Gateway frame decoding and re-encoding (zlib, ETF/JSON)",
    "reading settings.json to build the rule list at run time",
    "in-process Phoenix hooks for themes and menus",
];

/// How far one step has got.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StepState {
    /// Built and tested in this crate.
    Ready,
    /// Described only. No code yet.
    Planned,
}

/// One step of the plan.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Step {
    pub order: u8,
    pub title: String,
    pub detail: String,
    pub state: StepState,
}

/// Where the proxy listens and where it sends traffic.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Listen {
    pub host: String,
    pub port: u16,
}

impl Listen {
    pub fn address(&self) -> String {
        format!("{}:{}", self.host, self.port)
    }
}

/// The whole plan.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProxyPlan {
    pub listen: Listen,
    /// The real Discord hosts the proxy would forward to.
    pub upstream: Vec<String>,
    pub steps: Vec<Step>,
    pub missing: Vec<String>,
}

/// Build the plan. This is pure: same output every call.
pub fn plan() -> ProxyPlan {
    ProxyPlan {
        listen: Listen { host: LOOPBACK.to_string(), port: DEFAULT_PORT },
        upstream: vec!["discord.com".to_string(), "gateway.discord.gg".to_string()],
        steps: vec![
            step(
                1,
                "Read the rules",
                "Load settings.json, keep the rules that are on, and hold them in memory.",
                StepState::Ready,
            ),
            step(
                2,
                "Listen on loopback",
                "Open one socket on 127.0.0.1 only. Refuse every other interface.",
                StepState::Planned,
            ),
            step(
                3,
                "Forward with TLS",
                "Accept the local connection, open an upstream TLS connection, and copy bytes both ways.",
                StepState::Planned,
            ),
            step(
                4,
                "Rewrite JSON bodies",
                "Parse REST bodies and Gateway frames, run the rules from rules.rs, and send the result on.",
                StepState::Planned,
            ),
            step(
                5,
                "Leave what cannot be read alone",
                "A payload that does not parse goes through unchanged, so a rule can never break the client.",
                StepState::Planned,
            ),
        ],
        missing: MISSING.iter().map(|item| item.to_string()).collect(),
    }
}

fn step(order: u8, title: &str, detail: &str, state: StepState) -> Step {
    Step {
        order,
        title: title.to_string(),
        detail: detail.to_string(),
        state,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_plan_listens_on_loopback_only() {
        let plan = plan();
        assert_eq!(plan.listen.host, LOOPBACK);
        assert!(plan.listen.address().starts_with("127.0.0.1:"));
        assert!(!plan.listen.host.contains("0.0.0.0"));
    }

    #[test]
    fn only_the_rule_step_is_ready() {
        let plan = plan();
        let ready: Vec<&str> = plan
            .steps
            .iter()
            .filter(|step| step.state == StepState::Ready)
            .map(|step| step.title.as_str())
            .collect();
        assert_eq!(ready, vec!["Read the rules"]);
        assert!(!plan.missing.is_empty());
    }
}
