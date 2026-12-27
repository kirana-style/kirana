//! Rename for tokens: the last key of a token where it is declared and everywhere it is read, whole
//! or refused with the reason.

mod common;

use std::collections::BTreeMap;

use common::{Project, applied, codes, project};
use serde_json::{Value, json};

const TOKENS: &str = r#"import { defineTokens } from "@kirana-style/core"
export const space = defineTokens("space", { 4: "1rem", "1.5": "0.375rem", sm: "0.5rem", 'a-b': "1px" })
export const theme = defineTokens(
  "theme",
  { primary: "navy", tone: { ink: "black", paper: "white" }, wash: `color-mix(in oklab, ${space.sm}, red)` },
  { variable: true }
)
"#;
const KIT: &str = "export { space as spacing, theme } from \"./tokens\"\n";
const CARD: &str = r#"import { css, defineTheme } from "@kirana-style/core"
import { spacing, theme as colours } from "./kit"
import * as all from "./tokens"
// spacing[4] in a comment
const note = "spacing[4]"
export const card = css({
  padding: spacing[4],
  margin: spacing["4"],
  gap: { base: spacing['4'], ":hover": spacing.sm },
  color: colours.primary,
  borderColor: colours.tone.ink,
  inset: all.space[4],
  [colours.primary]: "teal",
})
export const dark = defineTheme(colours, { primary: "white", tone: { "ink": "white" } })
"#;
const PLAIN: &str = "import { spacing } from \"./kit\"\nexport const width = `calc(${spacing[4]} * 2)`\n";

fn files() -> Vec<(&'static str, &'static str)> {
    vec![("tokens.ts", TOKENS), ("kit.ts", KIT), ("card.tsx", CARD), ("plain.ts", PLAIN)]
}

/// Asks for a rename at `needle` in a file's text; what each file reads after it, or the refusal.
fn rename(
    p: &mut Project,
    name: &str,
    needle: &str,
    delta: usize,
    new: &str,
) -> Result<BTreeMap<String, String>, String> {
    let text = std::fs::read_to_string(p.root.join(name)).unwrap();
    rename_in(p, name, &text, needle, delta, new)
}

fn rename_in(
    p: &mut Project,
    name: &str,
    text: &str,
    needle: &str,
    delta: usize,
    new: &str,
) -> Result<BTreeMap<String, String>, String> {
    let mut params = p.at(name, text, needle, delta);
    params["newName"] = json!(new);
    let answer = p.ask("rename", params)?;
    let changes = answer["changes"].as_object().unwrap();
    assert!(!changes.is_empty());
    let root = p.uri("");
    Ok(changes
        .iter()
        .map(|(uri, edits)| {
            let file = uri.strip_prefix(&root).unwrap().to_owned();
            let before =
                if file == name { text.to_owned() } else { std::fs::read_to_string(p.root.join(&file)).unwrap() };
            (file, applied(&before, edits))
        })
        .collect())
}

fn prepare(p: &mut Project, name: &str, needle: &str, delta: usize) -> Result<Value, String> {
    let text = std::fs::read_to_string(p.root.join(name)).unwrap();
    let params = p.at(name, &text, needle, delta);
    p.ask("prepareRename", params)
}

fn references(p: &mut Project, name: &str, needle: &str) -> Vec<(String, u64)> {
    let text = std::fs::read_to_string(p.root.join(name)).unwrap();
    let mut params = p.at(name, &text, needle, 1);
    params["context"] = json!({ "includeDeclaration": true });
    let root = p.uri("");
    let mut out: Vec<(String, u64)> = p
        .ask("references", params)
        .unwrap()
        .as_array()
        .unwrap()
        .iter()
        .map(|place| {
            let uri = place["uri"].as_str().unwrap().strip_prefix(&root).unwrap();
            (uri.to_owned(), place["range"]["start"]["line"].as_u64().unwrap())
        })
        .collect();
    out.sort();
    out
}

