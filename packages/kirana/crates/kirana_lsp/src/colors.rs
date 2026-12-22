//! Colour decorators (KRN-DX-003): swatches beside colour literals and colour tokens inside style
//! sites. A token's swatch shows its light value (hover shows both); the picker edits literals
//! only, never a token reference.

use std::collections::BTreeSet;
use std::path::Path;

use lightningcss::traits::Parse;
use lightningcss::values::color::{CssColor, OKLCH, SRGB};
use serde_json::{Value, json};

use crate::hover::tokens_for;
use crate::text::{LineIndex, chain_from, is_word};
use crate::{Server, document};

pub(crate) fn document_colors(server: &Server, params: &Value) -> Result<Value, String> {
    let (path, text) = document(server, params)?;
    if let Some(colours) = server.cached(&path, |answers| answers.colours.clone()) {
        return Ok(colours);
    }
    let index = LineIndex::new(&text);
    let spans: BTreeSet<(usize, usize)> =
        server.sites(&path).iter().map(|site| (site.span.start as usize, site.span.end as usize)).collect();
    let mut out = Vec::new();
    for (start, end) in spans {
        // A file changed on disk since it was compiled has spans its text no longer has.
        let Some(site) = text.get(start..end) else { continue };
        for (offset, length, colour) in literals(site).into_iter().chain(token_colours(server, &path, site, &text)) {
            out.push(json!({ "range": index.range(start + offset, start + offset + length), "color": colour }));
        }
    }
    let colours = Value::Array(out);
    server.keep(&path, |answers| answers.colours = Some(colours.clone()));
    Ok(colours)
}

/// Colour string literals in a site, and template literals with no interpolation: `(offset of the
/// content, length, colour)`.
fn literals(site: &str) -> Vec<(usize, usize, Value)> {
    let bytes = site.as_bytes();
    let mut out = Vec::new();
    let mut index = 0;
    while index < bytes.len() {
        let quote = bytes[index];
        if matches!(quote, b'"' | b'\'' | b'`')
            && let Some(length) = site[index + 1..].find(quote as char)
        {
            let content = &site[index + 1..index + 1 + length];
            if quote == b'`' && content.contains("${") {
                // Its text is no single colour; the strings inside its interpolations still are.
                let inner = literals(content).into_iter();
                out.extend(inner.map(|(offset, length, colour)| (index + 1 + offset, length, colour)));
                index += length + 2;
                continue;
            }
            match kirana_project::split_light_dark(content) {
                // A pair is two colours: each half gets its own swatch, and the picker edits that
                // half alone, never collapsing the pair into one colour.
                Some((light, dark)) => {
                    let mut from = content.find('(').map_or(0, |open| open + 1);
                    for half in [light, dark] {
                        if let Some(at) = content[from..].find(half.as_str()).map(|at| from + at)
                            && let Some(colour) = parse(&half)
                        {
                            out.push((index + 1 + at, half.len(), colour));
                            from = at + half.len();
                        }
                    }
                }
                None => {
                    if let Some(colour) = parse(content) {
                        out.push((index + 1, length, colour));
                    }
                }
            }
            index += length + 2;
            continue;
        }
        index += 1;
    }
    out
}

/// Member chains in a site that name colour tokens, each over the chain as written.
fn token_colours(server: &Server, path: &Path, site: &str, text: &str) -> Vec<(usize, usize, Value)> {
    let bytes = site.as_bytes();
    let mut out = Vec::new();
    let mut index = 0;
    while index < site.len() {
        // A chain starts where a name does, never inside one (`color` in `xcolor`).
        if (index == 0 || !is_word(bytes[index - 1]))
            && let Some((chain, end)) = chain_from(site, index)
        {
            if let Some(token) = tokens_for(server, path, &chain, text).into_iter().next() {
                let shown = token.light.as_deref().unwrap_or(&token.value);
                if let Some(colour) = parse(shown) {
                    out.push((index, end - index, colour));
                }
            }
            index = end;
            continue;
        }
        index += 1;
    }
    out
}

/// A CSS colour as LSP's sRGB components, `None` for anything that is not a colour (`currentcolor`,
/// system colours); a `light-dark()` pair gives its light side.
pub(crate) fn parse(text: &str) -> Option<Value> {
    let colour = CssColor::parse_string(text.trim()).ok()?;
    let colour = match colour {
        CssColor::LightDark(light, _) => *light,
        other => other,
    };
    let srgb = SRGB::try_from(&colour).ok()?;
    // Not `clamp`: `max` returns the other operand for NaN, which a `none` component produces.
    #[allow(clippy::manual_clamp)]
    let clamp = |value: f32| value.max(0.0).min(1.0);
    Some(json!({ "red": clamp(srgb.r), "green": clamp(srgb.g), "blue": clamp(srgb.b), "alpha": clamp(srgb.alpha) }))
}

/// The ways to write a picked colour: hex, `rgb()` and `oklch()`. Only for a literal; a range that
/// holds a token reference gets none, so the picker cannot overwrite a token.
pub(crate) fn presentations(server: &Server, params: &Value) -> Result<Value, String> {
    let (_, text) = document(server, params)?;
    let range: lsp_types::Range =
        serde_json::from_value(params.get("range").cloned().unwrap_or_default()).map_err(|error| error.to_string())?;
    let index = LineIndex::new(&text);
    let written = &text[index.offset(range.start)..index.offset(range.end)];
    if parse(written).is_none() {
        return Ok(json!([]));
    }
    let colour: lsp_types::Color =
        serde_json::from_value(params.get("color").cloned().unwrap_or_default()).map_err(|error| error.to_string())?;
    let byte = |value: f32| (value.clamp(0.0, 1.0) * 255.0).round() as u8;
    let (r, g, b, a) = (byte(colour.red), byte(colour.green), byte(colour.blue), byte(colour.alpha));
    let hex = if a == 255 { format!("#{r:02x}{g:02x}{b:02x}") } else { format!("#{r:02x}{g:02x}{b:02x}{a:02x}") };
    let alpha = if a == 255 { String::new() } else { format!(" / {}", round(colour.alpha, 3)) };
    let srgb = SRGB { r: colour.red, g: colour.green, b: colour.blue, alpha: colour.alpha };
    let oklch = OKLCH::from(srgb);
    let oklch = format!("oklch({} {} {}{alpha})", round(oklch.l, 3), round(oklch.c, 3), round(oklch.h, 1));
    let rgb = format!("rgb({r} {g} {b}{alpha})");
    // The format the colour is written in comes first: the picker shows and writes it, and its
    // header cycles through the others.
    let written = written.trim_start();
    let mut labels = if written.starts_with("oklch") {
        vec![oklch, hex, rgb]
    } else if written.starts_with("rgb") {
        vec![rgb, hex, oklch]
    } else {
        vec![hex, rgb, oklch]
    };
    labels.dedup();
    Ok(Value::Array(
        labels
            .into_iter()
            .map(|label| json!({ "label": label, "textEdit": { "range": range, "newText": label } }))
            .collect(),
    ))
}

fn round(value: f32, places: i32) -> String {
    let factor = 10f32.powi(places);
    // Every component written here is non-negative; an achromatic hue is NaN, written as 0.
    let rounded = (value.max(0.0) * factor).round() / factor;
    let text = format!("{rounded}");
    text.strip_suffix(".0").map(str::to_owned).unwrap_or(text)
}
