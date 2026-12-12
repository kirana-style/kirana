//! Media and container features, for the name a misspelt one was meant to be.
//!
//! `mdn-data` lists no media features (its `@media` entry has no descriptors), and the CSS parser
//! the engine uses keeps its list private, so the table is written here from the specifications:
//! Media Queries 4 (https://www.w3.org/TR/mediaqueries-4/#mq-features), Media Queries 5
//! (https://drafts.csswg.org/mediaqueries-5/#mq-features), the Device Posture API
//! (https://www.w3.org/TR/device-posture/#the-device-posture-media-feature), the Web Application
//! Manifest's display modes (https://www.w3.org/TR/appmanifest/#display-modes) and, for container
//! queries, CSS Conditional Rules 5 (https://drafts.csswg.org/css-conditional-5/#container-features).
//!
//! The table only ever stops a warning: a feature it lacks is reported only when it is an edit or
//! two from one it has, and a value only when the feature's values are a fixed list here.

use std::sync::OnceLock;

/// What a feature takes.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Takes {
    /// A number, length, ratio or resolution, compared in a range: `min-` and `max-` prefix it.
    Range,
    /// One keyword of a fixed list.
    Keyword(&'static [&'static str]),
    /// A value the table does not judge (`grid: 0`).
    Open,
}

const NONE_HOVER: &[&str] = &["none", "hover"];
const POINTERS: &[&str] = &["none", "coarse", "fine"];
const REDUCE: &[&str] = &["no-preference", "reduce"];
const GAMUTS: &[&str] = &["srgb", "p3", "rec2020"];
const RANGES: &[&str] = &["standard", "high"];
const ORIENTATIONS: &[&str] = &["portrait", "landscape"];

/// Every media feature, unprefixed.
const MEDIA: &[(&str, Takes)] = &[
    ("any-hover", Takes::Keyword(NONE_HOVER)),
    ("any-pointer", Takes::Keyword(POINTERS)),
    ("aspect-ratio", Takes::Range),
    ("color", Takes::Range),
    ("color-gamut", Takes::Keyword(GAMUTS)),
    ("color-index", Takes::Range),
    ("device-aspect-ratio", Takes::Range),
    ("device-height", Takes::Range),
    ("device-posture", Takes::Keyword(&["continuous", "folded"])),
    ("device-width", Takes::Range),
    (
        "display-mode",
        Takes::Keyword(&[
            "browser",
            "borderless",
            "fullscreen",
            "minimal-ui",
            "picture-in-picture",
            "standalone",
            "tabbed",
            "window-controls-overlay",
        ]),
    ),
    ("dynamic-range", Takes::Keyword(RANGES)),
    ("environment-blending", Takes::Keyword(&["opaque", "additive", "subtractive"])),
    ("forced-colors", Takes::Keyword(&["none", "active"])),
    ("grid", Takes::Open),
    ("height", Takes::Range),
    ("horizontal-viewport-segments", Takes::Range),
    ("hover", Takes::Keyword(NONE_HOVER)),
    ("inverted-colors", Takes::Keyword(&["none", "inverted"])),
    ("monochrome", Takes::Range),
    ("nav-controls", Takes::Keyword(&["none", "back"])),
    ("orientation", Takes::Keyword(ORIENTATIONS)),
    ("overflow-block", Takes::Keyword(&["none", "scroll", "paged"])),
    ("overflow-inline", Takes::Keyword(&["none", "scroll"])),
    ("pointer", Takes::Keyword(POINTERS)),
    ("prefers-color-scheme", Takes::Keyword(&["light", "dark"])),
    ("prefers-contrast", Takes::Keyword(&["no-preference", "less", "more", "custom"])),
    ("prefers-reduced-data", Takes::Keyword(REDUCE)),
    ("prefers-reduced-motion", Takes::Keyword(REDUCE)),
    ("prefers-reduced-transparency", Takes::Keyword(REDUCE)),
    ("resolution", Takes::Range),
    ("scan", Takes::Keyword(&["interlace", "progressive"])),
    ("scripting", Takes::Keyword(&["none", "initial-only", "enabled"])),
    ("update", Takes::Keyword(&["none", "slow", "fast"])),
    ("vertical-viewport-segments", Takes::Range),
    ("video-color-gamut", Takes::Keyword(GAMUTS)),
    ("video-dynamic-range", Takes::Keyword(RANGES)),
    ("width", Takes::Range),
];

/// Every size feature a container query takes. `style()`, `scroll-state()` and other functions are
/// not features, and are never looked at.
const CONTAINER: &[(&str, Takes)] = &[
    ("aspect-ratio", Takes::Range),
    ("block-size", Takes::Range),
    ("height", Takes::Range),
    ("inline-size", Takes::Range),
    ("orientation", Takes::Keyword(ORIENTATIONS)),
    ("width", Takes::Range),
];