/// Writes what a rename gives to the disk and opens the project again.
fn after(files: &[(&str, &str)], renamed: &BTreeMap<String, String>) -> Project {
    let files: Vec<(&str, &str)> =
        files.iter().map(|(name, text)| (*name, renamed.get(*name).map_or(*text, String::as_str))).collect();
    project(&files, json!({}))
}

#[test]
fn every_use_and_the_declaration_change_together() {
    let files = files();
    let mut p = project(&files, json!({}));
    let uses = references(&mut p, "card.tsx", "spacing[4],");
    assert_eq!(uses.len(), 6, "{uses:?}");
    // From a use however it is written, from a namespace, from the declaration, from a plain module.
    let from = [
        ("card.tsx", "spacing[4],", 8),
        ("card.tsx", "spacing[\"4\"]", 10),
        ("card.tsx", "all.space[4]", 10),
        ("tokens.ts", "4: \"1rem\"", 0),
        ("plain.ts", "spacing[4]", 8),
    ];
    for (new, dot, key) in [
        ("md", ".md", "md: \"1rem\""),
        ("5", "[5]", "5: \"1rem\""),
        ("2.5", "[\"2.5\"]", "\"2.5\": \"1rem\""),
        ("05", "[\"05\"]", "\"05\": \"1rem\""),
        ("x-y", "[\"x-y\"]", "\"x-y\": \"1rem\""),
    ] {
        for (name, needle, delta) in from {
            let renamed = rename(&mut p, name, needle, delta, new).unwrap();
            assert_eq!(renamed.keys().collect::<Vec<_>>(), ["card.tsx", "plain.ts", "tokens.ts"]);
            assert!(renamed["tokens.ts"].contains(&format!("{{ {key}, \"1.5\"")), "{}", renamed["tokens.ts"]);
            let card = &renamed["card.tsx"];
            assert!(card.contains(&format!("padding: spacing{dot},\n  margin: spacing{dot},")), "{card}");
            assert!(card.contains(&format!("gap: {{ base: spacing{}, ", dot.replace('"', "'"))), "{card}");
            assert!(card.contains(&format!("inset: all.space{dot},")), "{card}");
            assert!(card.contains("// spacing[4] in a comment\nconst note = \"spacing[4]\""), "{card}");
            assert!(renamed["plain.ts"].contains(&format!("${{spacing{dot}}}")), "{}", renamed["plain.ts"]);
        }
        // The project after it: no diagnostic more, and the new name read in the same places.
        let renamed = rename(&mut p, "card.tsx", "spacing[4],", 8, new).unwrap();
        let mut q = after(&files, &renamed);
        assert_eq!(references(&mut q, "card.tsx", &format!("spacing{dot},")), uses);
        for name in ["card.tsx", "tokens.ts", "plain.ts"] {
            let text = renamed[name].clone();
            assert_eq!(codes(&q.open(name, &text)), Vec::<&str>::new());
        }
        // And back.
        let back = rename(&mut q, "card.tsx", &format!("spacing{dot},"), 9, "4").unwrap();
        assert!(back["tokens.ts"].contains("{ 4: \"1rem\""), "{}", back["tokens.ts"]);
    }
}

#[test]
fn a_theme_s_key_and_an_assignment_change_with_a_variable_token() {
    let files = files();
    let mut p = project(&files, json!({}));
    let renamed = rename(&mut p, "card.tsx", "colours.primary", 10, "accent").unwrap();
    let card = &renamed["card.tsx"];
    assert!(card.contains("color: colours.accent,") && card.contains("[colours.accent]: \"teal\""), "{card}");
    assert!(card.contains("defineTheme(colours, { accent: \"white\", tone:"), "{card}");
    // A token inside a group, set by a theme under a quoted key.
    let renamed = rename(&mut p, "tokens.ts", "ink:", 1, "text").unwrap();
    let card = &renamed["card.tsx"];
    assert!(card.contains("borderColor: colours.tone.text,"), "{card}");
    assert!(card.contains("tone: { text: \"white\" } })"), "{card}");
    let mut q = after(&files, &renamed);
    assert_eq!(codes(&q.open("card.tsx", card)), Vec::<&str>::new());
    // A use inside another token, in the file declaring both.
    let renamed = rename(&mut p, "tokens.ts", "space.sm", 6, "small").unwrap();
    assert!(renamed["tokens.ts"].contains("small: \"0.5rem\"") && renamed["tokens.ts"].contains("${space.small}"));
}

