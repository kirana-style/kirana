//! The inspection API the language server and the lint plugin read (KRN-DX-001, KRN-DX-009).

use std::sync::Arc;

use kirana_project::{Project, split_light_dark};
use kirana_shared::OsFs;

const TOKENS: &str = r##"import { defineTokens } from "@kirana-style/core"
export const color = defineTokens("color", {
  brand: "#0af",
  ink: { light: "black", dark: "white" },
  shade: { light: "multiply", dark: "screen" },
  space: { value: "4px", variable: true },
})
"##;

const INPUT: &str = r##"import { css, firstThatWorks, keyframes, relation, select } from "@kirana-style/core"
import { color } from "./tokens"
const card = relation("card")
const peer = relation("peer")
const content = relation("content")
const spin = keyframes({ to: { rotate: "1turn" } })
export const box = css({
  animationName: spin,
  color: { base: color.brand, ":hover": color.ink, "@media (width >= 40rem)": "red" },
  mixBlendMode: color.shade,
  padding: color.space,
  minHeight: firstThatWorks("100dvh", "100vh"),
  opacity: { [card.within(":hover")]: 0.5, [peer.after(":checked")]: 0.7, [peer.before()]: 0.9 },
  zIndex: { [card.parent()]: 2 },
  order: { [card.nearest(":focus")]: 1 },
  flexGrow: { [card.nearest({ outside: peer })]: 1 },
  flexShrink: { [card.nearest(":hover", { outside: [peer, content] })]: 1 },
  "::before": { content: "''" },
  [select.child('[data-slot="icon"]')]: { width: "1rem", "::after": { content: "''" } },
  [select.descendant("svg")]: { height: "1rem" },
})
export function C() {
  return <div sx={card.anchor}><input sx={peer.anchor} /><section sx={content.anchor} /><p sx={box} /></div>
}
"##;