/// A feature of a media or container query, or of a `@supports` condition ([`crate::supports`]), the
/// browser does not know, or a keyword its feature does not take, and what it was most likely meant
/// to be. The browser reads an unknown feature as false, so the query never matches.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum FeatureMiss {
    /// A media or container feature's name: `widht` for `width`.
    Name { written: String, meant: &'static str },
    /// A keyword of a media or container feature whose values are a fixed list (`hovr` for `hover` in
    /// `(hover: hovr)`), or of a property in a `@supports` declaration (`gird` for `grid` in
    /// `(display: gird)`), which is the `feature` then.
    Value { feature: String, written: String, meant: &'static str },
    /// The property of a `@supports` declaration: `dispaly` for `display`.
    Property { written: String, meant: &'static str },
    /// A function of a `@supports` condition: `selctor` for `selector`.
    Function { written: String, meant: &'static str },
}

/// Every name a query of the kind takes: each feature, and a range feature with `min-` and `max-`.
fn names(container: bool) -> &'static [String] {
    fn spelled(table: &[(&str, Takes)]) -> Vec<String> {
        table
            .iter()
            .flat_map(|(name, takes)| {
                let prefixed = (*takes == Takes::Range).then(|| [format!("min-{name}"), format!("max-{name}")]);
                std::iter::once((*name).to_owned()).chain(prefixed.into_iter().flatten())
            })
            .collect()
    }
    static MEDIA_NAMES: OnceLock<Vec<String>> = OnceLock::new();
    static CONTAINER_NAMES: OnceLock<Vec<String>> = OnceLock::new();
    if container {
        CONTAINER_NAMES.get_or_init(|| spelled(CONTAINER))
    } else {
        MEDIA_NAMES.get_or_init(|| spelled(MEDIA))
    }
}

/// The feature `name` (and its `value`, when written as `name: value`) was most likely meant to be,
/// when the browser would not know it as written; `None` whenever it would, or when nothing it has
/// is near. A vendor-prefixed or custom name (`-webkit-min-device-pixel-ratio`, `--narrow`) is never
/// judged, nor is a value that is not one word.
pub fn misspelt_feature(name: &str, value: Option<&str>, container: bool) -> Option<FeatureMiss> {
    let name = name.trim().to_ascii_lowercase();
    if name.starts_with('-') {
        return None;
    }
    let known = names(container);
    if !known.contains(&name) {
        let meant = kirana_shared::nearest(&name, known.iter().map(String::as_str))?;
        return Some(FeatureMiss::Name { written: name, meant });
    }
    let table = if container { CONTAINER } else { MEDIA };
    let Some((_, Takes::Keyword(keywords))) = table.iter().find(|(feature, _)| *feature == name) else {
        return None;
    };
    let written = value?.trim();
    let word = written.starts_with(|c: char| c.is_ascii_alphabetic())
        && written.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
    let lower = written.to_ascii_lowercase();
    if !word || keywords.contains(&lower.as_str()) {
        return None;
    }
    let meant = kirana_shared::nearest(&lower, keywords.iter().copied())?;
    Some(FeatureMiss::Value { feature: name, written: written.to_owned(), meant })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn name(written: &str, meant: &'static str) -> Option<FeatureMiss> {
        Some(FeatureMiss::Name { written: written.to_owned(), meant })
    }

    fn value(feature: &str, written: &str, meant: &'static str) -> Option<FeatureMiss> {
        Some(FeatureMiss::Value { feature: feature.to_owned(), written: written.to_owned(), meant })
    }

    #[test]
    fn names_a_misspelt_feature() {
        assert_eq!(misspelt_feature("widht", None, false), name("widht", "width"));
        assert_eq!(
            misspelt_feature("Prefers-Color-Schem", Some("dark"), false),
            name("prefers-color-schem", "prefers-color-scheme")
        );
        assert_eq!(misspelt_feature("min-widht", Some("30rem"), true), name("min-widht", "min-width"));
        assert_eq!(misspelt_feature("max-heigth", Some("1px"), false), name("max-heigth", "max-height"));
        assert_eq!(misspelt_feature("inline-sise", None, true), name("inline-sise", "inline-size"));
        // A media feature is no container feature.
        assert_eq!(misspelt_feature("hovr", None, true), None);
        assert_eq!(misspelt_feature("hovr", None, false), name("hovr", "hover"));
    }

    #[test]
    fn names_a_misspelt_keyword_of_a_feature() {
        assert_eq!(misspelt_feature("hover", Some("hovr"), false), value("hover", "hovr", "hover"));
        assert_eq!(
            misspelt_feature("prefers-color-scheme", Some(" Drak "), false),
            value("prefers-color-scheme", "Drak", "dark")
        );
        assert_eq!(misspelt_feature("orientation", Some("portrat"), true), value("orientation", "portrat", "portrait"));
    }

    #[test]
    fn leaves_what_it_cannot_judge() {
        for (feature, written, container) in [
            // Known features and values, in any case.
            ("width", Some("40rem"), false),
            ("min-width", Some("40rem"), false),
            ("Hover", Some("Hover"), false),
            ("prefers-reduced-motion", Some("no-preference"), false),
            ("hover", None, false),
            ("inline-size", Some("30rem"), true),
            // Prefixed and custom names.
            ("-webkit-min-device-pixel-ratio", Some("2"), false),
            ("--narrow", None, false),
            // A name nothing is near, which may be newer than the table.
            ("device-pixel-ratio", Some("2"), false),
            ("brand-new-feature", None, false),
            // A value the feature does not list as keywords, or that is not one word.
            ("grid", Some("1"), false),
            ("width", Some("wide"), false),
            ("hover", Some("1"), false),
            ("hover", Some("calc(1)"), false),
            // A word too short, or too far from every keyword.
            ("color-gamut", Some("p4"), false),
            ("hover", Some("pointer"), false),
        ] {
            assert_eq!(misspelt_feature(feature, written, container), None, "{feature}: {written:?}");
        }
    }

    #[test]
    fn range_features_take_min_and_max() {
        let media = names(false);
        assert!(
            media.iter().any(|name| name == "min-resolution") && media.iter().any(|name| name == "max-aspect-ratio")
        );
        assert!(!media.iter().any(|name| name == "min-hover"));
        assert!(names(true).iter().any(|name| name == "max-block-size"));
    }
}
