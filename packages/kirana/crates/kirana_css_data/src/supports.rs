//! The features of a `@supports` condition, for the name a misspelt one was meant to be.
//!
//! A supports feature is a declaration, `(display: grid)`, or one of the functions the grammar
//! names. A declaration is judged by the property data and grammar the style keys use; the functions
//! are written here from CSS Conditional Rules 4
//! (https://www.w3.org/TR/css-conditional-4/#typedef-supports-selector-fn) and 5
//! (https://drafts.csswg.org/css-conditional-5/#typedef-supports-font-tech-fn), since `mdn-data`
//! names `selector()` only.
//!
//! As with media features ([`crate::media`]), a name is reported only when one known is an edit or
//! two away: the browser reads an unknown feature as false, so the condition never holds, but a name
//! newer than the data must still build without a word.

use crate::media::FeatureMiss;

/// Every function a supports condition takes in a feature's place.
const FUNCTIONS: &[&str] = &["at-rule", "font-format", "font-tech", "selector"];

/// The property, or the keyword of its value, a declaration of a supports condition was most likely
/// meant to hold, when the browser would not know it as written: `(dispaly: grid)` for `display`,
/// `(display: gird)` for `grid`. A property the data does not know is compared with every property it
/// does ([`kirana_shared::nearest`], as a style key's name is); a known property's value goes through
/// [`crate::grammar::near_miss`], the rule a style's value follows. A custom or vendor-prefixed
/// property (`--x`, `-webkit-touch-callout`) is never judged.
pub fn misspelt_declaration(property: &str, value: &str) -> Option<FeatureMiss> {
    let property = property.trim().to_ascii_lowercase();
    if property.starts_with('-') {
        return None;
    }
    if !crate::is_known_property(&property) {
        let meant = kirana_shared::nearest(&property, crate::properties().iter().copied())?;
        return Some(FeatureMiss::Property { written: property, meant });
    }
    let miss = crate::grammar::near_miss(&property, value.trim())?;
    Some(FeatureMiss::Value { feature: property, written: miss.written, meant: miss.keyword })
}

/// The function a function of a supports condition was most likely meant to be, when the grammar
/// does not name it as written: `selctor` for `selector`. Its arguments are not looked at.
pub fn misspelt_function(name: &str) -> Option<FeatureMiss> {
    let name = name.to_ascii_lowercase();
    if FUNCTIONS.contains(&name.as_str()) {
        return None;
    }
    let meant = kirana_shared::nearest(&name, FUNCTIONS.iter().copied())?;
    Some(FeatureMiss::Function { written: name, meant })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_a_misspelt_property_or_keyword() {
        assert_eq!(
            misspelt_declaration(" Dispaly ", "grid"),
            Some(FeatureMiss::Property { written: "dispaly".to_owned(), meant: "display" })
        );
        assert_eq!(
            misspelt_declaration("backdrop-filtre", "blur(1px)"),
            Some(FeatureMiss::Property { written: "backdrop-filtre".to_owned(), meant: "backdrop-filter" })
        );
        assert_eq!(
            misspelt_declaration("display", " gird "),
            Some(FeatureMiss::Value { feature: "display".to_owned(), written: "gird".to_owned(), meant: "grid" })
        );
        // A known word the grammar rejects, near one it takes, can never hold either.
        assert_eq!(
            misspelt_declaration("display", "tables"),
            Some(FeatureMiss::Value { feature: "display".to_owned(), written: "tables".to_owned(), meant: "table" })
        );
    }

    #[test]
    fn leaves_what_it_cannot_judge() {
        for (property, value) in [
            // Known properties and values, in any case.
            ("display", "grid"),
            ("Display", "Grid"),
            ("height", "100dvh"),
            ("backdrop-filter", "blur(1px)"),
            ("animation-timeline", "scroll()"),
            ("color", "color-mix(in lab, red, red)"),
            // Custom and vendor-prefixed properties.
            ("--accent", "gird"),
            ("-webkit-touch-callout", "none"),
            ("-webkit-dispaly", "grid"),
            // A property nothing is near, which may be newer than the data.
            ("brand-new-property", "auto"),
            // A value with a substitution, an unknown function or a name of the author's own.
            ("display", "var(--gird)"),
            ("width", "brand-new(1px)"),
            ("animation-name", "gird"),
        ] {
            assert_eq!(misspelt_declaration(property, value), None, "{property}: {value}");
        }
    }

    #[test]
    fn names_a_misspelt_function() {
        assert_eq!(
            misspelt_function("selctor"),
            Some(FeatureMiss::Function { written: "selctor".to_owned(), meant: "selector" })
        );
        assert_eq!(
            misspelt_function("Font-Tec"),
            Some(FeatureMiss::Function { written: "font-tec".to_owned(), meant: "font-tech" })
        );
        for name in
            ["selector", "SELECTOR", "font-format", "font-tech", "at-rule", "not", "and", "or", "env", "brand-new"]
        {
            assert_eq!(misspelt_function(name), None, "{name}");
        }
    }
}
