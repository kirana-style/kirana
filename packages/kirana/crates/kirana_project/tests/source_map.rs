//! The stylesheet's source map (KRN-OUT-012): each atom's rule maps to the site that produced it,
//! whichever module compiled first, however the stylesheet is written.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use kirana_emit::source_map::{Lines, Original, PlaceKind, decode, places};
use kirana_project::{MapOptions, Project};
use kirana_shared::OsFs;

fn temp_project(files: &[(&str, &str)], config: &str) -> (PathBuf, Project) {
    let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
    let root = std::env::temp_dir().join(format!("kirana-map-{}-{nanos}", std::process::id()));
    fs::create_dir_all(&root).unwrap();
    for (name, contents) in files {
        let path = root.join(name);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, contents).unwrap();
    }
    let root = kirana_project::absolute(&root);
    let config = format!(r#"{{"root":{:?}{config}}}"#, root.to_string_lossy());
    (root.clone(), Project::new(&config, Arc::new(OsFs)).unwrap())
}

const A: &str = "import { css } from \"@kirana-style/core\"\n\nexport const a = css({\n  color: \"red\",\n  padding: \"4px\",\n})\n";
const B: &str = "import { css } from \"@kirana-style/core\"\nexport const b = css({ color: \"red\", margin: { base: \"0\", \":hover\": \"8px\" } })\n";

/// The map as JSON, its sources and its decoded mappings.
struct Map {
    json: serde_json::Value,
    lines: Vec<Vec<kirana_emit::source_map::Segment>>,
}

impl Map {
    fn of(project: &Project, css: &str, from: &Path) -> (String, Map) {
        let text = project
            .source_map(css, &MapOptions { file: Some("kirana.css".to_owned()), sources_from: from.to_path_buf() });
        let json: serde_json::Value = serde_json::from_str(&text).unwrap();
        let lines = decode(json["mappings"].as_str().unwrap()).unwrap();
        (text, Map { json, lines })
    }

    fn sources(&self) -> Vec<&str> {
        self.json["sources"].as_array().unwrap().iter().map(|source| source.as_str().unwrap()).collect()
    }

    /// What the segment starting at byte `offset` of `css` points to, as (source, line, column).
    fn at(&self, css: &str, offset: usize) -> Option<(String, u32, u32)> {
        let (line, column) = Lines::new(css).position(css, offset);
        let segment = self.lines[line as usize].iter().find(|segment| segment.column == column)?;
        let Original { source, line, column } = segment.original?;
        Some((self.sources()[source as usize].to_owned(), line, column))
    }
}

/// The offset of each selector place naming `.class`, and of the declaration after it.
fn rule_of(css: &str, class: &str) -> (usize, usize) {
    let found = places(css);
    let at = found
        .iter()
        .position(
            |place| matches!(place.kind, PlaceKind::Selector { text, .. } if text.starts_with(&format!(".{class}"))),
        )
        .unwrap_or_else(|| panic!("{class} in {css}"));
    let declaration = found[at..].iter().find(|place| matches!(place.kind, PlaceKind::Declaration(_))).unwrap();
    (found[at].offset, declaration.offset)
}

fn class_of(project: &Project, file: &Path, property: &str) -> String {
    let sites = project.sites(file);
    sites[0].atoms.iter().find(|atom| atom.property == property).unwrap().class.clone()
}