/// The declaring module may give the group another name than its namespace, there and outside.
#[test]
fn a_group_named_unlike_its_namespace_is_renamed_in_its_own_file() {
    let tokens = "import { css, defineTokens } from \"@kirana-style/core\"\nconst name = \"other\"\nexport const other = defineTokens(name, { 1: \"1px\" })\nexport default defineTokens(\"last\", { 1: \"1px\" })\nexport const gaps = defineTokens(\n  \"space\", { 4: \"1rem\" })\nconst space = { 4: 1 }\nexport const a = css({ padding: gaps[4], zIndex: space[4] })\n";
    let mut p = project(&[("tokens.ts", tokens)], json!({}));
    for (needle, delta) in [("4: \"1rem\"", 1), ("gaps[4]", 5)] {
        let renamed = rename(&mut p, "tokens.ts", needle, delta, "md").unwrap();
        assert!(renamed["tokens.ts"].contains("{ padding: gaps.md, zIndex: space[4] }"), "{}", renamed["tokens.ts"]);
    }
    assert_eq!(references(&mut p, "tokens.ts", "gaps[4]").len(), 2);
}

#[test]
fn an_open_document_s_text_is_the_one_renamed() {
    let mut p = project(&files(), json!({}));
    let text = "import { css } from \"@kirana-style/core\"\nimport { spacing } from \"./kit\"\n\nexport const draft = css({ padding: spacing[4] })\n";
    p.open("draft.tsx", text);
    let renamed = rename_in(&mut p, "draft.tsx", text, "spacing[4]", 8, "md").unwrap();
    assert!(renamed["draft.tsx"].contains("spacing.md"));
    assert_eq!(renamed.len(), 4);
    // Asked from elsewhere, the unsaved document is edited too.
    let mut params = p.at("card.tsx", CARD, "spacing[4],", 8);
    params["newName"] = json!("md");
    let answer = p.ask("rename", params).unwrap();
    assert_eq!(applied(text, &answer["changes"][p.uri("draft.tsx")]), text.replace("spacing[4]", "spacing.md"));
}

#[test]
fn a_component_s_uses_are_renamed_outside_its_strings() {
    let vue = "<script setup lang=\"ts\">\nimport { css } from \"@kirana-style/core\"\nimport { spacing } from \"./kit\"\nconst note = \"spacing.sm\" // spacing.sm\nconst box = css({ padding: spacing.sm })\n</script>\n<template><p :sx=\"css({ gap: spacing.sm })\">it's</p></template>\n";
    let astro = "---\nimport { css } from \"@kirana-style/core\"\nimport { spacing } from \"./kit\"\n// spacing.sm\nconst box = css({ padding: spacing.sm })\n---\n<p sx={box}>it's</p>\n";
    let mut files = files();
    files.extend([("A.vue", vue), ("B.astro", astro)]);
    let mut p = project(&files, json!({}));
    let renamed = rename(&mut p, "A.vue", "padding: spacing.sm", 18, "x-s").unwrap();
    assert!(renamed["A.vue"].contains("const note = \"spacing.sm\" // spacing.sm\n"), "{}", renamed["A.vue"]);
    assert!(renamed["A.vue"].contains("padding: spacing['x-s'] })"), "{}", renamed["A.vue"]);
    assert!(renamed["A.vue"].contains(":sx=\"css({ gap: spacing['x-s'] })\""), "{}", renamed["A.vue"]);
    assert!(renamed["B.astro"].contains("// spacing.sm\nconst box = css({ padding: spacing['x-s'] })"));
}

