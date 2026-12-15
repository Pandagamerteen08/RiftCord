//! Rules for Phoenix mode.
//!
//! A rule filters or rewrites one Discord payload: a REST response or a Gateway
//! event. The functions here are pure. They read a `Json` value and give back a
//! new one, so they can be tested without Discord, a socket or a token.
//!
//! This is the part of Phoenix mode that works today. The proxy that would feed
//! these rules does not exist yet; see `proxy.rs`.

use riftcord_core::json::Json;

/// What a rule does to a payload.
#[derive(Debug, Clone, PartialEq)]
pub enum RuleKind {
    /// Remove this key from every object in the payload, at any depth.
    ///
    /// Example: drop `premium_tier` so the client never sees it.
    RemoveKey { key: String },

    /// Replace the value of this key in every object where it appears.
    ///
    /// Example: set `premium_type` to `0`, or a boolean field to `false`.
    SetValue { key: String, value: Json },

    /// Drop every item of every array whose `field` equals `value`.
    ///
    /// Example: drop a channel from a guild's channel list, or an activity the
    /// user asked to hide.
    DropItem { field: String, value: Json },
}

/// One named rule, with the on/off switch the settings file holds.
#[derive(Debug, Clone, PartialEq)]
pub struct Rule {
    /// Stable name, used as the key in `settings.json`.
    pub name: String,
    pub kind: RuleKind,
    pub enabled: bool,
}

impl Rule {
    pub fn new(name: &str, kind: RuleKind, enabled: bool) -> Rule {
        Rule { name: name.to_string(), kind, enabled }
    }
}

/// Apply every enabled rule to a payload, in order.
///
/// A disabled rule is skipped. The input is not changed.
pub fn apply(rules: &[Rule], payload: &Json) -> Json {
    let mut out = payload.clone();
    for rule in rules.iter().filter(|rule| rule.enabled) {
        out = apply_one(&rule.kind, &out);
    }
    out
}

/// The names of the rules that would run, for a log line.
pub fn enabled_names(rules: &[Rule]) -> Vec<&str> {
    rules
        .iter()
        .filter(|rule| rule.enabled)
        .map(|rule| rule.name.as_str())
        .collect()
}

fn apply_one(kind: &RuleKind, value: &Json) -> Json {
    match (kind, value) {
        (RuleKind::RemoveKey { key }, Json::Object(entries)) => {
            let kept = entries
                .iter()
                .filter(|(name, _)| name != key)
                .map(|(name, child)| (name.clone(), apply_one(kind, child)))
                .collect();
            Json::Object(kept)
        }

        (RuleKind::SetValue { key, value: new }, Json::Object(entries)) => {
            let changed = entries
                .iter()
                .map(|(name, child)| {
                    if name == key {
                        (name.clone(), new.clone())
                    } else {
                        (name.clone(), apply_one(kind, child))
                    }
                })
                .collect();
            Json::Object(changed)
        }

        (RuleKind::DropItem { field, value: unwanted }, Json::Array(items)) => {
            let kept = items
                .iter()
                .filter(|item| !is_match(item, field, unwanted))
                .map(|item| apply_one(kind, item))
                .collect();
            Json::Array(kept)
        }

        (_, Json::Object(entries)) => Json::Object(
            entries
                .iter()
                .map(|(name, child)| (name.clone(), apply_one(kind, child)))
                .collect(),
        ),

        (_, Json::Array(items)) => {
            Json::Array(items.iter().map(|item| apply_one(kind, item)).collect())
        }

        _ => value.clone(),
    }
}

fn is_match(item: &Json, field: &str, unwanted: &Json) -> bool {
    item.get(field) == Some(unwanted)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn removes_a_key_at_any_depth() {
        let payload = Json::parse(
            r#"{"id":"1","premium_tier":2,"channel":{"id":"2","premium_tier":1,"name":"general"}}"#,
        )
        .unwrap();

        let rules = vec![Rule::new(
            "noPremiumTier",
            RuleKind::RemoveKey { key: "premium_tier".into() },
            true,
        )];
        let out = apply(&rules, &payload);

        assert_eq!(out.get("premium_tier"), None);
        let channel = out.get("channel").unwrap();
        assert_eq!(channel.get("premium_tier"), None);
        assert_eq!(channel.get("name").unwrap().as_str(), Some("general"));
    }

    #[test]
    fn replaces_a_value_and_keeps_the_rest() {
        let payload = Json::parse(r#"{"premium_type":2,"mfa_enabled":true}"#).unwrap();
        let rules = vec![Rule::new(
            "plainAccount",
            RuleKind::SetValue { key: "premium_type".into(), value: Json::Number(0.0) },
            true,
        )];
        let out = apply(&rules, &payload);

        assert_eq!(out.get("premium_type"), Some(&Json::Number(0.0)));
        assert_eq!(out.get("mfa_enabled").unwrap().as_bool(), Some(true));
    }

    #[test]
    fn drops_matching_items_from_every_array() {
        let payload = Json::parse(
            r#"{"channels":[{"id":"1","type":4},{"id":"2","type":0}],"other":[{"id":"3","type":4}]}"#,
        )
        .unwrap();

        let rules = vec![Rule::new(
            "dropCategories",
            RuleKind::DropItem { field: "type".into(), value: Json::Number(4.0) },
            true,
        )];
        let out = apply(&rules, &payload);

        let channels = out.get("channels").unwrap().as_array().unwrap();
        assert_eq!(channels.len(), 1);
        assert_eq!(channels[0].get("id").unwrap().as_str(), Some("2"));
        assert_eq!(out.get("other").unwrap().as_array().unwrap().len(), 0);
    }

    #[test]
    fn a_disabled_rule_changes_nothing() {
        let payload = Json::parse(r#"{"premium_tier":2}"#).unwrap();
        let rules = vec![Rule::new(
            "noPremiumTier",
            RuleKind::RemoveKey { key: "premium_tier".into() },
            false,
        )];
        let out = apply(&rules, &payload);

        assert_eq!(out, payload);
        assert!(enabled_names(&rules).is_empty());
    }
}