#[test]
fn each_atom_maps_to_the_call_that_wrote_it() {
    let (root, project) = temp_project(&[("src/a.ts", A), ("src/b.ts", B)], "");
    // b first: the shared atom still maps to a, first in path order.
    for name in ["src/b.ts", "src/a.ts"] {
        let path = root.join(name);
        project.transform(&path, &fs::read_to_string(&path).unwrap());
    }
    let (a, b) = (root.join("src/a.ts"), root.join("src/b.ts"));
    let red = class_of(&project, &a, "color");
    assert_eq!(red, class_of(&project, &b, "color"));
    let padding = class_of(&project, &a, "padding");
    let margin = class_of(&project, &b, "margin");
    for minify in [false, true] {
        let css = project.stylesheet(minify);
        let (_, map) = Map::of(&project, &css, &root.join("dist"));
        assert_eq!(map.sources(), vec!["../src/a.ts", "../src/b.ts"]);
        assert_eq!(map.json["file"], "kirana.css");
        assert_eq!(map.json["sourcesContent"], serde_json::json!([A, B]));
        // `css(` is on line 2 (from 0) of a and line 1 of b, column 17 in both.
        for (class, at) in
            [(&red, ("../src/a.ts", 2, 17)), (&padding, ("../src/a.ts", 2, 17)), (&margin, ("../src/b.ts", 1, 17))]
        {
            let (selector, declaration) = rule_of(&css, class);
            let expected = Some((at.0.to_owned(), at.1, at.2));
            assert_eq!(map.at(&css, selector), expected, "{class} (minify {minify})");
            assert_eq!(map.at(&css, declaration), expected, "{class}'s declaration (minify {minify})");
        }
        // The layer statement before the first rule maps nowhere.
        assert_eq!(map.at(&css, 0), None);
    }
    fs::remove_dir_all(root).unwrap();
}

/// Rules sharing a declaration: each selector maps to its own atom, and the declaration to the first
/// one that has a site. A stylesheet's text that no atom or token wrote (another tool's rules) maps
/// nowhere.
#[test]
fn a_shared_rule_maps_each_selector() {
    let input = "import { css } from \"@kirana-style/core\"\nexport const a = css({ color: \"red\" })\nexport const b = css({ color: { \":focus\": \"red\" } })\n";
    let (root, project) = temp_project(&[("a.ts", input)], "");
    project.transform(&root.join("a.ts"), input);
    let sites = project.sites(&root.join("a.ts"));
    let (plain, focus) = (&sites[0].atoms[0].class, &sites[1].atoms[0].class);
    let css = project.stylesheet(true);
    assert!(css.contains(&format!(".{plain},.{focus}")), "{css}");
    let (_, map) = Map::of(&project, &css, &root);
    let (selector, declaration) = rule_of(&css, plain);
    let (second, _) = rule_of(&css, focus);
    assert_eq!(map.at(&css, selector), Some(("a.ts".to_owned(), 1, 17)));
    assert_eq!(map.at(&css, second), Some(("a.ts".to_owned(), 2, 17)));
    assert_eq!(map.at(&css, declaration), Some(("a.ts".to_owned(), 1, 17)));
    // A list whose first selector is no atom's takes the first that is; a token no module declares,
    // and a class no module writes, map nowhere.
    let other = format!(".other,.{focus}{{color:red}}:root{{--nope:1}}.nope{{color:blue}}");
    let (_, map) = Map::of(&project, &other, &root);
    let (_, declaration) = rule_of(&other, focus);
    assert_eq!(map.at(&other, declaration), Some(("a.ts".to_owned(), 2, 17)));
    assert_eq!(map.at(&other, other.find("--nope").unwrap()), None);
    assert_eq!(map.at(&other, other.find(".nope").unwrap()), None);
    fs::remove_dir_all(root).unwrap();
}