#[test]
fn an_angular_template_s_component_is_checked_too() {
    let component = "import { Component } from \"@angular/core\"\nimport { css } from \"@kirana-style/core\"\nimport { spacing } from \"./kit\"\nconst styles = { card: css({ padding: spacing.sm }) }\n@Component({ selector: \"app-card\", template: `<p [sx]=\"styles.card\"></p>` })\nexport class Card { styles = styles }\n";
    let mut files = files();
    files.push(("card.component.ts", component));
    let mut p = project(&files, json!({}));
    let renamed = rename(&mut p, "card.tsx", "spacing.sm", 9, "small").unwrap();
    assert_eq!(renamed["card.component.ts"], component.replace("spacing.sm", "spacing.small"));
}

/// In a browser the project compiles on one thread, the second time too.
#[test]
fn a_serial_session_renames() {
    let mut p = project(&files(), json!({}));
    let config = json!({ "root": p.root }).to_string();
    p.server = kirana_lsp::Server::start_serial(&config, &json!({})).unwrap();
    assert_eq!(rename(&mut p, "card.tsx", "spacing[4],", 8, "md").unwrap().len(), 3);
}

#[test]
fn prepare_gives_the_key_under_the_cursor() {
    let mut p = project(&files(), json!({}));
    let range = |answer: &Value| {
        let at = |end: &str| answer["range"][end]["character"].as_u64().unwrap();
        (at("start"), at("end"), answer["placeholder"].as_str().unwrap().to_owned())
    };
    assert_eq!(range(&prepare(&mut p, "card.tsx", "spacing[4],", 8).unwrap()), (19, 20, "4".to_owned()));
    assert_eq!(range(&prepare(&mut p, "card.tsx", "spacing[\"4\"]", 9).unwrap()), (19, 20, "4".to_owned()));
    assert_eq!(range(&prepare(&mut p, "card.tsx", "spacing.sm", 9).unwrap()), (47, 49, "sm".to_owned()));
    assert_eq!(range(&prepare(&mut p, "tokens.ts", "\"1.5\"", 2).unwrap()), (57, 60, "1.5".to_owned()));
    // Another server's to rename: a group's name, a key of the group between, a word, a comment, a
    // string, a key of an object that is no token's.
    for (name, needle, delta) in [
        ("card.tsx", "spacing[4],", 2),
        ("card.tsx", "colours.tone.ink", 9),
        ("card.tsx", "css({", 1),
        ("card.tsx", "spacing[4] in", 8),
        ("card.tsx", "\"spacing[4]\"", 9),
        ("card.tsx", "padding:", 1),
        ("card.tsx", "\n", 0),
    ] {
        assert_eq!(prepare(&mut p, name, needle, delta), Ok(Value::Null), "{needle}");
        let refused = rename(&mut p, name, needle, delta, "x").unwrap_err();
        assert_eq!(refused, "Kirana: there is no token's key here to rename");
    }
    assert!(p.ask("prepareRename", json!({})).is_err() && p.ask("rename", json!({})).is_err());
    // `space.sm` with no import names a token only in the file declaring it.
    let other = "const space = { sm: 1 }\nexport const a = space.sm\n";
    p.open("other.ts", other);
    let params = p.at("other.ts", other, "space.sm", 7);
    assert_eq!(p.ask("prepareRename", params), Ok(Value::Null));
}

/// Asserts that a rename of `space.4` in `card.tsx` is refused for a reason holding `why`, once
/// `extra` files join the project's.
fn refused(extra: &[(&'static str, &'static str)], config: Value, why: &str) {
    let mut files = files();
    files.retain(|(name, _)| !extra.iter().any(|(other, _)| other == name));
    files.extend(extra);
    let mut p = project(&files, config);
    let reason = rename(&mut p, "card.tsx", "spacing[4],", 8, "md").unwrap_err();
    assert!(reason.starts_with("Kirana: `space.4` cannot be renamed: ") && reason.contains(why), "{reason}");
}