/// A project on disk (the resolver reads the real file system), transformed once.
fn project() -> (std::path::PathBuf, Project) {
    let root = std::env::temp_dir().join(format!(
        "kirana-inspect-{}-{}",
        std::process::id(),
        std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()
    ));
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join("package.json"), r##"{"name":"inspect"}"##).unwrap();
    std::fs::write(root.join("tokens.ts"), TOKENS).unwrap();
    std::fs::write(root.join("input.tsx"), INPUT).unwrap();
    let config = format!(r##"{{"root":{:?}}}"##, root.to_string_lossy());
    let project = Project::new(&config, Arc::new(OsFs)).unwrap();
    project.transform(&root.join("input.tsx"), INPUT);
    (root, project)
}

#[test]
fn sites_describe_every_atom_readably() {
    let (root, project) = project();
    assert!(project.sites(&root.join("missing.tsx")).is_empty());
    let sites = project.sites(&root.join("input.tsx"));
    let atoms: Vec<_> = sites.iter().flat_map(|site| &site.atoms).collect();
    let find = |property: &str, condition: &str| {
        atoms
            .iter()
            .find(|atom| atom.property == property && atom.conditions.join(" & ") == condition)
            .unwrap_or_else(|| panic!("{property} {condition}: {atoms:#?}"))
    };
    let base = find("color", "");
    assert_eq!(base.value, "#0af");
    assert_eq!(base.layer, "kirana.atoms");
    assert!(base.rule.starts_with(&format!(".{} {{ color: #0af }}", base.class)), "{}", base.rule);
    assert_eq!(find("color", ":hover").value, "light-dark(black, white)");
    let media = find("color", "@media (width >= 40rem)");
    assert!(media.rule.starts_with("@media (width >= 40rem) { .") && media.rule.ends_with("} }"), "{}", media.rule);
    let tall = find("min-height", "");
    assert_eq!(tall.value, "firstThatWorks(100dvh, 100vh)");
    assert!(tall.rule.ends_with("{ min-height: 100vh; min-height: 100dvh }"), "{}", tall.rule);
    assert_eq!(find("mix-blend-mode", "").tokens, ["color.shade"]);
    assert_eq!(find("padding", "").tokens, ["color.space"]);
    find("opacity", "card.within(:hover)");
    find("opacity", "peer.after(:checked)");
    find("opacity", "peer.before()");
    find("z-index", "card.parent()");
    // A `nearest()` read as it is written, its limits by name, and its rule in its style query.
    let focused = find("order", "card.nearest(:focus)");
    assert!(
        focused.rule.starts_with("@container style(--kv") && focused.rule.ends_with("{ order: 1 } }"),
        "{}",
        focused.rule
    );
    find("flex-grow", "card.nearest({ outside: peer })");
    find("flex-shrink", "card.nearest(:hover, { outside: [content, peer] })");
    let targets: Vec<(&str, &str)> = atoms.iter().map(|atom| (atom.property.as_str(), atom.target.as_str())).collect();
    assert!(targets.contains(&("content", "::before")));
    assert!(targets.contains(&("width", r##"> [data-slot="icon"]"##)));
    assert!(targets.contains(&("content", r##"> [data-slot="icon"]::after"##)));
    assert!(targets.contains(&("height", "svg")));
    assert!(atoms.iter().any(|atom| atom.layer == "kirana.contextual"));
    // Sites come back in source order.
    assert!(sites.windows(2).all(|pair| pair[0].span.start <= pair[1].span.start));
}

#[test]
fn tokens_cover_inlined_variable_and_mode_values() {
    let (_, project) = project();
    let tokens = project.tokens();
    let get = |identity: &str| tokens.iter().find(|token| token.identity == identity).unwrap();
    let brand = get("color.brand");
    assert_eq!((brand.value.as_str(), brand.variable, brand.light.as_deref()), ("#0af", false, None));
    assert_eq!((brand.package.as_str(), brand.file.as_str()), ("inspect", "tokens.ts"));
    assert_eq!(&TOKENS[brand.span.start as usize..brand.span.end as usize], "brand: \"#0af\"");
    let ink = get("color.ink");
    assert_eq!((ink.light.as_deref(), ink.dark.as_deref()), (Some("black"), Some("white")));
    let shade = get("color.shade");
    assert!(shade.variable);
    assert_eq!((shade.light.as_deref(), shade.dark.as_deref()), (Some("multiply"), Some("screen")));
    assert_eq!(shade.value, "multiply screen");
    assert!(get("color.space").variable);
}

#[test]
fn relations_list_declarations_anchors_and_reads() {
    let (_, project) = project();
    let relations = project.relations();
    let names: Vec<&str> = relations.iter().map(|relation| relation.name.as_str()).collect();
    assert_eq!(names, ["card", "content", "peer"]);
    assert_eq!(relations[0].declared_in, ["input.tsx"]);
    assert_eq!(relations[0].anchored_in, ["input.tsx"]);
    assert_eq!(relations[0].read_in, ["input.tsx"]);
    // Read only as what is outside a `nearest()` read: a read all the same (D-136).
    assert_eq!(relations[1].read_in, ["input.tsx"]);
}

#[test]
fn light_dark_pairs_split_at_the_top_level_comma() {
    assert_eq!(
        split_light_dark("light-dark(rgb(0, 0, 0), oklch(1 0 0))"),
        Some(("rgb(0, 0, 0)".to_owned(), "oklch(1 0 0)".to_owned()))
    );
    assert_eq!(split_light_dark("light-dark(red)"), None);
    assert_eq!(split_light_dark("light-dark(red, blue"), None);
    assert_eq!(split_light_dark("red"), None);
}

#[test]
fn ranks_follow_the_precedence_ladder() {
    let (root, project) = project();
    let sites = project.sites(&root.join("input.tsx"));
    let atoms: Vec<_> = sites.iter().flat_map(|site| &site.atoms).collect();
    let rank = |condition: &str| {
        atoms.iter().find(|atom| atom.property == "color" && atom.conditions.join(" & ") == condition).unwrap().rank
    };
    // Base, then a state, then a breakpoint: the stronger condition writes later and ranks higher.
    assert!(rank("") < rank(":hover"));
    assert!(rank("") < rank("@media (width >= 40rem)"));
    // Ranks are a permutation of each site's atoms.
    for site in &sites {
        let mut ranks: Vec<u32> = site.atoms.iter().map(|atom| atom.rank).collect();
        ranks.sort_unstable();
        assert_eq!(ranks, (0..site.atoms.len() as u32).collect::<Vec<_>>());
    }
}

#[test]
fn origins_find_every_site_producing_a_class() {
    let (root, project) = project();
    let sites = project.sites(&root.join("input.tsx"));
    let applied =
        sites.iter().find(|site| &INPUT[site.span.start as usize..site.span.end as usize] == "sx={box}").unwrap();
    let class = applied.atoms[0].class.as_str();
    let origins = project.origins(&[class].into_iter().collect());
    let spans: Vec<&str> =
        origins.iter().map(|origin| &INPUT[origin.span.start as usize..origin.span.end as usize]).collect();
    assert!(spans.iter().any(|span| span.starts_with("css({")), "{spans:?}");
    assert!(spans.contains(&"sx={box}"), "{spans:?}");
    assert!(origins.iter().all(|origin| origin.class == class && origin.path == root.join("input.tsx")));
    assert!(project.origins(&["nothing"].into_iter().collect()).is_empty());
    // A site's classes, as `sites` lists them; a file the session has no record for has none.
    let span = applied.span;
    let classes = project.classes_at(&root.join("input.tsx"), &|site| site == span);
    assert_eq!(classes, applied.atoms.iter().map(|atom| atom.class.clone()).collect::<Vec<_>>());
    assert!(project.classes_at(&root.join("missing.tsx"), &|_| true).is_empty());
    // A module that only applies a handle another module defines carries the handle's atoms in its
    // record too, so its site is an origin of the class: `origins` skips the modules whose records
    // carry none of the classes asked for, and must not skip this one.
    let uses = "import { box } from \"./input\"\nexport const U = () => <span sx={box} />\n";
    std::fs::write(root.join("uses.tsx"), uses).unwrap();
    project.transform(&root.join("uses.tsx"), uses);
    let origins = project.origins(&[class].into_iter().collect());
    let elsewhere: Vec<&str> = origins
        .iter()
        .filter(|origin| origin.path == root.join("uses.tsx"))
        .map(|origin| &uses[origin.span.start as usize..origin.span.end as usize])
        .collect();
    assert_eq!(elsewhere, ["sx={box}"]);
    std::fs::remove_dir_all(root).unwrap();
}

/// A reader's origins are in the reader and in the files its compile read. The same declaration
/// written in a module it does not read shares the class, and is none of them: a hover asks only
/// for the files its element's style can be written in.
#[test]
fn origins_read_by_a_module_are_in_what_it_reads() {
    let (root, project) = project();
    let apart = "import { css } from \"@kirana-style/core\"\nexport const apart = css({ display: \"grid\" })\n";
    let styles = "import { css } from \"@kirana-style/core\"\nexport const grid = css({ display: \"grid\" })\n";
    let uses = "import { grid } from \"./styles\"\nexport const U = () => <span sx={grid} />\n";
    for (name, text) in [("a-apart.ts", apart), ("styles.ts", styles), ("uses.tsx", uses)] {
        std::fs::write(root.join(name), text).unwrap();
        project.transform(&root.join(name), text);
    }
    let sites = project.sites(&root.join("uses.tsx"));
    let classes = [sites[0].atoms[0].class.as_str()].into_iter().collect();
    let files = |origins: Vec<kirana_project::Origin>| -> Vec<String> {
        origins.iter().map(|origin| origin.path.file_name().unwrap().to_string_lossy().into_owned()).collect()
    };
    assert_eq!(files(project.origins(&classes)), ["a-apart.ts", "styles.ts", "uses.tsx"]);
    // By module in path order, as every origin is listed.
    assert_eq!(files(project.origins_read_by(&classes, &[&root.join("uses.tsx")])), ["styles.ts", "uses.tsx"]);
    assert_eq!(files(project.origins_read_by(&classes, &[&root.join("a-apart.ts")])), ["a-apart.ts"]);
    // Several readers, as a component's blocks are, and one the session has no record for.
    let both = [root.join("styles.ts"), root.join("a-apart.ts"), root.join("missing.ts")];
    let both: Vec<&std::path::Path> = both.iter().map(std::path::PathBuf::as_path).collect();
    assert_eq!(files(project.origins_read_by(&classes, &both)), ["a-apart.ts", "styles.ts"]);
    assert!(project.origins_read_by(&classes, &[&root.join("missing.ts")]).is_empty());
    std::fs::remove_dir_all(root).unwrap();
}

/// `trace` gives a `nearest()` read as a relation read placed `nearest`, with the relations outside it
/// by name (D-136).
#[test]
fn trace_names_a_nearest_read_and_what_is_outside_it() {
    let (root, project) = project();
    let line = INPUT.lines().position(|line| line.contains("flexShrink")).unwrap() + 1;
    let traced = project.trace(&root.join("input.tsx"), INPUT, line, "flex-shrink");
    let conditions = serde_json::to_value(&traced[0].conditions).unwrap();
    assert_eq!(
        conditions,
        serde_json::json!([{
            "kind": "relation",
            "text": ":hover",
            "relation": "card",
            "placement": "nearest",
            "outside": ["content", "peer"],
        }])
    );
}