/// The longhands a runtime merge unfolds a shorthand into have rules no site writes: each maps where
/// its shorthand does.
#[test]
fn an_unfolded_longhand_maps_to_its_shorthand() {
    // The shorthand on `::before` is one nothing unfolds: it has no longhand rules.
    let input = "import { css, cx } from \"@kirana-style/core\"\nexport const box = css({ padding: \"1rem\", \"::before\": { padding: \"2px\" } })\nexport const pick = (on: boolean) => cx(box, on && css({ paddingTop: null }))\n";
    let (root, project) = temp_project(&[("a.ts", input)], "");
    project.transform(&root.join("a.ts"), input);
    // Asked before any stylesheet is written, the longhands are found for the map.
    assert!(project.source_map("", &MapOptions::default()).ends_with(r#""mappings":""}"#));
    let css = project.stylesheet(true);
    let (_, map) = Map::of(&project, &css, &root);
    let longhand = places(&css)
        .into_iter()
        .find(|place| matches!(place.kind, PlaceKind::Declaration("padding-right")))
        .unwrap_or_else(|| panic!("{css}"));
    assert_eq!(map.at(&css, longhand.offset), Some(("a.ts".to_owned(), 1, 19)));
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn the_map_is_the_same_whatever_order_modules_compile_in() {
    for keys in [false, true] {
        let maps: Vec<(String, String)> =
            [["src/a.ts", "src/b.ts", "src/c.tsx"], ["src/c.tsx", "src/b.ts", "src/a.ts"]]
                .iter()
                .map(|order| {
                    let (root, project) = temp_project(
                        &[("src/a.ts", A), ("src/b.ts", B), ("src/c.tsx", APPLIES), ("src/styles.ts", STYLES)],
                        "",
                    );
                    if keys {
                        project.record_written();
                    }
                    for name in order {
                        let path = root.join(name);
                        project.transform(&path, &fs::read_to_string(&path).unwrap());
                    }
                    let css = project.stylesheet(true);
                    let (text, _) = Map::of(&project, &css, &root);
                    fs::remove_dir_all(root).unwrap();
                    (css, text)
                })
                .collect();
        assert_eq!(maps[0], maps[1]);
        assert!(maps[0].1.contains(r#""sources":["src/a.ts","src/b.ts","src/c.tsx""#), "{}", maps[0].1);
    }
}

#[test]
fn a_lowered_stylesheet_maps_its_reprinted_rules() {
    let (root, project) = temp_project(&[("a.ts", A)], r#","targets":{"safari":"15"}"#);
    let path = root.join("a.ts");
    project.transform(&path, A);
    let red = class_of(&project, &path, "color");
    let css = project.stylesheet(true);
    let (_, map) = Map::of(&project, &css, &root);
    let (selector, _) = rule_of(&css, &red);
    assert_eq!(map.at(&css, selector), Some(("a.ts".to_owned(), 2, 17)));
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn tokens_map_to_their_entries_and_other_definitions_to_nothing() {
    let tokens = "import { defineTokens, keyframes } from \"@kirana-style/core\"\nexport const color = defineTokens(\"color\", {\n  ink: \"black\",\n  paper: { light: \"white\", dark: \"black\" },\n}, { variable: true })\nexport const size = defineTokens(\"size\", { gap: { value: \"4px\", syntax: \"<length>\" } }, { variable: true })\nexport const spin = keyframes({ to: { rotate: \"1turn\" } })\n";
    let input = "import { css } from \"@kirana-style/core\"\nimport { color, size, spin } from \"./tokens\"\nexport const box = css({ color: color.ink, background: color.paper, gap: size.gap, animationName: spin })\n";
    let (root, project) = temp_project(&[("tokens.ts", tokens), ("input.ts", input)], "");
    project.transform(&root.join("input.ts"), input);
    let css = project.stylesheet(false);
    let (_, map) = Map::of(&project, &css, &root);
    let found = places(&css);
    let mut tokens_seen = 0;
    for place in &found {
        let at = map.at(&css, place.offset);
        match place.kind {
            PlaceKind::Declaration(name) if name.starts_with("--") => {
                tokens_seen += 1;
                assert_eq!(at.map(|(file, ..)| file), Some("tokens.ts".to_owned()), "{name}");
            }
            // `gap: {…}` is on line 5, its key at column 43: the rule and its descriptors.
            PlaceKind::AtRule(text) if text.starts_with("@property") => {
                assert_eq!(at, Some(("tokens.ts".to_owned(), 5, 43)), "{text}");
            }
            PlaceKind::Declaration("syntax") => assert_eq!(at, Some(("tokens.ts".to_owned(), 5, 43))),
            PlaceKind::AtRule(text) if text.starts_with("@keyframes") => assert_eq!(at, None, "{text}"),
            _ => {}
        }
    }
    // `ink` and `paper` on `:root`.
    assert_eq!(tokens_seen, 2, "{css}");
    // The `ink` entry: line 2, column 2.
    let ink = found.iter().find(|place| matches!(place.kind, PlaceKind::Declaration(name) if name.starts_with("--") && css[place.offset..].contains("black"))).unwrap();
    assert_eq!(map.at(&css, ink.offset), Some(("tokens.ts".to_owned(), 2, 2)));
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn a_component_s_block_maps_into_the_component() {
    let card = "<script>\nimport { css } from \"@kirana-style/core\"\nconst tone = css({ color: \"teal\" })\n</script>\n<div sx={[tone, css({ color: \"plum\" }), css({ color: \"olive\" })]}></div>\n";
    let plum = "import { css } from \"@kirana-style/core\"\nexport const plum = css({ color: \"plum\" })\n";
    let (root, project) = temp_project(&[("Card.svelte", card), ("plum.ts", plum)], "");
    project.compile_paths(std::slice::from_ref(&root));
    let css = project.stylesheet(true);
    let (_, map) = Map::of(&project, &css, &root);
    assert_eq!(map.sources(), vec!["Card.svelte", "plum.ts"]);
    let teal = places(&css)
        .into_iter()
        .find(|place| {
            matches!(place.kind, PlaceKind::Declaration("color")) && css[place.offset..].starts_with("color:teal")
        })
        .unwrap();
    assert_eq!(map.at(&css, teal.offset), Some(("Card.svelte".to_owned(), 2, 13)));
    // A style written in the template is compiled after the block, which the file does not hold
    // there: it maps to the next site that a file holds, or nowhere.
    let at =
        |value: &str| places(&css).into_iter().find(|place| css[place.offset..].starts_with(value)).unwrap().offset;
    assert_eq!(map.at(&css, at("color:plum")), Some(("plum.ts".to_owned(), 1, 20)));
    assert_eq!(map.at(&css, at("color:olive")), None);
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn a_module_no_file_holds_maps_nowhere() {
    let (root, project) = temp_project(&[], "");
    project.transform(&root.join("gone.ts"), A);
    project.transform(&root.join("Gone.vue.setup.ts"), B);
    let css = project.stylesheet(true);
    let (text, map) = Map::of(&project, &css, &root);
    assert!(map.sources().is_empty(), "{text}");
    assert!(map.lines.iter().flatten().all(|segment| segment.original.is_none()), "{text}");
    // A component with no block of that name holds none of it.
    fs::write(root.join("Card.vue"), "<script>\nexport const x = 1\n</script>\n").unwrap();
    project.transform(&root.join("Card.vue.setup.ts"), A);
    let css = project.stylesheet(true);
    let (text, map) = Map::of(&project, &css, &root);
    assert!(map.lines.iter().flatten().all(|segment| segment.original.is_none()), "{text}");
    // An empty stylesheet has no mapping at all.
    let (_, empty) = temp_project(&[], "");
    let text = empty.source_map("", &MapOptions::default());
    assert_eq!(text, r#"{"version":3,"sources":[],"sourcesContent":[],"names":[],"mappings":""}"#);
    fs::remove_dir_all(root).unwrap();
}

/// Where `needle` starts in `text`, as a map gives a place: its `nth` occurrence's line and UTF-16
/// column, from 0.
fn place(text: &str, needle: &str, nth: usize) -> (u32, u32) {
    let at = text.match_indices(needle).nth(nth).unwrap_or_else(|| panic!("{needle} in {text}")).0;
    Lines::new(text).position(text, at)
}

/// What the rule holding `declaration` under a selector containing `selector` maps to: its selector's
/// place and its declaration's, which must agree. The declaration as the minified text writes it.
fn mapped(map: &Map, css: &str, selector: &str, declaration: &str) -> Option<(String, u32, u32)> {
    let found = places(css);
    let mut rule = None;
    for place in &found {
        match place.kind {
            PlaceKind::Selector { text, first } if first => rule = text.contains(selector).then_some(place.offset),
            PlaceKind::Declaration(_) if css[place.offset..].starts_with(declaration) => {
                if let Some(rule) = rule {
                    let at = map.at(css, rule);
                    assert_eq!(at, map.at(css, place.offset), "{declaration}: the selector and the declaration");
                    return at;
                }
            }
            _ => {}
        }
    }
    panic!("{selector} {{ {declaration} }} in {css}")
}

const STYLES: &str = "import { css, recipe } from \"@kirana-style/core\"\n\nconst base = { color: \"navy\", margin: \"1px\" }\n\nexport const styles = {\n  root: css({\n    ...base,\n    color: { base: \"teal\", \":hover\": \"olive\" },\n    padding: \"4px\",\n  }),\n}\n\nexport const button = recipe({\n  base: { borderWidth: \"2px\" },\n  variants: { size: { sm: { fontSize: \"11px\" } } },\n})\n";
const APPLIES: &str = "import { css } from \"@kirana-style/core\"\nimport { styles, button } from \"./styles\"\n\nexport const A = () => <div sx={[styles.root, button({ size: \"sm\" })]} />\nexport const B = () => <p sx={css({ zIndex: 7 })} />\n";

/// With entries recording where they were written, each rule maps to the property key that wrote
/// it, in the module that declares the style, though a module that applies it sorts first.
#[test]
fn each_rule_maps_to_the_key_that_wrote_it() {
    let (root, project) = temp_project(&[("src/a.tsx", APPLIES), ("src/styles.ts", STYLES)], "");
    project.record_written();
    project.transform(&root.join("src/a.tsx"), APPLIES);
    let key = |file: &str, text: &str, needle: &str| {
        let (line, column) = place(text, needle, 0);
        Some((file.to_owned(), line, column))
    };
    for minify in [true, false] {
        let css = project.stylesheet(minify);
        let (_, map) = Map::of(&project, &css, &root);
        let at = |selector: &str, declaration: &str| {
            mapped(&map, &css, selector, &if minify { declaration.to_owned() } else { declaration.replace(':', ": ") })
        };
        // The `padding` key of `root`, not `sx={styles.root}` in a.tsx.
        assert_eq!(at("", "padding:4px"), key("src/styles.ts", STYLES, "padding"));
        // Spread from a bound object: its own `margin` key.
        assert_eq!(at("", "margin:1px"), key("src/styles.ts", STYLES, "margin"));
        // A conditional value: the base under `base`, the hover under `":hover"`. `navy`, which
        // `color` replaces, is not written.
        assert_eq!(at("", "color:teal"), key("src/styles.ts", STYLES, "base: \"teal\""));
        assert_eq!(at(":hover", "color:olive"), key("src/styles.ts", STYLES, "\":hover\""));
        assert!(!css.contains("navy"));
        // A style written inline in `sx`: its own key.
        assert_eq!(at("", "z-index:7"), key("src/a.tsx", APPLIES, "zIndex"));
        // A recipe's base and a variant option.
        assert_eq!(at("", "border-width:2px"), key("src/styles.ts", STYLES, "borderWidth"));
        assert_eq!(at("", "font-size:11px"), key("src/styles.ts", STYLES, "fontSize"));
    }
    fs::remove_dir_all(root).unwrap();
}

/// A key in a component's script block maps into the component; a key read through a binding
/// (`[hover]`) or computed as a condition maps to the key above it; an object written in another module and compiled here, whose
/// keys this module did not write, falls back to the site that compiles it.
#[test]
fn keys_through_blocks_bindings_and_other_modules() {
    let card = "<script>\nimport { css } from \"@kirana-style/core\"\nconst hover = \":hover\"\nconst tone = css({ color: { [hover]: \"teal\" } })\n</script>\n<div sx={[tone, css({ color: \"olive\" })]}></div>\n";
    let plain = "export const plain = { color: \"maroon\" }\n";
    let uses = "import { css } from \"@kirana-style/core\"\nimport { plain } from \"./plain\"\nexport const used = css(plain)\n";
    let related = "import { css, relation } from \"@kirana-style/core\"\nconst card = relation(\"card\")\nexport const anchor = card.anchor\nexport const gold = css({ color: { [card.within(\":hover\")]: \"gold\" } })\n";
    let (root, project) =
        temp_project(&[("Card.svelte", card), ("plain.ts", plain), ("uses.ts", uses), ("related.ts", related)], "");
    project.record_written();
    project.compile_paths(std::slice::from_ref(&root));
    let css = project.stylesheet(true);
    let (_, map) = Map::of(&project, &css, &root);
    let at = |file: &str, text: &str, needle: &str| {
        let (line, column) = place(text, needle, 0);
        Some((file.to_owned(), line, column))
    };
    assert_eq!(mapped(&map, &css, ":hover", "color:teal"), at("Card.svelte", card, "color: {"));
    // Written in the template, after the block: in no file, and nothing else writes it.
    assert_eq!(mapped(&map, &css, "", "color:olive"), None);
    assert_eq!(mapped(&map, &css, "", "color:maroon"), at("uses.ts", uses, "css(plain)"));
    // A condition as a computed key is no written key: the `color` key above it is.
    assert_eq!(mapped(&map, &css, "", "color:gold"), at("related.ts", related, "color"));
    fs::remove_dir_all(root).unwrap();
}

/// A dense stylesheet (D-084) maps as the stylesheet it was renamed from: each rule is read where the
/// written text names its atom, and mapped from where the dense text holds it. A text of another
/// shape is read by its own names, which a dense stylesheet's codes are not.
#[test]
fn a_dense_stylesheet_maps_through_the_text_it_was_renamed_from() {
    let (root, project) = temp_project(&[("src/a.ts", A), ("src/b.ts", B)], "");
    project.mark_dense();
    project.record_written();
    for name in ["src/a.ts", "src/b.ts"] {
        let path = root.join(name);
        project.transform(&path, &fs::read_to_string(&path).unwrap());
    }
    let written = project.stylesheet(true);
    let dense = project.dense_stylesheet(&written, &[]);
    assert_ne!(dense, written);
    let options = MapOptions { file: Some("kirana.css".to_owned()), sources_from: root.clone() };
    let json: serde_json::Value = serde_json::from_str(&project.dense_source_map(&dense, &written, &options)).unwrap();
    let map = Map { lines: decode(json["mappings"].as_str().unwrap()).unwrap(), json };
    assert_eq!(map.sources(), vec!["src/a.ts", "src/b.ts"]);
    // Every rule of the written text maps, at the place the dense text holds it, where the written
    // text's map has it.
    let (_, plain) = Map::of(&project, &written, &root);
    let (from, to) = (places(&written), places(&dense));
    assert_eq!(from.len(), to.len());
    let mut mapped = 0;
    for (written_place, dense_place) in from.iter().zip(&to) {
        let expected = plain.at(&written, written_place.offset);
        assert_eq!(map.at(&dense, dense_place.offset), expected);
        mapped += usize::from(expected.is_some());
    }
    // `color`, `padding` and `margin`'s two rules, each a selector and a declaration.
    assert!(mapped >= 8, "{mapped} places mapped");
    // Read by its own names, the dense text maps none of its rules; nor does it through a written
    // text of another shape.
    let unread = project.source_map(&dense, &options);
    let other = project.dense_source_map(&dense, "", &options);
    assert_eq!(other, unread);
    assert!(unread.contains(r#""sources":[]"#), "{unread}");
    fs::remove_dir_all(root).unwrap();
}