#[test]
fn a_name_that_is_no_new_key_is_refused() {
    let mut p = project(&files(), json!({}));
    for (new, why) in [
        ("", "is no key"),
        ("  ", "is no key"),
        ("a\"b", "is no key"),
        ("space.md", "is no key"),
        ("__proto__", "is no key"),
        ("sm", "already has the key `sm`"),
        ("4", "already has the key `4`"),
    ] {
        let reason = rename(&mut p, "card.tsx", "spacing[4],", 8, new).unwrap_err();
        assert!(reason.contains(why), "{new}: {reason}");
    }
    let reason = rename(&mut p, "card.tsx", "colours.primary", 10, "tone").unwrap_err();
    assert!(reason.contains("already has the key `tone`"), "{reason}");
}

#[test]
fn a_token_declared_where_no_edit_belongs_is_refused() {
    let tokens = "import { defineTokens } from \"@kirana-style/core\"\nexport const space = defineTokens(\"space\", { 4: \"1rem\" })\n";
    let used = "import { css } from \"@kirana-style/core\"\nimport { space as spacing } from \"FROM\"\nexport const a = css({ padding: spacing[4] })\n";
    let manifest = r#"{"name":"kit","main":"tokens.ts","peerDependencies":{"@kirana-style/core":"*"}}"#;
    for (declared, from) in [
        ("app/node_modules/kit/tokens.ts", "kit"),
        ("kit/tokens.ts", "../kit/tokens"),
        ("app/src/generated/tokens.ts", "./src/generated/tokens"),
        ("app/tokens.gen.ts", "./tokens.gen"),
    ] {
        let used = used.replace("FROM", from);
        let mut files = vec![("app/a.tsx", used.as_str()), (declared, tokens)];
        if from == "kit" {
            files.push(("app/node_modules/kit/package.json", manifest));
        }
        let mut p = project(&files, json!({}));
        for answer in [
            rename(&mut p, "app/a.tsx", "spacing[4]", 8, "md").map(|_| Value::Null),
            prepare(&mut p, "app/a.tsx", "spacing[4]", 8),
        ] {
            let reason = answer.unwrap_err();
            assert!(reason.contains("is not a source file of this project"), "{declared}: {reason}");
        }
    }
}

/// Two installed packages declare the token, and a file with no style reads one: neither is renamed.
#[test]
fn a_token_two_packages_declare_is_refused_as_theirs() {
    let tokens = "import { defineTokens } from \"@kirana-style/core\"\nexport const space = defineTokens(\"space\", { 4: \"1rem\" })\n";
    let both = "import { space } from \"../kit/tokens\"\nimport { space as other } from \"../more/tokens\"\nexport const a = `${space[4]} ${other[4]}`\n";
    let styled = "import { css } from \"@kirana-style/core\"\nimport { space } from \"../kit/tokens\"\nimport { space as other } from \"../more/tokens\"\nexport const a = css({ padding: space[4], margin: other[4] })\n";
    let mut p = project(
        &[
            ("app/a.ts", both),
            ("app/b.ts", styled),
            ("kit/tokens.ts", tokens),
            ("kit/package.json", r#"{"name":"kit"}"#),
            ("more/tokens.ts", tokens),
            ("more/package.json", r#"{"name":"more"}"#),
        ],
        json!({}),
    );
    let reason = prepare(&mut p, "app/a.ts", "space[4]", 6).unwrap_err();
    assert!(reason.contains("it is declared in ../kit/tokens.ts"), "{reason}");
}

#[test]
fn a_use_the_text_does_not_tell_is_refused() {
    let import = "import { css } from \"@kirana-style/core\"\nimport { spacing } from \"./kit\"\n";
    let leak = |code: &str| -> &'static str { Box::leak(format!("{import}{code}\n").into_boxed_str()) };
    for code in [
        "export const pad = (n: 4) => css({ padding: spacing[n] })",
        "export const s = spacing\nexport const a = css({ padding: s[4] })",
        "const { 4: gap } = spacing\nexport const a = css({ gap })",
        "export const a = css({ padding: spacing?.[4] })",
    ] {
        refused(&[("b.tsx", leak(code))], json!({}), "b.tsx:3 reads its group in a way that does not say");
    }
    // In the file declaring it, and through an object of the file's own.
    refused(
        &[("tokens.ts", Box::leak(format!("{TOKENS}export const pad = (n: 4) => space[n]\n").into_boxed_str()))],
        json!({}),
        "tokens.ts:8 reads its group",
    );
    refused(
        &[
            (
                "mixed.ts",
                "import { select } from \"@kirana-style/core\"\nimport { spacing } from \"./kit\"\nexport const mixed = { [select.child(\"b\")]: 1, spacing }\n",
            ),
            ("b.ts", "import { mixed } from \"./mixed\"\nexport const again = mixed\n"),
        ],
        json!({}),
        "b.ts:2 reads its group",
    );
    // What only the compile shows: a copy of the group, a token made of it, a utility's scale.
    refused(
        &[("b.tsx", leak("const all = { spacing }\nexport const a = css({ padding: all.spacing[4] })"))],
        json!({}),
        "b.tsx would not compile to the same styles",
    );
    refused(
        &[(
            "b.tsx",
            "import { defineTokens } from \"@kirana-style/core\"\nimport { spacing } from \"./kit\"\nexport const more = defineTokens(\"more\", { ...spacing })\n",
        )],
        json!({}),
        "b.tsx would not compile to the same styles",
    );
    refused(
        &[("b.tsx", leak("export const a = <p sx=\"p-4\" />\nexport const b = css({ padding: spacing.sm })"))],
        json!({ "utilities": {
            "scales": { "space": [{ "module": "./tokens", "export": "space" }] },
            "utilities": { "p": [{ "properties": ["padding"], "scale": "space" }] },
        } }),
        "b.tsx would not compile to the same styles",
    );
    // A generated file is written again from elsewhere, so an edit there would not last.
    refused(&[("b.gen.ts", PLAIN)], json!({}), "b.gen.ts:2 uses it and is not a source file of this project");
}

/// A theme's other keys are left alone, and one written with a spread or a computed key sets the
/// token where its own key is.
#[test]
fn only_the_token_s_own_key_changes_in_a_theme() {
    let theme = "import { defineTheme } from \"@kirana-style/core\"\nimport { theme } from \"./tokens\"\nconst over = { wash: \"red\" }\nexport const dark = defineTheme(theme, { primary: \"white\", [\"wash\"]: \"red\", ...over })\nexport const none = [defineTheme(theme), defineTheme({}, {}), defineTheme(over, {})]\n";
    let mut files = files();
    files.push(("dark.ts", theme));
    let mut p = project(&files, json!({}));
    let renamed = rename(&mut p, "card.tsx", "colours.primary", 10, "accent").unwrap();
    assert_eq!(renamed["dark.ts"], theme.replace("primary:", "accent:"));
}

#[test]
fn a_theme_the_text_does_not_show_is_refused() {
    let theme = "import { defineTheme } from \"@kirana-style/core\"\nimport { theme } from \"./tokens\"\nconst over = { primary: \"white\" }\nexport const dark = defineTheme(theme, over)\n// defineTheme(theme, { primary: 1 })\nexport const same = defineTheme(theme, { tone: { paper: \"white\" } })\n";
    let mut files = files();
    files.push(("dark.ts", theme));
    let mut p = project(&files, json!({}));
    let reason = rename(&mut p, "card.tsx", "colours.primary", 10, "accent").unwrap_err();
    assert!(reason.contains("dark.ts would not compile to the same styles"), "{reason}");
}

#[test]
fn a_token_the_configuration_names_is_refused() {
    refused(&[("kirana.config.ts", "export default { note: \"space.4\" }\n")], json!({}), "kirana.config.ts names it");
    // A longer name, a comment and another file are no mention of it.
    let mut files = files();
    files.push(("kirana.config.ts", "// space.4\nexport default { note: \"space.40 my-space.4\" }\n"));
    files.push(("notes.ts", "export const note = \"space.4\"\n"));
    let mut p = project(&files, json!({}));
    assert!(rename(&mut p, "card.tsx", "spacing[4],", 8, "md").is_ok());
}

/// Another package of the workspace may read the token, though the session compiles none of it.
#[test]
fn a_use_in_another_package_of_the_workspace_is_refused() {
    let own = "import { css } from \"@kirana-style/core\"\nimport { space } from \"./tokens\"\nexport const a = css({ padding: space.sm, margin: space[4] })\n";
    let site = "import { space } from \"../app/tokens\"\nexport const gap = space[4]\n";
    for (list, text) in [
        ("package.json", r#"{"name":"all","workspaces":["app","site"]}"#),
        ("pnpm-workspace.yaml", "packages: [app, site]\n"),
    ] {
        let files = [("app/tokens.ts", TOKENS), ("app/a.tsx", own), ("site/b.ts", site), (list, text)];
        let mut p = project(&files, json!({}));
        let reason = rename(&mut p, "app/a.tsx", "space[4]", 6, "md").unwrap_err();
        assert!(reason.contains("../site/b.ts:2 uses it and is not a source file"), "{reason}");
        assert!(rename(&mut p, "app/a.tsx", "space.sm", 6, "md").is_ok());
        let theme = "import { defineTheme } from \"@kirana-style/core\"\nimport { theme } from \"../app/tokens\"\nexport const dark = defineTheme(theme, { primary: \"white\" })\n";
        std::fs::write(p.root.join("site/dark.ts"), theme).unwrap();
        let reason = rename(&mut p, "app/tokens.ts", "primary:", 1, "accent").unwrap_err();
        assert!(reason.contains("../site/dark.ts:3 uses it and is not a source file"), "{reason}");
    }
}

/// Two files declare a token of one name: the one the document reads is renamed, unless a file that
/// uses it may mean the other.
#[test]
fn two_tokens_of_one_name_are_told_apart_or_refused() {
    let other = "import { defineTokens } from \"@kirana-style/core\"\nexport const space = defineTokens(\"space\", { 4: \"1rem\" })\n";
    let used = "import { css } from \"@kirana-style/core\"\nimport { space } from \"./other/tokens\"\nexport const a = css({ padding: space[4] })\n";
    let manifest = r#"{"name":"other"}"#;
    let tokens = other;
    let app = |extra: &[(&'static str, &'static str)]| {
        let mine = "import { css } from \"@kirana-style/core\"\nimport { space } from \"./tokens\"\nexport const a = css({ padding: space[4] })\n";
        let mut files = vec![
            ("other/package.json", manifest),
            ("other/tokens.ts", other),
            ("tokens.ts", tokens),
            ("mine.tsx", mine),
            ("theirs.tsx", used),
        ];
        files.extend(extra);
        project(&files, json!({}))
    };
    let mut p = app(&[]);
    for (name, needle, delta) in [("mine.tsx", "space[4]", 6), ("tokens.ts", "4:", 0)] {
        let renamed = rename(&mut p, name, needle, delta, "md").unwrap();
        assert_eq!(renamed.keys().collect::<Vec<_>>(), ["mine.tsx", "tokens.ts"]);
    }
    // A file with no style compiles nothing, so which it reads is not known.
    let plain = "import { space } from \"./tokens\"\nexport const a = space[4]\n";
    let mut p = app(&[("plain.ts", plain)]);
    let reason = rename(&mut p, "mine.tsx", "space[4]", 6, "md").unwrap_err();
    assert!(reason.contains("plain.ts:2 may read either"), "{reason}");
    let reason = prepare(&mut p, "plain.ts", "space[4]", 6).unwrap_err();
    assert!(reason.contains("2 tokens have this name"), "{reason}");
    // One that reads both.
    let both = "import { css } from \"@kirana-style/core\"\nimport { space } from \"./tokens\"\nimport { space as theirs } from \"./other/tokens\"\nexport const a = css({ padding: space[4], margin: theirs[4] })\n";
    let mut p = app(&[("both.tsx", both)]);
    let reason = rename(&mut p, "mine.tsx", "space[4]", 6, "md").unwrap_err();
    assert!(reason.contains("both.tsx:4 may read either"), "{reason}");
}

#[test]
fn a_key_written_elsewhere_or_twice_is_refused() {
    let card = "import { css } from \"@kirana-style/core\"\nimport { space } from \"./tokens\"\nexport const a = css({ padding: space.md })\n";
    for tokens in [
        // The object is another module's, a shorthand, and one two groups are made from.
        "import { defineTokens } from \"@kirana-style/core\"\nimport { sizes } from \"./sizes\"\nexport const space = defineTokens(\"space\", sizes)\n",
        "import { defineTokens } from \"@kirana-style/core\"\nconst md = \"1rem\"\nexport const space = defineTokens(\"space\", { md })\n",
        "import { defineTokens } from \"@kirana-style/core\"\nconst sizes = { md: \"1rem\" }\nexport const space = defineTokens(\"space\", sizes)\nexport const gap = defineTokens(\"gap\", sizes)\n",
    ] {
        let files =
            [("tokens.ts", tokens), ("sizes.ts", "export const sizes = { md: \"1rem\" }\n"), ("card.tsx", card)];
        let mut p = project(&files, json!({}));
        let reason = rename(&mut p, "card.tsx", "space.md", 7, "lg").unwrap_err();
        assert!(reason.contains("its key is not written in the `defineTokens` of tokens.ts"), "{tokens}: {reason}");
    }
    // An object of the same file that one group is made from is where the key is written.
    let tokens = "import { defineTokens } from \"@kirana-style/core\"\nconst sizes = { md: \"1rem\" }\nexport const space = defineTokens(\"space\", sizes)\n";
    let mut p = project(&[("tokens.ts", tokens), ("card.tsx", card)], json!({}));
    let renamed = rename(&mut p, "card.tsx", "space.md", 7, "lg").unwrap();
    assert!(renamed["tokens.ts"].contains("const sizes = { lg: \"1rem\" }"), "{}", renamed["tokens.ts"]);
}

/// A derived token is renamed where the function writes its key. One the function reads through its
/// parameter, which the text of a use does not name, is refused rather than left reading nothing.
#[test]
fn a_token_derived_from_its_group_is_renamed_and_the_one_it_reads_refused() {
    let tokens = r#"import { defineTokens } from "@kirana-style/core"
export const font = defineTokens("font", { sans: "Inter" }, (own) => ({ heading: own.sans }), { variable: true })
"#;
    let card = "import { css } from \"@kirana-style/core\"\nimport { font } from \"./tokens\"\nexport const card = css({ fontFamily: font.heading })\n";
    let mut p = project(&[("tokens.ts", tokens), ("card.tsx", card)], json!({}));
    let renamed = rename(&mut p, "card.tsx", "font.heading", 6, "title").unwrap();
    assert_eq!(renamed["tokens.ts"], tokens.replace("heading:", "title:"));
    assert_eq!(renamed["card.tsx"], card.replace("font.heading", "font.title"));
    let refusal = rename(&mut p, "tokens.ts", "sans:", 1, "body").unwrap_err();
    assert!(refusal.contains("would not compile to the same styles"), "{refusal}");
}
