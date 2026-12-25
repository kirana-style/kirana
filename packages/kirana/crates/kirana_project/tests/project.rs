use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use kirana_diagnostics::Code;
use kirana_project::Project;
use kirana_shared::{MemoryFs, OsFs};

fn temp_project(files: &[(&str, &str)]) -> (PathBuf, Project) {
    let root = std::env::temp_dir().join(format!("kirana-project-{}-{}", std::process::id(), rand_suffix()));
    for (name, contents) in files {
        let path = root.join(name);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, contents).unwrap();
    }
    let config = format!(r#"{{"root":{:?}}}"#, root.to_string_lossy());
    let project = Project::new(&config, Arc::new(OsFs)).unwrap();
    (root, project)
}

fn rand_suffix() -> u128 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()
}

/// The grammar check remembers its verdicts (KRN-CAS-010), and a variable token's value is judged
/// through what the token declares now: editing the token file changes the verdict, both ways.
#[test]
fn a_token_edit_is_judged_afresh() {
    let tokens = "import { defineTokens } from \"@kirana-style/core\"\nexport const theme = defineTokens(\"theme\", { brand: \"red\" }, { variable: true })\n";
    let input = "import { css } from \"@kirana-style/core\"\nimport { theme } from \"./tokens\"\nexport const box = css({ padding: theme.brand })\n";
    let (root, project) =
        temp_project(&[("package.json", "{\"name\":\"app\"}"), ("tokens.ts", tokens), ("input.ts", input)]);
    let input_path = root.join("input.ts");
    let invalid = |project: &Project| {
        project.transform(&input_path, input).diagnostics.iter().any(|diagnostic| diagnostic.code == Code::InvalidValue)
    };
    let edit = |value: &str| {
        fs::write(root.join("tokens.ts"), tokens.replace("red", value)).unwrap();
        project.invalidate(&root.join("tokens.ts"));
    };
    // A colour on `padding`, judged twice: the second verdict is the remembered one.
    assert!(invalid(&project));
    assert!(invalid(&project));
    edit("4px");
    assert!(!invalid(&project));
    // Back to the colour: rejected again, not left on the length's verdict.
    edit("red");
    assert!(invalid(&project));
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn incremental_updates_follow_importers() {
    let tokens = "import { defineTokens } from \"@kirana-style/core\"\nexport const space = defineTokens(\"space\", { 1: \"1px\" })\n";
    let barrel = "export { space } from \"./tokens\"\n";
    let input = "import { css } from \"@kirana-style/core\"\nimport { space } from \"./barrel\"\nexport const box = css({ gap: space[1] })\n";
    let (root, project) = temp_project(&[
        ("package.json", "{\"name\":\"app\"}"),
        ("tokens.ts", tokens),
        ("barrel.ts", barrel),
        ("input.ts", input),
    ]);
    assert_eq!(project.config().names.prefix, "k");
    let input_path = root.join("input.ts");
    let first = project.transform(&input_path, input);
    assert!(first.css_changed);
    assert_eq!(first.dependencies, [root.join("barrel.ts"), root.join("tokens.ts")]);
    // The same source again changes nothing.
    assert!(!project.transform(&input_path, input).css_changed);
    // A cached export is reused while its provenance holds.
    assert!(!project.transform(&input_path, input).css_changed);
    // Editing the token file invalidates the barrel and the input, transitively.
    fs::write(root.join("tokens.ts"), tokens.replace("1px", "2px")).unwrap();
    assert_eq!(project.invalidate(&root.join("tokens.ts")), std::slice::from_ref(&input_path));
    let updated = project.transform(&input_path, input);
    assert!(updated.css_changed);
    assert!(project.stylesheet(false).contains("gap") || project.stylesheet(false).contains("row-gap: 2px"));
    // A manifest that changes can rename the package a module belongs to, so the cache of
    // package lookups (which remembers every directory walked) is dropped with it.
    fs::write(root.join("package.json"), "{\"name\":\"renamed\"}").unwrap();
    assert!(project.invalidate(&root.join("package.json")).is_empty());
    assert!(project.transform(&input_path, input).css_changed || project.stylesheet(false).contains("gap"));
    // Removing a module removes its atoms; removing it twice changes nothing.
    assert!(project.remove(&input_path));
    assert!(!project.remove(&input_path));
    assert!(!project.stylesheet(true).contains("2px"));
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn stale_provenance_is_recomputed() {
    let (root, project) = temp_project(&[
        ("a.ts", "export const value = \"1px\"\n"),
        ("b.ts", "export { value } from \"./a\"\n"),
        (
            "input.ts",
            "import { css } from \"@kirana-style/core\"\nimport { value } from \"./b\"\nexport const box = css({ width: value })\n",
        ),
    ]);
    let input = fs::read_to_string(root.join("input.ts")).unwrap();
    project.transform(&root.join("input.ts"), &input);
    // A dependency changes through the host without an invalidate call.
    project.transform(&root.join("a.ts"), "export const value = \"3px\"\n");
    fs::write(root.join("a.ts"), "export const value = \"3px\"\n").unwrap();
    project.transform(&root.join("input.ts"), &input);
    assert!(project.stylesheet(false).contains("width: 3px"), "{}", project.stylesheet(false));
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn a_deleted_dependency_is_recomputed() {
    let (root, project) = temp_project(&[
        ("a.ts", "export const value = \"1px\"\n"),
        ("b.ts", "export { value } from \"./a\"\n"),
        (
            "input.ts",
            "import { css } from \"@kirana-style/core\"\nimport { value } from \"./b\"\nexport const box = css({ width: value })\n",
        ),
    ]);
    let input = fs::read_to_string(root.join("input.ts")).unwrap();
    project.transform(&root.join("input.ts"), &input);
    assert!(project.stylesheet(false).contains("width: 1px"));
    // `b.ts` stays cached (only transformed modules are importers), but the file its value came
    // from is gone.
    fs::remove_file(root.join("a.ts")).unwrap();
    assert_eq!(project.invalidate(&root.join("a.ts")), [root.join("input.ts")]);
    project.transform(&root.join("input.ts"), &input);
    assert!(!project.stylesheet(false).contains("width: 1px"), "{}", project.stylesheet(false));
    fs::remove_dir_all(root).unwrap();
}

/// A file created during a session is found by the imports that named it before it existed, and by
/// one it now comes before in the resolution order.
#[test]
fn a_file_created_during_the_session_is_resolved() {
    let space = "import { defineTokens } from \"@kirana-style/core\"\nexport const space = defineTokens(\"space\", { 1: \"1px\" })\n";
    let direct = "import { css } from \"@kirana-style/core\"\nimport { space } from \"./tokens\"\nexport const box = css({ gap: space[1] })\n";
    let nested = "import { css } from \"@kirana-style/core\"\nimport { space } from \"./scale\"\nexport const row = css({ rowGap: space[1] })\n";
    let starred = "import { css } from \"@kirana-style/core\"\nimport { space } from \"./all\"\nexport const col = css({ columnGap: space[1] })\n";
    let found = "import { css } from \"@kirana-style/core\"\nimport { space } from \"./scale\"\nexport const pad = css({ padding: space[1] })\n";
    let (root, project) = temp_project(&[
        ("package.json", "{\"name\":\"app\"}"),
        ("scale.ts", "export { space } from \"./tokens\"\n"),
        ("all.ts", "export * from \"./tokens\"\n"),
        ("direct.ts", direct),
        ("nested.ts", nested),
        ("starred.ts", starred),
        ("found.ts", found),
        ("theme/index.ts", "export const width = \"1px\"\n"),
        (
            "width.ts",
            "import { css } from \"@kirana-style/core\"\nimport { width } from \"./theme\"\nexport const line = css({ width })\n",
        ),
    ]);
    let unresolved = |name: &str, source: &str| {
        project.transform(&root.join(name), source).diagnostics.iter().any(|d| d.code == Code::UnresolvedImport)
    };
    assert!(unresolved("direct.ts", direct));
    assert!(unresolved("nested.ts", nested));
    assert!(unresolved("starred.ts", starred));
    // Answered from `scale.ts`'s cached exports, which remember their miss.
    assert!(unresolved("found.ts", found));
    let width = fs::read_to_string(root.join("width.ts")).unwrap();
    project.transform(&root.join("width.ts"), &width);
    let all = |names: &[&str]| names.iter().map(|name| root.join(name)).collect::<Vec<_>>();

    // A file the session has not read: every module whose compile missed an import is returned,
    // again at each change until it compiles.
    fs::write(root.join("notes.md"), "").unwrap();
    assert_eq!(project.invalidate(&root.join("notes.md")), all(&["direct.ts", "found.ts", "nested.ts", "starred.ts"]));
    fs::write(root.join("tokens.ts"), space).unwrap();
    assert_eq!(project.invalidate(&root.join("tokens.ts")), all(&["direct.ts", "found.ts", "nested.ts", "starred.ts"]));
    assert!(!unresolved("direct.ts", direct));
    assert!(!unresolved("nested.ts", nested));
    assert!(!unresolved("found.ts", found));
    project.transform(&root.join("starred.ts"), starred);
    let sheet = project.stylesheet(false);
    for property in ["gap: 1px", "row-gap: 1px", "column-gap: 1px", "padding: 1px"] {
        assert!(sheet.contains(property), "{property} in {sheet}");
    }
    // Compiled since: a later file returns none of them.
    fs::write(root.join("theme.ts"), "export const width = \"2px\"\n").unwrap();
    assert_eq!(project.invalidate(&root.join("theme.ts")), Vec::<PathBuf>::new());
    // `./theme` now names `theme.ts`, before `theme/index.ts`.
    project.transform(&root.join("width.ts"), &width);
    assert!(project.stylesheet(false).contains("width: 2px"), "{}", project.stylesheet(false));
    // An edit of a file the session read is not a new file: the import is not resolved again.
    project.remove(&root.join("direct.ts"));
    fs::write(root.join("scale.ts"), "export { space } from \"./tokens\"\n\n").unwrap();
    assert_eq!(project.invalidate(&root.join("scale.ts")), all(&["found.ts", "nested.ts"]));
    // A file reported changed, then deleted with nothing said: the cached exports that read it see
    // it gone.
    fs::write(root.join("c.ts"), "export const top = \"3px\"\n").unwrap();
    fs::write(root.join("d.ts"), "export { top } from \"./c\"\n").unwrap();
    let user =
        "import { css } from \"@kirana-style/core\"\nimport { top } from \"./d\"\nexport const at = css({ top })\n";
    project.transform(&root.join("user.ts"), user);
    assert!(project.stylesheet(false).contains("top: 3px"));
    assert_eq!(project.invalidate(&root.join("c.ts")), all(&["user.ts"]));
    fs::remove_file(root.join("c.ts")).unwrap();
    project.transform(&root.join("user.ts"), user);
    assert!(!project.stylesheet(false).contains("top: 3px"), "{}", project.stylesheet(false));
    fs::remove_dir_all(root).unwrap();
}

/// The barrel of the namespace cases: an own export over a star's, `default` only its own, a chain
/// of stars, a cycle of them, two stars bringing one binding (one module twice, or once re-exported by
/// name), two bringing different ones, and `export * as`.
const BARREL: &[(&str, &str)] = &[
    ("package.json", "{\"name\":\"app\"}"),
    (
        "t/index.ts",
        "export const own = \"1px\"\nexport * from \"./a\"\nexport * from \"./b\"\nexport * from \"./loop\"\nexport * as group from \"./a\"\n",
    ),
    (
        "t/a.ts",
        "export const own = \"99px\"\nexport const fromA = \"2px\"\nexport const clash = \"3px\"\nexport default \"8px\"\nexport * from \"./deep\"\nexport * from \"./shared\"\n",
    ),
    ("t/b.ts", "export const clash = \"4px\"\nexport { same } from \"./shared\"\nexport * from \"./shared\"\n"),
    ("t/deep.ts", "export * from \"./deeper\"\n"),
    ("t/deeper.ts", "export const deep = \"6px\"\n"),
    ("t/shared.ts", "export const same = \"5px\"\nexport const twice = \"9px\"\n"),
    ("t/loop.ts", "export * from \"./index\"\nexport const looped = \"7px\"\n"),
];

/// A namespace import holds what `export *` brings, as ECMAScript links a module, and each of its
/// members is what a named import of that name is, reported alike when two stars make it ambiguous.
/// A member the namespace lacks, read as an entry's value, is a key the object lacks (`missing-key`).
#[test]
fn a_namespace_member_is_what_a_named_import_of_it_is() {
    let (root, project) = temp_project(BARREL);
    let path = root.join("app.tsx");
    let compile = |source: String| {
        let codes: Vec<Code> = project.transform(&path, &source).diagnostics.iter().map(|d| d.code).collect();
        let sheet = project.stylesheet(false);
        project.remove(&path);
        (codes, sheet)
    };
    let css = "import { css } from \"@kirana-style/core\"\n";
    for (member, import, read, width) in [
        ("own", "{ own }", "own", Some("1px")),
        ("fromA", "{ fromA }", "fromA", Some("2px")),
        ("deep", "{ deep }", "deep", Some("6px")),
        ("same", "{ same }", "same", Some("5px")),
        ("twice", "{ twice }", "twice", Some("9px")),
        ("looped", "{ looped }", "looped", Some("7px")),
        ("group.fromA", "{ group }", "group.fromA", Some("2px")),
        ("group.deep", "{ group }", "group.deep", Some("6px")),
        ("clash", "{ clash }", "clash", None),
        ("default", "fallback", "fallback", None),
        ("missing", "{ missing }", "missing", None),
    ] {
        let namespace =
            compile(format!("{css}import * as t from \"./t\"\nexport const s = css({{ width: t.{member} }})\n"));
        let named = compile(format!("{css}import {import} from \"./t\"\nexport const s = css({{ width: {read} }})\n"));
        assert_eq!(namespace.1, named.1, "{member}");
        // Undefined because two stars bring it with different values: reported, as the import and
        // as the read of the namespace, and only as that.
        let (reported, read): (&[Code], &[Code]) = match (member, width) {
            ("clash", _) => (&[Code::AmbiguousExport], &[Code::AmbiguousExport]),
            (_, None) => (&[], &[Code::MissingKey]),
            _ => (&[], &[]),
        };
        assert_eq!((&named.0[..], &namespace.0[..]), (reported, read), "{member}");
        match width {
            Some(width) => assert!(namespace.1.contains(&format!("width: {width}")), "{member}: {}", namespace.1),
            None => assert!(!namespace.1.contains("width"), "{member}: {}", namespace.1),
        }
    }
    fs::remove_dir_all(root).unwrap();
}

/// What a namespace import reads through `export *` follows the module it comes from: an edit there
/// compiles its importers again, through `invalidate` or through the host, and a star that did not
/// resolve is followed once its file exists. A star that is not evaluated lists no name: only a
/// named import, of a name nothing evaluated has, says it may come from there.
#[test]
fn a_namespace_import_follows_the_modules_its_stars_reach() {
    let (root, project) = temp_project(&[
        ("package.json", "{\"name\":\"app\"}"),
        ("t/index.ts", "export * from \"./gone\"\nexport * from \"./colors\"\n"),
        ("t/colors.ts", "export const red = \"red\"\n"),
    ]);
    let app = root.join("app.tsx");
    let source = "import { css } from \"@kirana-style/core\"\nimport * as t from \"./t\"\nexport const s = css({ color: t.red, top: t.later, margin: \"2px\" })\n";
    let first = project.transform(&app, source);
    // `t.later` is not there yet: its entry is skipped, and said to be.
    let codes: Vec<Code> = first.diagnostics.iter().map(|d| d.code).collect();
    assert_eq!(codes, [Code::MissingKey], "{:?}", first.diagnostics);
    assert!(first.dependencies.contains(&root.join("t/colors.ts")), "{:?}", first.dependencies);
    let sheet = project.stylesheet(false);
    assert!(sheet.contains("color: red") && !sheet.contains("top:"), "{sheet}");
    let named = "import { css } from \"@kirana-style/core\"\nimport { later } from \"./t\"\nexport const n = css({ top: later })\n";
    let codes: Vec<Code> =
        project.transform(&root.join("named.tsx"), named).diagnostics.iter().map(|d| d.code).collect();
    assert!(codes.contains(&Code::UnresolvedImport), "{codes:?}");
    project.remove(&root.join("named.tsx"));
    // An edit, said through `invalidate`.
    fs::write(root.join("t/colors.ts"), "export const red = \"blue\"\n").unwrap();
    assert_eq!(project.invalidate(&root.join("t/colors.ts")), std::slice::from_ref(&app));
    assert!(project.transform(&app, source).css_changed);
    let sheet = project.stylesheet(false);
    assert!(sheet.contains("color: blue") && !sheet.contains("color: red"), "{sheet}");
    // An edit the host compiles before anything says it changed.
    project.transform(&root.join("t/colors.ts"), "export const red = \"green\"\n");
    fs::write(root.join("t/colors.ts"), "export const red = \"green\"\n").unwrap();
    project.transform(&app, source);
    assert!(project.stylesheet(false).contains("color: green"), "{}", project.stylesheet(false));
    // The star that did not resolve, now a file.
    fs::write(root.join("t/gone.ts"), "export const later = \"3px\"\n").unwrap();
    assert_eq!(project.invalidate(&root.join("t/gone.ts")), std::slice::from_ref(&app));
    project.transform(&app, source);
    assert!(project.stylesheet(false).contains("top: 3px"), "{}", project.stylesheet(false));
    fs::remove_dir_all(root).unwrap();
}

/// `export type * from` and `export type * as ns from` bring types, which the runtime never loads:
/// their modules are not read, add no name and are no dependency, so a value one of them declares
/// neither makes a name ambiguous nor fills a name in.
#[test]
fn a_type_only_star_is_not_followed() {
    let (root, project) = temp_project(&[
        ("package.json", "{\"name\":\"app\"}"),
        (
            "t/index.ts",
            "export type * from \"./types\"\nexport type * as kinds from \"./kinds\"\nexport * from \"./values\"\n",
        ),
        ("t/types.ts", "export type Width = string\nexport const wide = \"9px\"\nexport const only = \"8px\"\n"),
        ("t/kinds.ts", "export type Kind = string\nexport const wide = \"7px\"\n"),
        ("t/values.ts", "export const wide = \"1px\"\n"),
    ]);
    let path = root.join("app.tsx");
    let css = "import { css } from \"@kirana-style/core\"\n";
    for (member, import, read, width) in [
        ("wide", "{ wide }", "wide", Some("1px")),
        ("only", "{ only }", "only", None),
        ("kinds", "{ kinds }", "kinds", None),
    ] {
        for (source, namespace) in [
            (format!("{css}import * as t from \"./t\"\nexport const s = css({{ width: t.{member} }})\n"), true),
            (format!("{css}import {import} from \"./t\"\nexport const s = css({{ width: {read} }})\n"), false),
        ] {
            let result = project.transform(&path, &source);
            let sheet = project.stylesheet(false);
            project.remove(&path);
            // A member the namespace lacks, read as the entry's value, is `missing-key`.
            let codes: Vec<Code> = result.diagnostics.iter().map(|d| d.code).collect();
            let reported: &[Code] = if namespace && width.is_none() { &[Code::MissingKey] } else { &[] };
            assert_eq!(codes, reported, "{source}: {:?}", result.diagnostics);
            assert!(result.dependencies.contains(&root.join("t/values.ts")), "{source}: {:?}", result.dependencies);
            for unread in ["t/types.ts", "t/kinds.ts"] {
                assert!(!result.dependencies.contains(&root.join(unread)), "{source}: {:?}", result.dependencies);
            }
            match width {
                Some(width) => assert!(sheet.contains(&format!("width: {width}")), "{source}: {sheet}"),
                None => assert!(!sheet.contains("width"), "{source}: {sheet}"),
            }
        }
    }
    fs::remove_dir_all(root).unwrap();
}

/// A style entry whose value, as written, is a member read that finds no key on a whole object is
/// skipped as `undefined` and reported at the read (`missing-key`), once however many styles use the
/// object. A read the value is not written as, a lookup in a helper, a token group's miss, a name two
/// stars make ambiguous and an object no style reads are not.
#[test]
fn a_style_entry_whose_read_finds_no_key_is_reported() {
    let mut files = BARREL.to_vec();
    files.push(("other.ts", "const local: Record<string, string> = {}\nexport const remote = { color: local.gone }\n"));
    let (root, project) = temp_project(&files);
    let prelude = "import { css, defineTokens, recipe } from \"@kirana-style/core\"\nimport * as t from \"./t\"\nimport { remote } from \"./other\"\nconst shared: Record<string, string> = { plain: \"teal\" }\nconst key = \"missing\"\nconst space = defineTokens(\"space\", { sm: \"4px\" })\nconst ctx = defineTokens(\"ctx\", { highlight: { syntax: \"*\" } })\nconst hover = \":hover\"\n";
    let reported = |name: &str, body: &str| {
        let path = root.join(name);
        let source = format!("{prelude}{body}\n");
        let result = project.transform(&path, &source);
        project.remove(&path);
        let found: Vec<(Code, String)> = result
            .diagnostics
            .iter()
            .filter(|d| d.code != Code::DynamicBridged)
            .map(|d| (d.code, source[d.span.start as usize..d.span.end as usize].to_owned()))
            .collect();
        (found, result.diagnostics)
    };
    let missing = |reads: &[&str]| -> Vec<(Code, String)> {
        reads.iter().map(|read| (Code::MissingKey, (*read).to_owned())).collect()
    };
    for (name, body, expected) in [
        // Reported: a static read, a computed one by a string and by a binding, through parentheses
        // and TypeScript's wrappers, in a conditional value, and in a recipe.
        ("app.tsx", "export const a = css({ color: shared.missing, margin: \"1px\" })", missing(&["shared.missing"])),
        ("app.tsx", "export const a = css({ color: shared[\"missing\"] })", missing(&["shared[\"missing\"]"])),
        ("app.tsx", "export const a = css({ color: shared[key] })", missing(&["shared[key]"])),
        (
            "app.tsx",
            "export const a = css({ color: (shared.one as string), top: shared.two!, left: shared.three satisfies string })",
            missing(&["shared.one", "shared.two", "shared.three"]),
        ),
        ("app.ts", "export const a = css({ color: <string>shared.missing })", missing(&["shared.missing"])),
        (
            "app.tsx",
            "export const a = css({ color: { base: shared.one, \":hover\": shared.two }, \"::before\": { top: shared.three } })",
            missing(&["shared.one", "shared.two", "shared.three"]),
        ),
        (
            "app.tsx",
            "export const a = recipe({ base: { color: shared.one }, variants: { tone: { quiet: { color: shared.two } } } })",
            missing(&["shared.one", "shared.two"]),
        ),
        // A plain miss on a namespace import.
        ("app.tsx", "export const a = css({ width: t.nope })", missing(&["t.nope"])),
        // Through a binding of the object and a spread of it, in three styles: reported once.
        (
            "app.tsx",
            "const base = { color: shared.missing }\nexport const a = css(base)\nexport const b = css({ ...base, top: 0 })\nexport const c = css(base, { left: 0 })",
            missing(&["shared.missing"]),
        ),
        // Not reported: a miss written as meant, a read behind a conditional, an optional chain, a
        // template or a call, a read of a read that missed, a read inside another's key.
        ("app.tsx", "export const a = css({ color: shared.missing ?? undefined })", vec![]),
        ("app.tsx", "export const a = css({ color: shared.one ? \"red\" : shared.two })", vec![]),
        ("app.tsx", "export const a = css({ color: shared?.missing, top: (shared?.missing)! })", vec![]),
        ("app.tsx", "export const a = css({ color: shared.missing.deep })", vec![]),
        (
            "app.tsx",
            "export const a = css({ color: [\"red\"][shared.missing], animationName: String(shared.missing) })",
            vec![],
        ),
        // A value `undefined` for another reason: written so, or a key the object has.
        ("app.tsx", "export const a = css({ color: undefined, top: { gone: undefined }.gone })", vec![]),
        // A token group's miss is `unknown-token`, a name two stars make ambiguous `ambiguous-export`.
        (
            "app.tsx",
            "export const a = css({ padding: space.nope })",
            vec![(Code::UnknownToken, "space.nope".to_owned())],
        ),
        ("app.tsx", "export const a = css({ width: t.clash })", vec![(Code::AmbiguousExport, "t.clash".to_owned())]),
        // A lookup by a helper's parameter, an object of another module, keys not written here.
        (
            "app.tsx",
            "const pick = (name: string) => ({ color: shared[name] })\nexport const a = css(pick(\"missing\"))",
            vec![],
        ),
        ("app.tsx", "export const a = css(remote)", vec![]),
        ("app.tsx", "export const a = css({ [ctx.highlight]: shared.one, color: { [hover]: shared.two } })", vec![]),
        // An object no style reads.
        (
            "app.tsx",
            "const unused = { color: shared.missing }\nexport const raw = unused\nconsole.log({ top: shared.missing })",
            vec![],
        ),
    ] {
        assert_eq!(reported(name, body).0, expected, "{body}");
    }
    // The other module reports its own read once a style of its own uses it.
    let (found, _) = reported(
        "other.ts",
        "const local: Record<string, string> = {}\nexport const remote = css({ color: local.gone })",
    );
    assert_eq!(found, missing(&["local.gone"]));
    // The message names the read, the key and the entry; the help the nearest key, and how to say
    // a miss is meant. The entry is not written; its neighbour is.
    let (_, diagnostics) =
        reported("app.tsx", "export const a = css({ color: { base: \"red\", \":hover\": shared.plian } })");
    assert_eq!(
        diagnostics[0].message,
        "`shared.plian` is undefined: the object has no key \"plian\", so the `:hover` entry of `color` is skipped"
    );
    assert_eq!(
        diagnostics[0].help,
        ["did you mean `plain`?", "to leave it out on purpose, write `shared.plian ?? undefined`"]
    );
    let path = root.join("app.tsx");
    project.transform(&path, &format!("{prelude}export const a = css({{ color: shared.missing, margin: \"1px\" }})\n"));
    let sheet = project.stylesheet(false);
    assert!(sheet.contains("margin: 1px") && !sheet.contains("color:"), "{sheet}");
    fs::remove_dir_all(root).unwrap();
}

/// `missing-key` beyond an object's key: an array index past its end, a member a relation or `mode`
/// lacks, a keyframe's declaration, and a recipe's variants, defaults and compound selections, each
/// with what becomes of the entry. Each read written any other way stays quiet, as a style's does.
#[test]
fn a_read_that_finds_nothing_is_reported_wherever_an_entry_is_read() {
    let (root, project) = temp_project(&[("package.json", "{\"name\":\"app\"}")]);
    let prelude = "import { css, keyframes, mode, positionTry, recipe, relation } from \"@kirana-style/core\"\nconst shared: Record<string, string> = { plain: \"teal\", small: \"sm\" }\nconst space = [\"0\", \"1px\", \"2px\", \"4px\", \"8px\", \"16px\"]\nconst card = relation(\"card\")\nconst sizes = { size: { sm: { padding: \"1px\" }, lg: { padding: \"2px\" } }, tone: { a: { color: \"red\" }, b: {} } }\n";
    let path = root.join("app.tsx");
    let reported = |body: &str| {
        let source = format!("{prelude}{body}\n");
        let result = project.transform(&path, &source);
        project.remove(&path);
        let found: Vec<(Code, String, String, Vec<String>)> = result
            .diagnostics
            .iter()
            .map(|d| {
                let read = source[d.span.start as usize..d.span.end as usize].to_owned();
                (d.code, read, d.message.clone(), d.help.clone())
            })
            .collect();
        found
    };
    let missing = |read: &str, message: &str, nearest: Option<&str>| {
        let meant = format!("to leave it out on purpose, write `{read} ?? undefined`");
        let help = nearest.map(|nearest| format!("did you mean `{nearest}`?")).into_iter().chain([meant]).collect();
        (Code::MissingKey, read.to_owned(), format!("`{read}` is undefined: {message}"), help)
    };
    for (body, expected) in [
        // An index past an array's end; one in range, a word and a negative index are not.
        (
            "export const a = css({ padding: space[7], margin: space[2], top: space.at as string, left: space[-1] })",
            vec![missing("space[7]", "the array has 6 items, so `padding` is skipped", None)],
        ),
        // A member a relation lacks, with the nearest it has; one it has.
        (
            "export const a = css({ positionAnchor: card.nmae, containerName: card.name })",
            vec![missing(
                "card.nmae",
                "the relation \"card\" has no member \"nmae\", so `positionAnchor` is skipped",
                Some("name"),
            )],
        ),
        // A mode `mode` lacks, in a recipe's variant; a mode it has.
        (
            "export const a = recipe({ variants: { scheme: { dark: mode.drak, light: mode.light } } })",
            vec![missing(
                "mode.drak",
                "`mode` has no mode \"drak\", so the `dark` option of `scheme` adds no style",
                Some("dark"),
            )],
        ),
        (
            "export const a = css({ colorScheme: mode.nope })",
            vec![missing("mode.nope", "`mode` has no mode \"nope\", so `colorScheme` is skipped", None)],
        ),
        // A keyframe skips the declaration, as a style skips its entry.
        (
            "const fade = keyframes({ from: { backgroundColor: shared.palin }, to: { opacity: 1 } })\nexport const a = css({ animationName: fade })",
            vec![missing(
                "shared.palin",
                "the object has no key \"palin\", so the `from` keyframe skips `background-color`",
                Some("plain"),
            )],
        ),
        // A recipe's base, a slot of it, a variant's option, a default and a compound's selection
        // and style.
        (
            "export const a = recipe({ base: shared.base })",
            vec![missing("shared.base", "the object has no key \"base\", so the recipe's `base` adds no style", None)],
        ),
        (
            "export const a = recipe({ slots: [\"root\", \"label\"], base: { root: { color: \"red\" }, label: shared.label } })",
            vec![missing("shared.label", "the object has no key \"label\", so its `label` slot adds no style", None)],
        ),
        (
            "export const a = recipe({ variants: sizes, defaultVariants: { size: shared.smal, tone: \"a\" } })",
            vec![missing("shared.smal", "the object has no key \"smal\", so `size` has no default", Some("small"))],
        ),
        (
            "export const a = recipe({ variants: sizes, compoundVariants: [{ size: shared.large, tone: \"a\", css: { margin: \"3px\" } }, { size: \"sm\", css: shared.css }] })",
            vec![
                missing(
                    "shared.large",
                    "the object has no key \"large\", so the compound variant leaves `size` out and applies whatever `size` is",
                    None,
                ),
                missing("shared.css", "the object has no key \"css\", so `css` adds no style", None),
            ],
        ),
        // Quiet: each written as meant, a lookup by a helper's parameter, an object no style reads.
        (
            "export const a = css({ padding: space[7] ?? undefined, positionAnchor: card.nmae ?? undefined })\nconst fade = keyframes({ from: { opacity: shared.gone ?? undefined } })\nexport const b = css({ animationName: fade })\nexport const c = recipe({ variants: sizes, defaultVariants: { size: shared.smal ?? undefined }, compoundVariants: [{ size: shared.large ?? undefined, css: { margin: \"3px\" } }] })",
            vec![],
        ),
        ("const at = (index: number) => ({ padding: space[index] })\nexport const a = css(at(7))", vec![]),
        ("const unused = { padding: space[7], color: card.nmae }\nexport const raw = unused", vec![]),
        // `mode` outside an entry: a handle that is `undefined` is nothing to apply.
        ("export const a = css(mode.drak, { color: \"red\" })", vec![]),
    ] {
        assert_eq!(reported(body), expected, "{body}");
    }
    // Reported once, as what it is: `"*"` takes only null, a fallback position only CSS values.
    let codes = |body: &str| reported(body).into_iter().map(|(code, ..)| code).collect::<Vec<_>>();
    assert_eq!(codes("export const a = css({ color: { \"*\": shared.gone } })"), [Code::InvalidValue]);
    assert_eq!(codes("export const a = positionTry({ top: shared.gone })"), [Code::InvalidPositionTry]);
    // A selection left out widens a compound variant: it applies whatever `size` is.
    project.transform(
        &path,
        &format!(
            "{prelude}const r = recipe({{ variants: sizes, compoundVariants: [{{ size: shared.large, tone: \"a\", css: {{ margin: \"3px\" }} }}] }})\nexport const a = r({{ size: \"sm\", tone: \"a\" }})\n"
        ),
    );
    assert!(project.stylesheet(false).contains("margin: 3px"), "{}", project.stylesheet(false));
    project.remove(&path);
    // A keyframe declaration that is `undefined` is skipped, however it came to be: a read that
    // missed (reported), `undefined` written so, a key that holds it, under a property or a variable
    // token's key (quiet). A frame it empties stays, empty, as one written empty does.
    let frames = "import { css, defineTokens, keyframes } from \"@kirana-style/core\"\nconst shared: Record<string, string> = { plain: \"1\" }\nconst holes = { gap: undefined }\nconst t = defineTokens(\"t\", { size: \"1px\" }, { variable: true })\nconst fade = keyframes({ from: { opacity: shared.gone, color: \"red\" }, \"50%\": { opacity: undefined, [t.size]: undefined }, to: { opacity: holes.gap } })\nexport const a = css({ animationName: fade })\n";
    let result = project.transform(&path, frames);
    let codes: Vec<Code> = result.diagnostics.iter().map(|d| d.code).collect();
    assert_eq!(codes, [Code::MissingKey], "{:?}", result.diagnostics);
    let sheet = project.stylesheet(false);
    assert!(sheet.contains("from {\n      color: red;\n    }"), "{sheet}");
    assert!(sheet.contains("50% {\n    }") && sheet.contains("to {\n    }"), "{sheet}");
    assert!(!sheet.contains("undefined"), "{sheet}");
    fs::remove_dir_all(root).unwrap();
}

/// A zip archive holding `files` uncompressed, as Yarn writes its cache.
fn zip(files: &[(&str, &str)]) -> Vec<u8> {
    let crc32 = |bytes: &[u8]| {
        !bytes.iter().fold(!0u32, |crc, &byte| {
            (0..8).fold(crc ^ u32::from(byte), |crc, _| if crc & 1 == 1 { (crc >> 1) ^ 0xEDB8_8320 } else { crc >> 1 })
        })
    };
    let (mut archive, mut directory) = (Vec::new(), Vec::new());
    for (name, contents) in files {
        let (name, contents) = (name.as_bytes(), contents.as_bytes());
        let offset = u32::try_from(archive.len()).unwrap();
        let size = u32::try_from(contents.len()).unwrap().to_le_bytes();
        let length = u16::try_from(name.len()).unwrap().to_le_bytes();
        // Version 2.0, no flags, stored, no time; then the checksum and both sizes.
        let common =
            [&[20, 0, 0, 0, 0, 0, 0, 0, 0, 0][..], &crc32(contents).to_le_bytes(), &size, &size, &length].concat();
        archive.extend([&0x0403_4b50u32.to_le_bytes()[..], &common, &[0, 0], name, contents].concat());
        directory.extend(
            [&0x0201_4b50u32.to_le_bytes()[..], &[20, 0], &common, &[0; 12], &offset.to_le_bytes(), name].concat(),
        );
    }
    let count = u16::try_from(files.len()).unwrap().to_le_bytes();
    let at = u32::try_from(archive.len()).unwrap().to_le_bytes();
    let size = u32::try_from(directory.len()).unwrap().to_le_bytes();
    let end = [&0x0605_4b50u32.to_le_bytes()[..], &[0; 4], &count, &count, &size, &at, &[0, 0]].concat();
    [archive, directory, end].concat()
}

/// Under Yarn's Plug'n'Play there is no `node_modules`: a package is found through the
/// `.pnp.cjs` manifest, in a zip archive of Yarn's cache (here through the `__virtual__` path a
/// package with peer dependencies gets) or unplugged into a folder, and its tokens fold as they do
/// from `node_modules`.
#[test]
fn packages_resolve_through_yarn_plug_n_play() {
    let registry = r#"[[null,[[null,{"packageLocation":"./","packageDependencies":[["app","workspace:."],["scales","virtual:1#npm:1.0.0"],["units","npm:1.0.0"]],"linkType":"SOFT"}]]],["app",[["workspace:.",{"packageLocation":"./","packageDependencies":[["app","workspace:."],["scales","virtual:1#npm:1.0.0"],["units","npm:1.0.0"]],"linkType":"SOFT"}]]],["scales",[["virtual:1#npm:1.0.0",{"packageLocation":"./.yarn/__virtual__/scales-virtual-1/0/cache/scales-npm-1.0.0.zip/node_modules/scales/","packageDependencies":[["@kirana-style/core",null],["scales","virtual:1#npm:1.0.0"]],"packagePeers":["@kirana-style/core"],"linkType":"HARD"}]]],["units",[["npm:1.0.0",{"packageLocation":"./.yarn/unplugged/units-npm-1.0.0/node_modules/units/","packageDependencies":[["units","npm:1.0.0"]],"linkType":"HARD"}]]]]"#;
    let manifest = format!(
        "#!/usr/bin/env node\n/* eslint-disable */\n\"use strict\";\n\nconst RAW_RUNTIME_STATE =\n'{{\"dependencyTreeRoots\":[{{\"name\":\"app\",\"reference\":\"workspace:.\"}}],\"enableTopLevelFallback\":true,\"ignorePatternData\":null,\"fallbackExclusionList\":[[\"app\",[\"workspace:.\"]]],\"fallbackPool\":[],\"packageRegistryData\":{registry}}}';\n"
    );
    let input = "import { css } from \"@kirana-style/core\"\nimport { breakpoint, space } from \"scales\"\nimport { hairline } from \"units\"\nexport const box = css({ padding: { base: space[2], [breakpoint.md]: space[4] }, borderWidth: hairline })\n";
    let (root, project) = temp_project(&[
        ("package.json", "{\"name\":\"app\",\"dependencies\":{\"scales\":\"1.0.0\",\"units\":\"1.0.0\"}}"),
        (".pnp.cjs", &manifest),
        (
            ".yarn/unplugged/units-npm-1.0.0/node_modules/units/package.json",
            "{\"name\":\"units\",\"main\":\"index.js\",\"dependencies\":{\"@kirana-style/core\":\"*\"}}",
        ),
        (".yarn/unplugged/units-npm-1.0.0/node_modules/units/index.js", "export const hairline = \"1px\"\n"),
        ("src/box.ts", input),
    ]);
    fs::create_dir_all(root.join(".yarn/cache")).unwrap();
    fs::write(
        root.join(".yarn/cache/scales-npm-1.0.0.zip"),
        zip(&[
            ("node_modules/scales/package.json", "{\"name\":\"scales\",\"main\":\"index.js\",\"peerDependencies\":{\"@kirana-style/core\":\"*\"}}"),
            (
                "node_modules/scales/index.js",
                "import { media } from \"@kirana-style/core\"\nexport const space = { 2: \"0.5rem\", 4: \"1rem\" }\nexport const breakpoint = { md: media(\"(width >= 48rem)\") }\n",
            ),
        ]),
    )
    .unwrap();
    let box_path = root.join("src/box.ts");
    let virtual_index =
        root.join(".yarn/__virtual__/scales-virtual-1/0/cache/scales-npm-1.0.0.zip/node_modules/scales/index.js");
    // A session that reads a path inside an archive before it has resolved anything still reads it
    // through the archive.
    let config = |root: &Path| format!(r#"{{"root":{:?}}}"#, root.to_string_lossy());
    let fresh = Project::new(&config(&root), Arc::new(OsFs)).unwrap();
    let built = fresh.build(std::slice::from_ref(&virtual_index));
    assert!(built[0].1.is_ok(), "{:?}", built[0].1);
    // A root below the manifest's folder finds it, past a `node_modules` that tools write their caches
    // in under Plug'n'Play too.
    fs::create_dir_all(root.join("src/node_modules/.cache")).unwrap();
    let nested = Project::new(&config(&root.join("src")), Arc::new(OsFs)).unwrap();
    assert_eq!(nested.resolve(&box_path, "scales").as_deref(), Some(virtual_index.as_path()));
    let scales = project.resolve(&box_path, "scales").unwrap();
    assert!(
        scales
            .ends_with(".yarn/__virtual__/scales-virtual-1/0/cache/scales-npm-1.0.0.zip/node_modules/scales/index.js"),
        "{}",
        scales.display()
    );
    let result = project.transform(&box_path, input);
    assert_eq!(result.diagnostics, Vec::new());
    let sheet = project.stylesheet(false);
    for rule in ["padding: 0.5rem", "@media (width >= 48rem)", "padding: 1rem", "border-width: 1px"] {
        assert!(sheet.contains(rule), "{rule} in {sheet}");
    }
    fs::remove_dir_all(root).unwrap();
}

/// A tsconfig whose `extends` cannot be found (SvelteKit's `$app/tsconfig` under Plug'n'Play, where
/// `$app` is no dependency) fails no relative import: imports resolve without it, and one only its
/// `paths` could have mapped says why it fails.
#[test]
fn imports_resolve_past_a_tsconfig_that_cannot_be_loaded() {
    let input = "import { css } from \"@kirana-style/core\"\nimport { red } from \"./tokens\"\nimport { blue } from \"$lib/tokens\"\nexport const box = css({ color: red, borderColor: blue })\n";
    let (root, project) = temp_project(&[
        ("package.json", "{\"name\":\"app\"}"),
        ("tsconfig.json", "{ \"extends\": \"$app/tsconfig\" }"),
        ("src/tokens.ts", "export const red = \"rgb(255, 0, 0)\"\n"),
        ("src/box.ts", input),
    ]);
    let box_path = root.join("src/box.ts");
    let result = project.transform(&box_path, input);
    let unresolved: Vec<_> =
        result.diagnostics.iter().filter(|d| d.code == Code::UnresolvedImport).map(|d| d.message.clone()).collect();
    assert_eq!(unresolved.len(), 1, "{unresolved:?}");
    assert_eq!(
        unresolved[0],
        "`blue` depends on \"$lib/tokens\" from src/box.ts (tsconfig.json extends \"$app/tsconfig\", which cannot be found, so its paths are not read), which cannot be resolved, so it compiles as a runtime value"
    );
    assert!(project.stylesheet(false).contains("color: rgb(255, 0, 0)"));
    fs::remove_dir_all(root).unwrap();
    // Two tsconfigs that extend each other, one that is not JSON, one that references itself.
    for (files, expected) in [
        (
            vec![
                ("tsconfig.json", "{ \"extends\": \"./base.json\" }"),
                ("base.json", "{ \"extends\": \"./tsconfig.json\" }"),
            ],
            "tsconfig.json extends itself, \"tsconfig.json\" -> \"base.json\" -> \"tsconfig.json\"",
        ),
        (vec![("tsconfig.json", "{ \"compilerOptions\": ")], "tsconfig.json cannot be read as JSON"),
        (
            vec![("tsconfig.json", "{ \"references\": [{ \"path\": \"./tsconfig.json\" }] }")],
            "tsconfig.json lists itself in its references",
        ),
    ] {
        let (root, project) = temp_project(
            &[files, vec![("src/tokens.ts", "export const red = \"rgb(255, 0, 0)\"\n"), ("src/box.ts", input)]]
                .concat(),
        );
        let result = project.transform(&root.join("src/box.ts"), input);
        let unresolved: Vec<_> =
            result.diagnostics.iter().filter(|d| d.code == Code::UnresolvedImport).map(|d| d.message.clone()).collect();
        assert_eq!(unresolved.len(), 1, "{unresolved:?}");
        assert!(unresolved[0].contains(expected), "{}", unresolved[0]);
        fs::remove_dir_all(root).unwrap();
    }
}

/// An import that resolves without the importer's tsconfig, which cannot be loaded, finds a file
/// that appears later, as every other import does: both resolvers forget what they saw.
#[test]
fn an_import_past_an_unread_tsconfig_finds_a_file_that_appears() {
    let input = "import { css } from \"@kirana-style/core\"\nimport { red } from \"./tokens\"\nexport const box = css({ color: red })\n";
    let (root, project) = temp_project(&[
        ("package.json", "{\"name\":\"app\"}"),
        ("tsconfig.json", "{ \"compilerOptions\": "),
        ("src/box.ts", input),
    ]);
    let box_path = root.join("src/box.ts");
    let unresolved = || {
        let result = project.transform(&box_path, input);
        result.diagnostics.iter().filter(|d| d.code == Code::UnresolvedImport).count()
    };
    assert_eq!(unresolved(), 1);
    let tokens = root.join("src/tokens.ts");
    fs::write(&tokens, "export const red = \"rgb(255, 0, 0)\"\n").unwrap();
    assert_eq!(project.invalidate(&tokens), std::slice::from_ref(&box_path));
    assert_eq!(unresolved(), 0);
    assert!(project.stylesheet(false).contains("color: rgb(255, 0, 0)"));
    fs::remove_dir_all(root).unwrap();
}

/// A spread of a state from `states.ts`, which re-exports it from `kirana.ts`.
const SEPARATOR: &str = "import { css } from \"@kirana-style/core\"\nimport { orientation } from \"./states\"\nexport const separator = css({ width: { base: \"1px\", ...{ [orientation.vertical]: \"100%\" } } })\n";
const STATES: &str =
    "export type Keys = string\nexport const side = \"[data-side]\"\nexport { orientation } from \"./kirana\"\n";

/// Whether the separator compiles statically after `kirana.ts` was compiled first, and what
/// compiling `kirana.ts` reported.
fn separator_after_kirana(kirana: &str) -> (bool, Vec<Code>) {
    let (root, project) = temp_project(&[
        ("package.json", "{\"name\":\"app\"}"),
        ("kirana.ts", kirana),
        ("states.ts", STATES),
        ("separator.ts", SEPARATOR),
    ]);
    let kirana_codes = project
        .transform(&root.join("kirana.ts"), kirana)
        .diagnostics
        .iter()
        .map(|diagnostic| diagnostic.code)
        .collect();
    let separator = project.transform(&root.join("separator.ts"), SEPARATOR);
    let spread = separator.diagnostics.iter().any(|diagnostic| diagnostic.code == Code::DynamicSpread);
    fs::remove_dir_all(root).unwrap();
    (!spread, kirana_codes)
}

/// A type-only import erases at runtime, so it closes no cycle: compiling the module that has it
/// first, which reads the type in an annotation, leaves every other module's values whole.
#[test]
fn a_type_only_import_closes_no_cycle() {
    for import in ["import type { Keys } from \"./states\"", "import { type Keys } from \"./states\""] {
        let kirana = format!(
            "{import}\nimport {{ css }} from \"@kirana-style/core\"\nexport const orientation = {{ vertical: '[data-orientation=\"vertical\"]' }} as const satisfies Record<string, Keys>\nexport const line = css({{ width: \"1px\" }})\n"
        );
        assert_eq!(separator_after_kirana(&kirana), (true, vec![]));
    }
}

/// A module whose exports a cycle cut short, evaluated from inside that cycle, is not cached:
/// starting from the separator, the states are whole, whichever module was compiled before it.
#[test]
fn exports_a_cycle_cut_short_are_not_cached() {
    let kirana = "import { css } from \"@kirana-style/core\"\nimport { side } from \"./states\"\nexport const orientation = { vertical: '[data-orientation=\"vertical\"]' }\nexport const sided = css({ width: { base: \"1px\", [side]: \"2px\" } })\n";
    assert_eq!(separator_after_kirana(kirana), (true, vec![]));
}

/// A component imported from the module being compiled names that module, still being evaluated:
/// a cycle of one, said once, and what the component forwards `sx` to is not known.
#[test]
fn a_component_imported_from_its_own_module() {
    let card = "import { css } from \"@kirana-style/core\"\nimport { Card as Same } from \"./card\"\nexport function Card(props) { return <div {...props} /> }\nexport const page = <Same sx={css({ color: \"red\" })} />\n";
    let (root, project) = temp_project(&[("package.json", "{\"name\":\"app\"}"), ("card.tsx", card)]);
    let codes: Vec<Code> =
        project.transform(&root.join("card.tsx"), card).diagnostics.iter().map(|diagnostic| diagnostic.code).collect();
    // `Same` closes the cycle, but it names a component: no style reads it.
    assert_eq!(codes, []);
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn parallel_builds_are_deterministic() {
    let files: Vec<(String, String)> = (0..24)
        .map(|index| {
            (format!("src/m{index}.tsx"), format!("import {{ css }} from \"@kirana-style/core\"\nexport const s = css({{ width: \"{index}px\", color: {{ \":hover\": \"red\" }} }})\n"))
        })
        .collect();
    let borrowed: Vec<(&str, &str)> = files.iter().map(|(a, b)| (a.as_str(), b.as_str())).collect();
    let (root, project) = temp_project(&borrowed);
    let mut paths: Vec<PathBuf> = files.iter().map(|(name, _)| root.join(name)).collect();
    paths.push(root.join("missing.tsx"));
    paths.push(root.join("src/m0.tsx"));
    let results = project.build(&paths);
    assert_eq!(results.len(), 25);
    assert!(results.iter().any(|(_, result)| result.is_err()));
    let first = project.stylesheet(true);
    let (_, again) = temp_project(&borrowed);
    let pool = rayon::ThreadPoolBuilder::new().num_threads(1).build().unwrap();
    pool.install(|| again.build(&paths));
    assert_eq!(first, again.stylesheet(true));
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn a_batch_of_transforms_matches_the_transforms_one_at_a_time() {
    let files: Vec<(String, String)> = (0..12)
        .map(|index| {
            (format!("src/b{index}.tsx"), format!("import {{ css }} from \"@kirana-style/core\"\nexport const s = css({{ height: \"{index}px\", color: {{ \":focus\": \"blue\" }} }})\n"))
        })
        .collect();
    let borrowed: Vec<(&str, &str)> = files.iter().map(|(a, b)| (a.as_str(), b.as_str())).collect();
    let (root, project) = temp_project(&borrowed);
    let paths: Vec<PathBuf> = files.iter().map(|(name, _)| root.join(name)).collect();
    let modules: Vec<(&Path, &str)> =
        paths.iter().zip(&files).map(|(path, (_, source))| (path.as_path(), source.as_str())).collect();
    // In parallel, and serially: the results come back in the modules' order either way.
    let (_, serial) = temp_project(&borrowed);
    serial.compile_serially();
    let parallel = project.transform_many(&modules, false);
    let one_by_one = serial.transform_many(&modules, false);
    assert_eq!(parallel.len(), 12);
    for (index, (result, expected)) in parallel.iter().zip(&one_by_one).enumerate() {
        assert_eq!(result.code, expected.code, "module {index}");
        assert_eq!(result.map, None);
    }
    let distinct: std::collections::HashSet<_> = parallel.iter().map(|result| result.code.clone().unwrap()).collect();
    assert_eq!(distinct.len(), 12);
    assert_eq!(project.stylesheet(true), serial.stylesheet(true));
    // The same as asking for each module alone, source maps included.
    let (_, alone) = temp_project(&borrowed);
    let (_, together) = temp_project(&borrowed);
    let expected: Vec<_> = modules.iter().map(|(path, source)| alone.transform(path, source)).collect();
    let results = together.transform_many(&modules, true);
    for (result, expected) in results.iter().zip(&expected) {
        assert_eq!((&result.code, &result.map), (&expected.code, &expected.map));
    }
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn packages_without_manifest_and_memory_file_systems() {
    let memory = MemoryFs::new();
    memory.write("/app/input.ts", "import { css, relation } from \"@kirana-style/core\"\nexport const r = relation(\"x\")\nexport const s = css({ color: \"red\" })\n");
    let project = Project::new(r#"{"root":"/app"}"#, Arc::new(memory)).unwrap();
    let source = "import { css, relation } from \"@kirana-style/core\"\nexport const r = relation(\"x\")\nexport const s = css({ color: \"red\" })\n";
    let result = project.transform(Path::new("/app/input.ts"), source);
    assert!(result.code.unwrap().contains("\"name\": \"x\""));
    assert_eq!(project.display_name(Path::new("/elsewhere/file.ts")), "../elsewhere/file.ts");
    assert_eq!(project.path_of("../elsewhere/file.ts"), Path::new("/elsewhere/file.ts"));
    assert_eq!(project.path_of("input.ts"), Path::new("/app/input.ts"));
    assert!(Project::new("{\"names\":{\"prefix\":\"\"}}", Arc::new(OsFs)).is_err());
}

/// A file outside the root, in another package of the workspace, is named from the root wherever a
/// diagnostic names it, as its file or in its message: no report carries the folders above the
/// project. Its tokens are not the project's own, so `analyze` does not count them unused.
#[test]
fn files_outside_the_root_are_named_from_it() {
    let (workspace, _) = temp_project(&[
        ("app/package.json", "{\"name\":\"app\"}"),
        ("app/tsconfig.json", "{ \"extends\": \"../base.json\" }"),
        ("base.json", "{ \"compilerOptions\": "),
        (
            "app/tokens.ts",
            "import { defineTokens } from \"@kirana-style/core\"\nexport const theme = defineTokens(\"theme\", { ink: { value: \"black\", variable: true }, spare: { value: \"red\", variable: true } })\n",
        ),
        (
            "app/menu.tsx",
            "import { css } from \"@kirana-style/core\"\nimport { theme } from \"./tokens\"\nimport { theme as shared, space } from \"../lib/tokens\"\nimport { gap } from \"../lib/gap\"\nimport { menu } from \"../lib/markers\"\nimport { blue } from \"$lib/tokens\"\nconst box = css({ color: theme.ink, background: shared.paper, padding: space.x, margin: gap.y, borderColor: blue })\nexport const Menu = () => <div sx={[menu.anchor, box]} />\n",
        ),
        ("lib/package.json", "{\"name\":\"@acme/lib\"}"),
        (
            "lib/tokens.ts",
            "import { defineTokens } from \"@kirana-style/core\"\nexport const theme = defineTokens(\"theme\", { paper: { value: \"white\", variable: true }, unread: { value: \"red\", variable: true } })\nexport const space = defineTokens(\"space\", { x: \"1rem\" })\n",
        ),
        (
            "lib/gap.ts",
            "import { defineTokens } from \"@kirana-style/core\"\nexport const gap = defineTokens(\"space\", { y: \"2rem\" })\n",
        ),
        ("lib/markers.ts", "import { relation } from \"@kirana-style/core\"\nexport const menu = relation(\"menu\")\n"),
    ]);
    let canonical = fs::canonicalize(&workspace).unwrap();
    let app = canonical.join("app");
    let config = format!(r#"{{"root":{:?}}}"#, app.to_string_lossy());
    let project = Project::new(&config, Arc::new(OsFs)).unwrap();
    let (mut diagnostics, _) = project.compile_paths(std::slice::from_ref(&app));
    diagnostics.extend(project.diagnostics());
    let named = |code: Code| diagnostics.iter().find(|diagnostic| diagnostic.code == code).unwrap();
    // The relation's own module, with the span of its declaration read through the named file.
    let unused = named(Code::RelationUnused);
    assert_eq!(unused.file, "../lib/markers.ts");
    assert_ne!(unused.span, kirana_diagnostics::Span::default());
    assert_eq!(project.path_of(&unused.file), canonical.join("lib/markers.ts"));
    assert!(named(Code::TokenNamespaceShared).message.contains("\"@acme/lib\" in ../lib/"), "{diagnostics:?}");
    assert!(named(Code::TokenNamespaceCollision).message.contains("is also declared in ../lib/"), "{diagnostics:?}");
    assert!(
        named(Code::UnresolvedImport)
            .message
            .contains("(../base.json cannot be read as JSON, so its paths are not read)"),
        "{diagnostics:?}"
    );
    let text = serde_json::to_string(&diagnostics).unwrap();
    assert!(!text.contains(&*canonical.to_string_lossy()), "{text}");
    let unread: Vec<String> =
        project.analyze(&diagnostics).unused_tokens.into_iter().map(|token| token.identity).collect();
    assert_eq!(unread, ["theme.spare"]);
    fs::remove_dir_all(workspace).unwrap();
}

#[test]
fn traces_explain_every_ladder_step() {
    let source = r#"import { css, firstThatWorks, select } from "@kirana-style/core"
export const box = css({
  width: {
    base: "1px",
    ":hover": "2px",
    "[data-b]": "3px",
    "[data-a]": "4px",
    "@media (min-width: 10rem)": "5px",
    "@media (min-width: 20rem)": { ":hover": "6px" },
    "@media (min-width: 30rem)": { ":hover": "7px" },
  },
  [select.descendant("svg")]: { width: "8px" },
})
export const pad = [css({ padding: "1px" }), css({ paddingTop: "2px" })]
export const border = [css({ border: "red" }), css({ borderColor: "blue" })]
export const tall = css({ minHeight: firstThatWorks("100dvh", "100vh") })
"#;
    let (root, project) = temp_project(&[("input.ts", source)]);
    let path = root.join("input.ts");
    project.transform(&path, source);
    let lines = project.trace(&path, source, 3, "width");
    let reasons: Vec<&str> = lines.iter().map(|line| line.reason.as_str()).collect();
    assert_eq!(lines[0].value, "7px");
    assert!(reasons.iter().any(|reason| reason.starts_with("step 2")), "{reasons:?}");
    assert!(reasons.iter().any(|reason| reason.starts_with("step 3")), "{reasons:?}");
    assert!(reasons.iter().any(|reason| reason.starts_with("step 4")), "{reasons:?}");
    assert!(reasons.iter().any(|reason| reason.starts_with("step 6")), "{reasons:?}");
    assert!(reasons.iter().any(|reason| reason.starts_with("step 1")), "{reasons:?}");
    assert_eq!(lines.last().unwrap().layer, "kirana.contextual");
    assert_eq!(lines.last().unwrap().reason, "");
    assert!(lines.iter().any(|line| line.condition_text == "base" && line.conditions.is_empty()));
    let padding = project.trace(&path, source, 14, "padding-top");
    assert_eq!((padding[0].value.as_str(), padding[0].reason.as_str()), ("2px", "step 5 (set 1 longhand < 4)"));
    let border = project.trace(&path, source, 15, "border-top-color");
    assert_eq!((border[0].value.as_str(), border[0].reason.as_str()), ("blue", "step 5 (set 4 longhands < 12)"));
    let tall = project.trace(&path, source, 16, "min-height");
    assert_eq!(tall[0].value, "firstThatWorks(100dvh, 100vh)");
    assert!(project.trace(&path, source, 99, "width").is_empty());
    assert!(project.trace(&root.join("other.ts"), source, 3, "width").is_empty());
    fs::remove_dir_all(root).unwrap();
}

/// On a recipe's line, two parts of one slot that set the same entry are ordered by the merge, the
/// later part first, and each names its part.
#[test]
fn a_recipe_trace_orders_merged_parts() {
    let source = "import { recipe } from \"@kirana-style/core\"\nexport const chip = recipe({ base: { width: \"1rem\" }, variants: { size: { sm: { width: \"2rem\" } } } })\n";
    let (root, project) = temp_project(&[("package.json", "{\"name\":\"app\"}"), ("chip.ts", source)]);
    let path = root.join("chip.ts");
    project.transform(&path, source);
    let lines = project.trace(&path, source, 2, "width");
    let shown: Vec<(String, String, Option<u8>)> =
        lines.iter().map(|line| (line.value.clone(), line.context(), line.step)).collect();
    assert_eq!(
        shown,
        [
            ("2rem".to_owned(), "base [size: sm]".to_owned(), Some(0)),
            ("1rem".to_owned(), "base [base]".to_owned(), None)
        ]
    );
    assert_eq!(lines[0].reason, "merge (size: sm replaces base)");
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn project_diagnostics_catch_collisions_and_levels() {
    let source = "import { css } from \"@kirana-style/core\"\nexport const a = css({ color: \"red\" })\n";
    let (root, project) = temp_project(&[("input.ts", source)]);
    project.transform(&root.join("input.ts"), source);
    project.debug_force_collision(&root.join("input.ts"));
    let codes: Vec<Code> = project.diagnostics().iter().map(|diagnostic| diagnostic.code).collect();
    // Two atoms with one class, two keys with one segment, two definitions with one name: the
    // second is reported each time it is met, though it is the same definition.
    assert_eq!(codes.iter().filter(|code| **code == Code::ClassNameCollision).count(), 4, "{codes:?}");
    fs::remove_dir_all(root).unwrap();
}

/// The project check reads its modules in `Path`'s order, component by component: a relation read
/// in several modules is reported where the first reads it, `a/b.ts` before `a b/x.ts` and
/// `a-b.ts`, though `/` is a later byte than ` ` and `-`.
#[test]
fn project_diagnostics_read_the_modules_in_path_order() {
    let marker = "import { relation } from \"@kirana-style/core\"\nexport const menu = relation(\"menu\")\n";
    let reader = |up: &str| {
        format!(
            "import {{ css }} from \"@kirana-style/core\"\nimport {{ menu }} from \"{up}marker\"\nexport const x = css({{ color: {{ [menu.within(\":hover\")]: \"red\" }} }})\n"
        )
    };
    let (nested, flat) = (reader("../"), reader("./"));
    let files = [("a b/x.ts", nested.as_str()), ("a-b.ts", flat.as_str()), ("a/b.ts", nested.as_str())];
    let (root, project) = temp_project(&[&[("marker.ts", marker)][..], &files].concat());
    for (name, source) in [("marker.ts", marker)].into_iter().chain(files) {
        project.transform(&root.join(name), source);
    }
    let unanchored: Vec<String> = project
        .diagnostics()
        .into_iter()
        .filter(|diagnostic| diagnostic.code == Code::RelationWithoutAnchor)
        .map(|diagnostic| diagnostic.file)
        .collect();
    assert_eq!(unanchored, ["a/b.ts"]);
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn shared_importers_atoms_and_themes_are_counted_once() {
    let theme = "import { defineTheme, defineTokens } from \"@kirana-style/core\"\nexport const colors = defineTokens(\"colors\", { ink: \"black\" }, { variable: true })\nexport const brand = defineTheme(colors, { ink: \"navy\" })\n";
    let module = |name: &str| {
        format!(
            "import {{ css }} from \"@kirana-style/core\"\nimport {{ brand }} from \"./theme\"\nexport const {name} = css({{ color: \"red\", paddingTop: null }})\nexport const {name}Again = css({{ paddingTop: null }})\nexport const {name}Element = <div sx={{[{name}, brand]}} />\n"
        )
    };
    let input = "import { cx } from \"@kirana-style/core\"\nimport { a } from \"./a\"\nimport { b } from \"./b\"\nexport const both = cx(a, b)\n";
    let (a, b) = (module("a"), module("b"));
    let (root, project) = temp_project(&[("theme.ts", theme), ("a.tsx", &a), ("b.tsx", &b), ("input.ts", input)]);
    for (name, source) in [("theme.ts", theme), ("a.tsx", a.as_str()), ("b.tsx", b.as_str()), ("input.ts", input)] {
        assert!(project.transform(&root.join(name), source).code.is_some());
    }
    // Two modules with the same atom and theme: no collision, one theme rule.
    let codes: Vec<Code> = project.diagnostics().iter().map(|diagnostic| diagnostic.code).collect();
    assert!(!codes.contains(&Code::ClassNameCollision), "{codes:?}");
    let stylesheet = project.stylesheet(false);
    assert_eq!(stylesheet.matches("navy").count(), 1, "{stylesheet}");
    // `theme.ts` reaches `input.ts` through both `a.tsx` and `b.tsx`.
    let mut affected = project.invalidate(&root.join("theme.ts"));
    affected.sort();
    assert_eq!(affected, [root.join("a.tsx"), root.join("b.tsx"), root.join("input.ts")]);
    fs::remove_dir_all(root).unwrap();
}

/// A module that names Kirana only through a relation's anchor applies it: a Svelte part's script
/// whose template writes `<ToggleRoot class={className} sx={[toggleScope.anchor, …]}>` is compiled
/// with the anchor appended and nothing else that names Kirana, and the prefilter passes it.
#[test]
fn a_module_that_names_only_a_relations_anchor_applies_it() {
    let scope = "import { css, relation } from \"@kirana-style/core\"\nexport const toggleScope = relation(\"toggle\")\nexport const icon = css({ fill: { base: \"none\", [toggleScope.within(\"[aria-pressed]\")]: \"red\" } })\n";
    let part = "import { toggleScope } from \"./scope\"\nlet { class: className } = $props()\n/* kirana: the template's anchors */\n;() => [toggleScope.anchor];\n";
    let (root, project) = temp_project(&[("scope.ts", scope), ("Toggle.svelte.instance.ts", part)]);
    let unanchored = |project: &Project| {
        project.diagnostics().iter().filter(|diagnostic| diagnostic.code == Code::RelationWithoutAnchor).count()
    };
    project.transform(&root.join("scope.ts"), scope);
    assert_eq!(unanchored(&project), 1);
    project.transform(&root.join("Toggle.svelte.instance.ts"), part);
    assert_eq!(unanchored(&project), 0);
    fs::remove_dir_all(root).unwrap();
}

/// A module that names Kirana only through a relation's read is compiled, whichever read it is: the
/// compiled relation has no methods, so the call would throw as the module loads.
#[test]
fn a_module_that_holds_only_a_relations_read_is_compiled() {
    let scope = "import { relation } from \"@kirana-style/core\"\nexport const card = relation(\"card\")\n";
    for read in ["within", "parent", "after", "before", "nearest"] {
        let keys = format!("import {{ card }} from \"./scope\"\nexport const hovered = card.{read}(\":hover\")\n");
        let (root, project) = temp_project(&[("scope.ts", scope), ("keys.ts", &keys)]);
        let code = project.transform(&root.join("keys.ts"), &keys).code.unwrap_or_default();
        assert!(code.contains("hovered = \"") && !code.contains(&format!(".{read}(")), "{read}: {code}");
        fs::remove_dir_all(root).unwrap();
    }
}

#[test]
fn unreadable_and_missing_components_forward_nothing() {
    let input = "import { css } from \"@kirana-style/core\"\nimport Logo from \"./logo.png\"\nimport { Missing } from \"./missing\"\nconst s = css({ color: \"red\" })\nexport const a = <Logo sx={s} />\nexport const b = <Missing sx={s} />\n";
    let (root, project) = temp_project(&[("input.tsx", input)]);
    fs::write(root.join("logo.png"), [0xff, 0xfe, 0x00]).unwrap();
    let result = project.transform(&root.join("input.tsx"), input);
    assert!(result.code.is_some());
    let codes: Vec<Code> = result.diagnostics.iter().map(|diagnostic| diagnostic.code).collect();
    assert!(!codes.contains(&Code::SxOnExternalComponent), "{codes:?}");
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn an_edited_or_removed_module_forgets_its_declarations() {
    let relation = "import { relation } from \"@kirana-style/core\"\nexport const card = relation(\"card\")\n";
    let tokens = "import { defineTokens } from \"@kirana-style/core\"\nexport const t = defineTokens(\"shared\", { x: { value: \"1px\", variable: true } })\n";
    let (root, project) = temp_project(&[
        ("package.json", "{\"name\":\"forget\"}"),
        ("a.ts", relation),
        ("b.ts", relation),
        ("c.ts", tokens),
        ("d.ts", tokens),
        (
            "input.tsx",
            "import { css } from \"@kirana-style/core\"\nimport { card } from \"./a\"\nimport { card as other } from \"./b\"\nimport { t } from \"./c\"\nimport { t as u } from \"./d\"\nexport const box = css({ width: t.x, height: u.x, color: { [other.within(\":hover\")]: \"red\" } })\nexport const C = () => <div sx={card.anchor} />\n",
        ),
    ]);
    let codes = |project: &Project| project.diagnostics().iter().map(|d| d.code).collect::<Vec<_>>();
    let input = root.join("input.tsx");
    project.transform(&input, &fs::read_to_string(&input).unwrap());
    let found = codes(&project);
    assert!(found.contains(&Code::RelationNameCollision) && found.contains(&Code::TokenNamespaceCollision));
    // b.ts renames its relation and d.ts its namespace: the session must not keep the old ones.
    fs::write(root.join("b.ts"), relation.replace("\"card\"", "\"other\"")).unwrap();
    fs::write(root.join("d.ts"), tokens.replace("\"shared\"", "\"own\"")).unwrap();
    project.invalidate(&root.join("b.ts"));
    project.invalidate(&root.join("d.ts"));
    project.transform(&input, &fs::read_to_string(&input).unwrap());
    let found = codes(&project);
    assert!(
        !found.contains(&Code::RelationNameCollision) && !found.contains(&Code::TokenNamespaceCollision),
        "{found:?}"
    );
    // Removing a transformed module drops what it declared too.
    assert!(project.remove(&input));
    fs::remove_dir_all(root).unwrap();
}

/// One group name in two packages is not a collision, since identities carry the package, but it is
/// pointed out, and `export` names each token's package.
#[test]
fn a_group_name_two_packages_share_is_pointed_out() {
    let tokens = "import { defineTokens } from \"@kirana-style/core\"\nexport const theme = defineTokens(\"theme\", { background: { value: \"white\", variable: true } })\n";
    let (root, project) = temp_project(&[
        ("package.json", "{\"name\":\"app\"}"),
        ("tokens.ts", tokens),
        ("registry/package.json", "{\"name\":\"@workspace/registry\"}"),
        ("registry/tokens.ts", tokens),
        (
            "input.ts",
            "import { css } from \"@kirana-style/core\"\nimport { theme } from \"./tokens\"\nimport { theme as other } from \"./registry/tokens\"\nexport const box = css({ color: theme.background, background: other.background })\n",
        ),
    ]);
    let input = root.join("input.ts");
    project.transform(&input, &fs::read_to_string(&input).unwrap());
    let shared: Vec<String> = project
        .diagnostics()
        .iter()
        .filter(|diagnostic| diagnostic.code == Code::TokenNamespaceShared)
        .map(|diagnostic| diagnostic.message.clone())
        .collect();
    assert_eq!(shared.len(), 1, "{shared:?}");
    assert!(shared[0].contains("\"theme\" is also declared by \"@workspace/registry\""), "{shared:?}");
    assert!(!project.diagnostics().iter().any(|diagnostic| diagnostic.code == Code::TokenNamespaceCollision));
    let design = project.design_system(std::slice::from_ref(&root));
    let packages: Vec<(&str, &str)> =
        design.tokens.iter().map(|token| (token.package.as_str(), token.identity.as_str())).collect();
    assert_eq!(packages, [("@workspace/registry", "theme.background"), ("app", "theme.background")]);
    fs::remove_dir_all(root).unwrap();
}

/// A token's values under a condition on the root (`when`, KRN-TOK-013) are listed with it in the
/// export, in the order written: the condition as CSS reads it, the value, and its halves when it
/// has them. A token no condition names has none.
#[test]
fn the_export_lists_a_tokens_values_under_a_condition() {
    let (root, project) = temp_project(&[
        ("package.json", "{\"name\":\"app\"}"),
        (
            "tokens.ts",
            r#"import { defineTokens } from "@kirana-style/core"
export const theme = defineTokens(
  "theme",
  { primary: "navy", gap: "1rem", plain: "red" },
  {
    variable: true,
    when: {
      '[data-theme="blue"]': { primary: "light-dark(blue, lightblue)", gap: { light: "2rem", dark: "3rem" } },
      "@media (min-width: 48rem)": { gap: "4rem" },
    },
  }
)
"#,
        ),
    ]);
    project.compile_paths(std::slice::from_ref(&root));
    let design = project.design_system(std::slice::from_ref(&root));
    let when = |identity: &str| {
        let token = design.tokens.iter().find(|token| token.identity == identity).unwrap();
        token
            .when
            .iter()
            .map(|when| (when.condition.clone(), when.value.clone(), when.light.clone(), when.dark.clone()))
            .collect::<Vec<_>>()
    };
    let blue = r#"[data-theme="blue"]"#.to_owned();
    assert_eq!(
        when("theme.primary"),
        [(
            blue.clone(),
            "light-dark(blue, lightblue)".to_owned(),
            Some("blue".to_owned()),
            Some("lightblue".to_owned())
        )]
    );
    assert_eq!(
        when("theme.gap"),
        [
            (blue, "2rem 3rem".to_owned(), Some("2rem".to_owned()), Some("3rem".to_owned())),
            ("@media (width >= 48rem)".to_owned(), "4rem".to_owned(), None, None),
        ]
    );
    assert!(when("theme.plain").is_empty());
    let (json, _) = project.export(std::slice::from_ref(&root), false);
    assert_eq!(json.to_string().matches("\"when\"").count(), 2, "{json}");
    fs::remove_dir_all(root).unwrap();
}

/// A preset's module declares every scale; a project that imports its `space`, through a barrel and
/// a module of its own that re-exports it, reads its own `radius`, never the preset's. Only groups in
/// use count: the info comes back once a module reads the preset's `radius` too, by name,
/// through a namespace import or a default export holding it, and goes with that module.
#[test]
fn a_group_name_only_one_package_reads_is_not_pointed_out() {
    let core = "import { defineTokens } from \"@kirana-style/core\"\n";
    let (root, project) = temp_project(&[
        ("package.json", "{\"name\":\"app\"}"),
        (
            "tokens.ts",
            &format!(
                "{core}export const radius = defineTokens(\"radius\", {{ lg: {{ value: \"0.5rem\", variable: true }} }})\n"
            ),
        ),
        ("scales.ts", "export { space } from \"./preset/index\"\n"),
        ("preset/package.json", "{\"name\":\"@scope/preset\"}"),
        (
            "preset/scales.ts",
            &format!(
                "{core}export const space = defineTokens(\"space\", {{ x: \"1rem\" }})\nexport const radius = defineTokens(\"radius\", {{ lg: \"8px\" }})\n"
            ),
        ),
        ("preset/index.ts", "export { radius, space } from \"./scales\"\n"),
        ("preset/list.ts", "import { radius } from \"./scales\"\nexport default [radius]\n"),
        (
            "input.ts",
            "import { css } from \"@kirana-style/core\"\nimport { radius } from \"./tokens\"\nimport { space } from \"./scales\"\nexport const box = css({ borderRadius: radius.lg, padding: space.x })\n",
        ),
        (
            "named.ts",
            "import { css } from \"@kirana-style/core\"\nimport { radius } from \"./preset/index\"\nexport const named = css({ borderRadius: radius.lg })\n",
        ),
        (
            "namespace.ts",
            "import { css } from \"@kirana-style/core\"\nimport * as preset from \"./preset/index\"\nexport const all = css({ borderRadius: preset.radius.lg })\n",
        ),
        (
            "default.ts",
            "import { css } from \"@kirana-style/core\"\nimport list from \"./preset/list\"\nexport const first = css({ borderRadius: list[0].lg })\n",
        ),
    ]);
    let shared = |project: &Project| {
        project
            .diagnostics()
            .iter()
            .filter(|diagnostic| diagnostic.code == Code::TokenNamespaceShared)
            .map(|diagnostic| (diagnostic.file.clone(), diagnostic.message.clone()))
            .collect::<Vec<_>>()
    };
    let input = root.join("input.ts");
    project.transform(&input, &fs::read_to_string(&input).unwrap());
    assert_eq!(shared(&project), []);
    for name in ["named.ts", "namespace.ts", "default.ts"] {
        let path = root.join(name);
        project.transform(&path, &fs::read_to_string(&path).unwrap());
        let found = shared(&project);
        assert_eq!(found.len(), 1, "{name}: {found:?}");
        assert_eq!(found[0].0, "tokens.ts", "{name}: {found:?}");
        assert!(found[0].1.contains("\"radius\" is also declared by \"@scope/preset\""), "{name}: {found:?}");
        assert!(project.remove(&path));
        assert_eq!(shared(&project), [], "{name}");
    }
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn dense_names_cover_the_build_and_keep_their_codes() {
    // A shorthand that a later override unfolds (D-045), conditions, a bridged value (one under a
    // condition too, whose variable names the condition's hash inside the rule's value), and a
    // string that only looks like a class name.
    let card = "import { css } from \"@kirana-style/core\"\nexport const card = css({ padding: \"1rem\", color: { base: \"red\", \":hover\": \"blue\" } })\n";
    let page = "import { css, cx } from \"@kirana-style/core\"\nimport { card } from \"./card\"\nexport const quoted = \"k50_D9ur\"\nexport const page = (wide: boolean, size: number, tone: string) => cx(card, wide && css({ paddingTop: 0, color: { \":hover\": null } }), css({ width: size, outlineColor: { \":focus-visible\": tone } }))\nexport const twice = [css({ margin: \"2px\" }), css({ margin: \"2px\" })]\n";
    let (root, project) = temp_project(&[("package.json", "{\"name\":\"app\"}"), ("card.ts", card), ("page.ts", page)]);
    project.mark_dense();
    let card_out = project.transform(&root.join("card.ts"), card).code.unwrap();
    let page_out = project.transform(&root.join("page.ts"), page).code.unwrap();
    assert!(card_out.contains(kirana_ir::dense::MARK) && page_out.contains("--k"));
    let css = project.stylesheet(true);
    assert!(!css.contains(kirana_ir::dense::MARK));
    let dense_css = project.dense_rename(&css);
    assert!(dense_css.len() < css.len());
    // Rules and their order are untouched; only the hashes changed.
    assert_eq!(dense_css.split('{').count(), css.split('{').count());
    // The bridged variable inside a value carries the same condition code as the rule's class.
    let rules: Vec<&str> = dense_css.split('}').collect();
    let focus = rules.iter().find(|rule| rule.contains(":focus-visible") && rule.contains("var(--k")).unwrap();
    let class = focus.trim_start_matches('.').split(':').next().unwrap();
    let condition = class.split('_').next().unwrap().rsplit('-').next().unwrap();
    assert!(
        condition.len() < 4
            && focus.contains(&format!("var(--k{}-{condition})", class[1..].split('-').next().unwrap())),
        "{focus}"
    );
    let apply = |code: &str| {
        let mut out = String::new();
        let mut last = 0;
        for edit in project.dense_edits(code) {
            out.push_str(&code[last..edit.start]);
            out.push_str(&edit.text);
            last = edit.end;
        }
        out + &code[last..]
    };
    for code in [&card_out, &page_out] {
        let renamed = apply(code);
        // A build without source maps gets the same text in one pass.
        assert_eq!(project.dense_chunk(code).as_ref(), Some(&renamed));
        assert!(!renamed.contains(kirana_ir::dense::MARK), "{renamed}");
        // Every atom the module names has its rule.
        for atom in renamed
            .split(['"', ' '])
            .filter(|token| token.starts_with("k") && token.contains('_') && !token.ends_with('_'))
        {
            if atom != "k50_D9ur" {
                assert!(dense_css.contains(&format!(".{atom}")), "{atom} in {dense_css}");
            }
        }
    }
    // The string the module wrote itself is left as it was, and a chunk that names no class the
    // compiler wrote is not renamed.
    assert!(apply(&page_out).contains("\"k50_D9ur\""));
    assert_eq!(project.dense_chunk("export const quoted = \"k50_D9ur\"\n"), None);
    // A module compiled later keeps every earlier code and adds its own.
    let before = project.dense_rename(&css);
    let extra = "import { css } from \"@kirana-style/core\"\nexport const x = css({ color: \"rebeccapurple\", margin: { \":focus\": \"2px\" } })\n";
    fs::write(root.join("extra.ts"), extra).unwrap();
    project.transform(&root.join("extra.ts"), extra);
    assert_eq!(project.dense_rename(&css), before);
    assert!(project.dense_rename(&project.stylesheet(true)).len() > before.len());
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn dense_definitions_get_their_codes_before_any_chunk_is_renamed() {
    // Tokens and keyframes get codes the first time a chunk is renamed, those the rules read and
    // those the modules' code names, the most used first, so a chunk and the stylesheet agree
    // whichever is written first (D-084). A token declared `runtime: true` keeps its name.
    let motion = "import { css, defineTokens, keyframes } from \"@kirana-style/core\"\nexport const size = defineTokens(\"size\", { read: \"2px\", held: \"3px\", spare: \"4px\" }, { variable: true })\nexport const glow = defineTokens(\"glow\", { soft: \"5px\" }, { runtime: true })\nexport const fade = keyframes({ to: { opacity: 0 } })\nexport const box = css({ gap: size.read, marginTop: size.read, paddingTop: size.held, animationName: fade })\n";
    let late = "import { css, defineTokens } from \"@kirana-style/core\"\nexport const later = defineTokens(\"later\", { wide: \"6px\" }, { variable: true })\nexport const box = css({ width: later.wide })\n";
    let files = [("package.json", "{\"name\":\"app\"}"), ("motion.ts", motion), ("late.ts", late)];
    let (root, project) = temp_project(&files);
    project.mark_dense();
    let code = project.transform(&root.join("motion.ts"), motion).code.unwrap();
    // The module marks each definition its code names.
    let marked = kirana_ir::dense::marked_definitions("k", &code);
    assert_eq!(marked.len(), 5, "{code}");
    let css = project.stylesheet(true);
    let declared = |css: &str, value: &str| {
        let at = css.find(&format!(":{value}")).unwrap_or_else(|| panic!("{value} in {css}"));
        css[at - 8..at].to_owned()
    };
    let soft = declared(&css, "5px");
    // The chunk is renamed before the stylesheet is finished: `read`, which two rules read, first.
    let chunk = project.dense_chunk(&code).unwrap();
    for name in ["\"var(--kv0)\"", "\"var(--kv1)\"", "\"var(--kv2)\"", "\"kf0\"", &format!("\"var({soft})\"")] {
        assert!(chunk.contains(name), "{name} in {chunk}");
    }
    assert!(!chunk.contains(kirana_ir::dense::MARK), "{chunk}");
    // As edits for a source map, the same.
    assert_eq!(kirana_ir::dense::apply(&code, &project.dense_edits(&code)), chunk);
    // The finished stylesheet uses the same codes and declares the runtime token in full.
    let dense = project.dense_stylesheet(&css, &[]);
    for name in ["--kv0:2px", "--kv1:3px", "gap:var(--kv0)", "@keyframes kf0", &format!("{soft}:5px")] {
        assert!(dense.contains(name), "{name} in {dense}");
    }
    assert_eq!(project.dense_rename(&css), dense);
    // Another stylesheet of the bundle that names a coded definition in full follows its code.
    let read = declared(&css, "2px");
    assert_eq!(project.dense_definitions_in(&format!(".x{{gap:var({read})}}")).unwrap(), ".x{gap:var(--kv0)}");
    assert_eq!(project.dense_definitions_in(&format!(".x{{gap:var({soft})}}")), None);

    // A definition a chunk wrote in full before it had a code keeps its name for the session: the
    // stylesheet, and a module compiled afterwards, write it in full too.
    let (other_root, other) = temp_project(&files);
    let wide = declared(
        &{
            other.transform(&other_root.join("late.ts"), late);
            other.stylesheet(true)
        },
        "6px",
    );
    fs::remove_dir_all(other_root).unwrap();
    let early = format!("width(\"{wide}\")");
    assert_eq!(project.dense_chunk(&early), None);
    let late_code = project.transform(&root.join("late.ts"), late).code.unwrap();
    assert!(project.dense_chunk(&late_code).unwrap().contains(&format!("\"var({wide})\"")));
    let finished = project.dense_stylesheet(&project.stylesheet(true), &[]);
    assert!(
        finished.contains(&format!("{wide}:6px")) && finished.contains(&format!("width:var({wide})")),
        "{finished}"
    );
    // Codes given earlier stay.
    assert!(finished.contains("--kv0:2px"), "{finished}");
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn dense_markers_theme_classes_and_custom_property_keys_take_codes() {
    // Relation markers and theme classes, which elements carry and rules read, get codes as
    // definitions do, and a custom property's key one of three characters in its classes, its
    // tombstones and its bridged variable (D-084). A view transition keeps its name.
    let ui = "import { css, cx, defineTheme, defineTokens, relation, viewTransition } from \"@kirana-style/core\"\nexport const group = relation(\"group\")\nexport const tone = defineTokens(\"tone\", { ink: \"red\" }, { variable: true })\nexport const dark = defineTheme(tone, { ink: \"blue\" })\nexport const slide = viewTransition({ old: { opacity: 0 } })\nexport const box = css(group.anchor, { \"--gap\": \"1rem\" })\nexport const label = css({ color: { [group.within(\":hover\")]: tone.ink } })\nexport const reset = (on: boolean, size: number) => cx(box, on && css({ \"--gap\": null }), css({ \"--size\": size }))\nexport const both = [dark, slide, label]\nexport const removed = css({ paddingTop: null })\n";
    let (root, project) = temp_project(&[("package.json", "{\"name\":\"app\"}"), ("ui.ts", ui)]);
    project.mark_dense();
    let code = project.transform(&root.join("ui.ts"), ui).code.unwrap();
    let css = project.stylesheet(true);
    let chunk = project.dense_chunk(&code).unwrap();
    let dense = project.dense_stylesheet(&css, &[]);
    assert_eq!(kirana_ir::dense::apply(&code, &project.dense_edits(&code)), chunk);
    let hashed = |text: &str, letter: char| {
        let found = kirana_ir::dense::definitions("k", text);
        found.iter().any(|&(start, _, _)| text[start..].starts_with(&format!("k{letter}")))
    };
    for letter in ['r', 't'] {
        assert!(hashed(&css, letter), "k{letter} in {css}");
        assert!(!hashed(&dense, letter) && !hashed(&chunk, letter), "k{letter} in {dense} and {chunk}");
    }
    for name in ["kr0", "kt0"] {
        assert!(dense.contains(&format!(".{name}")) && chunk.contains(name), "{name} in {dense} and {chunk}");
    }
    // The relation's own object names its anchor as the elements do.
    assert!(chunk.contains("\"anchor\": \"kr0\""), "{chunk}");
    // The view transition's class is the same in all three.
    let transition = css.split(['.', '{', ':', ' ', ')', '(']).find(|name| name.starts_with("kw")).unwrap();
    assert!(dense.contains(transition) && chunk.contains(transition), "{transition}");
    // Both custom properties' keys: three characters, the same in the rules and in the chunk.
    for property in ["--gap", "--size"] {
        let code = kirana_ir::Property::longhand(property).code();
        assert_eq!(code.len(), 5);
        assert!(css.contains(&format!("k{code}")) && !dense.contains(&code) && !chunk.contains(&code), "{code}");
    }
    let gap = dense.split('}').find(|rule| rule.ends_with("{--gap:1rem")).unwrap();
    let gap = &gap[gap.rfind('.').unwrap()..];
    let key = &gap[2..gap.find('_').unwrap()];
    assert_eq!(key.len(), 3, "{gap}");
    assert!(chunk.contains(&format!(" k{key}_0\"")) && chunk.contains(&format!("\"k{key}*_\"")), "k{key} in {chunk}");
    let size = dense.split('}').find(|rule| rule.contains("{--size:var(--k")).unwrap();
    let variable = &size[size.find("var(").unwrap() + 4..size.len() - 1];
    assert!(variable.len() == 6 && chunk.contains(&format!("\"{variable}\"")), "{variable} in {chunk}");
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn dense_codes_used_as_often_follow_the_stylesheet() {
    // Three values of one property, each used once: the stylesheet writes them by value, and their
    // codes go out in that order, so the rules read `_0`, `_1`, `_2` (D-084).
    let card = "import { css } from \"@kirana-style/core\"\nexport const a = css({ color: \"red\" })\nexport const b = css({ color: \"blue\" })\nexport const c = css({ color: \"green\" })\n";
    let (root, project) = temp_project(&[("package.json", "{\"name\":\"app\"}"), ("card.ts", card)]);
    project.mark_dense();
    project.transform(&root.join("card.ts"), card);
    let css = project.dense_rename(&project.stylesheet(true));
    let written: Vec<usize> = ["_0{color:blue}", "_1{color:green}", "_2{color:red}"]
        .iter()
        .map(|rule| css.find(rule).unwrap_or_else(|| panic!("{rule} in {css}")))
        .collect();
    assert!(written.is_sorted(), "{css}");
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn dense_codes_do_not_depend_on_the_order_modules_compiled_in() {
    // Tombstones of conditions no rule holds: their segments are only in the modules' handles, and
    // used as often, so the order the modules are read in gives their codes.
    let files = [
        ("a.ts", "import { css } from \"@kirana-style/core\"\nexport const a = css({ color: { \":hover\": null } })\n"),
        ("b.ts", "import { css } from \"@kirana-style/core\"\nexport const b = css({ color: { \":focus\": null } })\n"),
        (
            "c.ts",
            "import { css } from \"@kirana-style/core\"\nexport const c = css({ color: { \":active\": null } })\n",
        ),
    ];
    let renamed = |order: &[usize]| {
        let (root, project) = temp_project(&[("package.json", "{\"name\":\"app\"}"), files[0], files[1], files[2]]);
        project.mark_dense();
        let mut out = vec![String::new(); files.len()];
        for &index in order {
            let (name, source) = files[index];
            out[index] = project.transform(&root.join(name), source).code.unwrap();
        }
        let chunks: Vec<String> = out.iter().map(|code| project.dense_chunk(code).unwrap()).collect();
        fs::remove_dir_all(root).unwrap();
        chunks
    };
    assert_eq!(renamed(&[0, 1, 2]), renamed(&[2, 1, 0]));
}

#[test]
fn a_build_reuses_a_transform_whose_inputs_are_unchanged() {
    let tokens = "import { defineTokens } from \"@kirana-style/core\"\nexport const space = defineTokens(\"space\", { 1: \"1px\" })\n";
    let input = "import { css } from \"@kirana-style/core\"\nimport { space } from \"./tokens\"\nexport const box = css({ gap: space[1] })\n";
    let (root, project) =
        temp_project(&[("package.json", "{\"name\":\"app\"}"), ("tokens.ts", tokens), ("input.ts", input)]);
    let path = root.join("input.ts");
    let reused = |project: &Project| project.work().reused;

    // Off by default: the language server compiles every time.
    project.transform(&path, input);
    project.transform(&path, input);
    assert_eq!(reused(&project), 0);

    project.reuse_transforms();
    let first = project.transform(&path, input);
    let second = project.transform(&path, input);
    assert_eq!(reused(&project), 1);
    assert_eq!((second.code.as_deref(), second.map.as_deref()), (first.code.as_deref(), first.map.as_deref()));
    assert_eq!(second.dependencies, first.dependencies);
    assert!(!second.css_changed);

    // A file the evaluation read changed on disk: compiled again.
    fs::write(root.join("tokens.ts"), tokens.replace("1px", "2px")).unwrap();
    project.invalidate(&root.join("tokens.ts"));
    let changed = project.transform(&path, input);
    assert_eq!(reused(&project), 1);
    assert_ne!(changed.code, first.code);
    assert!(changed.css_changed);
    project.transform(&path, input);
    assert_eq!(reused(&project), 2);

    // Another source, marked names, the module's own invalidation, its removal, a manifest: each
    // compiles again.
    let edited = input.replace("gap", "rowGap");
    project.transform(&path, &edited);
    project.transform(&path, input);
    assert_eq!(reused(&project), 2);
    project.mark_dense();
    assert!(project.transform(&path, input).code.unwrap().contains(kirana_ir::dense::MARK));
    assert_eq!(reused(&project), 2);
    project.transform(&path, input);
    assert_eq!(reused(&project), 3);
    project.invalidate(&path);
    project.transform(&path, input);
    assert_eq!(reused(&project), 3);
    project.remove(&path);
    project.transform(&path, input);
    assert_eq!(reused(&project), 3);
    project.invalidate(&root.join("package.json"));
    project.transform(&path, input);
    assert_eq!(reused(&project), 3);
    project.transform(&path, input);
    assert_eq!(reused(&project), 4);
    fs::remove_dir_all(root).unwrap();
}

/// A cached transform, and a cached evaluation, are verified against the files they read once per
/// epoch of the session's hashes: a file invalidated with its content unchanged moves the epoch on,
/// the next transform verifies again and finds everything as it was, and the one after that is
/// answered without a check per file.
#[test]
fn a_file_invalidated_unchanged_is_verified_once_more_and_the_transform_reused() {
    let tokens = "import { defineTokens } from \"@kirana-style/core\"\nexport const space = defineTokens(\"space\", { 1: \"1px\" })\n";
    let input = "import { css } from \"@kirana-style/core\"\nimport { space } from \"./tokens\"\nexport const box = css({ gap: space[1] })\n";
    let other = "import { css } from \"@kirana-style/core\"\nimport { space } from \"./tokens\"\nexport const row = css({ padding: space[1] })\n";
    let (root, project) = temp_project(&[
        ("package.json", "{\"name\":\"app\"}"),
        ("tokens.ts", tokens),
        ("input.ts", input),
        ("other.ts", other),
    ]);
    project.reuse_transforms();
    // The tokens module transformed from an editor's buffer, then read from disk for the import: the
    // hash the session holds for it changes, and what was verified before is verified again.
    project.transform(&root.join("tokens.ts"), &format!("{tokens}// typing\n"));
    let first = project.transform(&root.join("input.ts"), input);
    project.transform(&root.join("other.ts"), other);
    assert_eq!(project.work().resolved, 1, "tokens evaluated once, answered to the second module from the cache");
    // Touched, not changed: the importer is told, verifies what it read, and is reused.
    assert_eq!(project.invalidate(&root.join("tokens.ts")), vec![root.join("input.ts"), root.join("other.ts")]);
    let again = project.transform(&root.join("input.ts"), input);
    assert_eq!((project.work().reused, again.reused), (1, true));
    assert_eq!(again.code, first.code);
    // The tokens module's exports were verified too, not evaluated again.
    project.transform(&root.join("other.ts"), other);
    assert_eq!((project.work().reused, project.work().resolved), (2, 1));
    // Changed: compiled again, and its tokens evaluated again.
    fs::write(root.join("tokens.ts"), tokens.replace("1px", "2px")).unwrap();
    project.invalidate(&root.join("tokens.ts"));
    let changed = project.transform(&root.join("input.ts"), input);
    assert!(!changed.reused);
    assert_ne!(changed.code, first.code);
    assert_eq!(project.work().resolved, 2);
    fs::remove_dir_all(root).unwrap();
}

/// A transform says the hash epoch it began and ended at. A module compiled for the first time
/// moves nothing, so another module's transform is answered at the same epoch; a file the session
/// knew compiled with other source moves it on, and a compile that finds a file it read changed on
/// the way ends at a later epoch than it began.
#[test]
fn a_transform_says_the_epoch_it_began_and_ended_at() {
    let tokens = "import { defineTokens } from \"@kirana-style/core\"\nexport const space = defineTokens(\"space\", { 1: \"1px\" })\n";
    let input = "import { css } from \"@kirana-style/core\"\nimport { space } from \"./tokens\"\nexport const box = css({ gap: space[1] })\n";
    let other = "import { css } from \"@kirana-style/core\"\nexport const row = css({ color: \"red\" })\n";
    let (root, project) = temp_project(&[
        ("package.json", "{\"name\":\"app\"}"),
        ("tokens.ts", tokens),
        ("input.ts", input),
        ("other.ts", other),
    ]);
    project.reuse_transforms();
    let epochs = |transformed: &kirana_project::Transformed| (transformed.began, transformed.ended);
    let first = project.transform(&root.join("input.ts"), input);
    let epoch = first.ended;
    assert_eq!(epochs(&first), (epoch, epoch));
    assert_eq!(epochs(&project.transform(&root.join("other.ts"), other)), (epoch, epoch));
    let again = project.transform(&root.join("input.ts"), input);
    assert_eq!((again.reused, epochs(&again)), (true, (epoch, epoch)));
    // The tokens module from an editor's buffer: its hash changes.
    let typed = project.transform(&root.join("tokens.ts"), &format!("{tokens}// typing\n"));
    assert_eq!(epochs(&typed), (epoch + 1, epoch + 1));
    // The input reads the tokens from disk, whose hash changes back while it compiles.
    let reread = project.transform(&root.join("input.ts"), input);
    assert_eq!((reread.reused, epochs(&reread)), (false, (epoch + 1, epoch + 2)));
    fs::remove_dir_all(root).unwrap();
}

/// An invalidation says how the epoch moved, and whether every other module's transform is kept:
/// a file the session read, saved again, keeps them; a file it never read, one deleted, and a
/// manifest do not.
#[test]
fn an_invalidation_says_whether_other_transforms_are_kept() {
    let tokens = "import { defineTokens } from \"@kirana-style/core\"\nexport const space = defineTokens(\"space\", { 1: \"1px\" })\n";
    let input = "import { css } from \"@kirana-style/core\"\nimport { space } from \"./tokens\"\nexport const box = css({ gap: space[1] })\n";
    let manifest = "{\"name\":\"app\"}";
    let (root, project) = temp_project(&[("package.json", manifest), ("tokens.ts", tokens), ("input.ts", input)]);
    project.reuse_transforms();
    let epoch = project.transform(&root.join("input.ts"), input).ended;
    let saved = project.invalidate_with_epochs(&root.join("tokens.ts"));
    assert_eq!(
        saved,
        kirana_project::Invalidation {
            affected: vec![root.join("input.ts")],
            kept: true,
            before: epoch,
            after: epoch + 1
        }
    );
    let created = project.invalidate_with_epochs(&root.join("new.ts"));
    assert_eq!((created.kept, created.before, created.after), (false, epoch + 1, epoch + 2));
    fs::remove_file(root.join("tokens.ts")).unwrap();
    assert!(!project.invalidate_with_epochs(&root.join("tokens.ts")).kept);
    // A manifest the session holds a hash for, as a host that transformed it would.
    project.transform(&root.join("package.json"), manifest);
    assert!(!project.invalidate_with_epochs(&root.join("package.json")).kept);
    fs::remove_dir_all(root).unwrap();
}

/// A compile that keeps no transform (here the prefilter's, its styles taken out) takes back the
/// module's previous one, whose reads it no longer records: put back, the module compiles again, so
/// it imports what it reads once more and a change there names it.
#[test]
fn a_compile_that_keeps_no_transform_takes_back_the_previous_one() {
    let tokens = "import { defineTokens } from \"@kirana-style/core\"\nexport const space = defineTokens(\"space\", { 1: \"1px\" })\n";
    let input = "import { css } from \"@kirana-style/core\"\nimport { space } from \"./tokens\"\nexport const box = css({ gap: space[1] })\n";
    let (root, project) =
        temp_project(&[("package.json", "{\"name\":\"app\"}"), ("tokens.ts", tokens), ("input.ts", input)]);
    project.reuse_transforms();
    project.transform(&root.join("input.ts"), input);
    project.transform(&root.join("input.ts"), "export const box = 1\n");
    assert!(!project.transform(&root.join("input.ts"), input).reused);
    assert_eq!(project.invalidate(&root.join("tokens.ts")), [root.join("input.ts")]);
    fs::remove_dir_all(root).unwrap();
}

/// A watch session reuses transforms too, but never one that missed an import: it compiles
/// each time, as without reuse, until the file it names exists.
#[test]
fn a_transform_that_missed_an_import_is_never_reused() {
    let input = "import { css } from \"@kirana-style/core\"\nimport { space } from \"./tokens\"\nexport const box = css({ gap: space[1] })\n";
    let (root, project) = temp_project(&[("package.json", "{\"name\":\"app\"}"), ("input.ts", input)]);
    project.reuse_transforms();
    let path = root.join("input.ts");
    let missed = project.transform(&path, input);
    assert!(missed.diagnostics.iter().any(|d| d.code == Code::UnresolvedImport));
    project.transform(&path, input);
    assert_eq!(project.work().reused, 0);
    // Created, and the session told: the next transform finds it.
    fs::write(
        root.join("tokens.ts"),
        "import { defineTokens } from \"@kirana-style/core\"\nexport const space = defineTokens(\"space\", { 1: \"1px\" })\n",
    )
    .unwrap();
    project.invalidate(&root.join("tokens.ts"));
    let found = project.transform(&path, input);
    assert!(!found.diagnostics.iter().any(|d| d.code == Code::UnresolvedImport), "{:?}", found.diagnostics);
    // Resolved now: the next one is reused.
    project.transform(&path, input);
    assert_eq!(project.work().reused, 1);
    fs::remove_dir_all(root).unwrap();
}

/// Saving a component invalidates its script blocks (`Card.vue.setup.ts`), which are never on disk:
/// a block is there while its component is, so the save keeps the session's resolutions, cached
/// exports and other modules' transforms, as saving a `.ts` file does, and reports no module that
/// missed an import. A block whose component is gone still reshapes the session.
#[test]
fn saving_a_component_keeps_the_caches() {
    let tokens = "import { defineTokens } from \"@kirana-style/core\"\nexport const space = defineTokens(\"space\", { 1: \"1px\" })\n";
    let other = "import { css } from \"@kirana-style/core\"\nimport { space } from \"./tokens\"\nexport const row = css({ padding: space[1] })\n";
    let missing = "import { css } from \"@kirana-style/core\"\nimport { space } from \"./nowhere\"\nexport const box = css({ gap: space[1] })\n";
    let setup = "import { css } from \"@kirana-style/core\"\nimport { space } from \"./tokens\"\nconst card = css({ gap: space[1] })\n";
    let (root, project) = temp_project(&[
        ("package.json", "{\"name\":\"app\"}"),
        ("tokens.ts", tokens),
        ("other.ts", other),
        ("missing.ts", missing),
        ("Card.vue", &format!("<script setup lang=\"ts\">\n{setup}</script>\n")),
    ]);
    project.reuse_transforms();
    let block = root.join("Card.vue.setup.ts");
    project.transform(&root.join("other.ts"), other);
    project.transform(&root.join("missing.ts"), missing);
    project.transform(&block, setup);
    assert_eq!(project.work().resolved, 1, "tokens evaluated once");

    assert_eq!(project.invalidate(&block), Vec::<PathBuf>::new());
    // The other module is reused, and the block compiles again from the tokens' cached exports.
    assert!(project.transform(&root.join("other.ts"), other).reused);
    assert!(!project.transform(&block, setup).reused);
    assert_eq!((project.work().reused, project.work().resolved), (1, 1));

    // The component is deleted: its block reshapes the session like a deleted module.
    fs::remove_file(root.join("Card.vue")).unwrap();
    assert_eq!(project.invalidate(&block), [root.join("missing.ts")]);
    assert!(!project.transform(&root.join("other.ts"), other).reused);
    assert_eq!(project.work().resolved, 2);
    fs::remove_dir_all(root).unwrap();
}

/// An import from a module the bundler provides (`externals`) is no miss: the module importing it is
/// reused, and a new or deleted file elsewhere does not report it.
#[test]
fn an_import_the_bundler_provides_keeps_the_module_reused() {
    let page = "import { css } from \"@kirana-style/core\"\nimport { accent } from \"@theme/colors\"\nexport const title = css({ color: accent })\n";
    let root = std::env::temp_dir().join(format!("kirana-project-{}-{}", std::process::id(), rand_suffix()));
    fs::create_dir_all(&root).unwrap();
    fs::write(root.join("package.json"), "{\"name\":\"app\"}").unwrap();
    fs::write(root.join("page.ts"), page).unwrap();
    let config = format!(r#"{{"root":{:?},"externals":["@theme/"]}}"#, root.to_string_lossy());
    let project = Project::new(&config, Arc::new(OsFs)).unwrap();
    project.reuse_transforms();
    let path = root.join("page.ts");
    let first = project.transform(&path, page);
    assert!(!first.diagnostics.iter().any(|d| d.code == Code::UnresolvedImport), "{:?}", first.diagnostics);
    assert!(first.reusable);
    assert!(project.transform(&path, page).reused);
    assert_eq!(project.work().reused, 1);
    // A file the session never read: every resolution is made again, and only misses are reported.
    assert_eq!(project.invalidate(&root.join("new.ts")), Vec::<PathBuf>::new());
    fs::remove_dir_all(root).unwrap();
}

/// An import the compiler folded away goes when compiling the module it names adds nothing to the
/// build (D-118), so the build is the same whether the bundler would have compiled that module or never
/// loaded it. Nothing is recorded for the answer, and an edit there asks again.
#[test]
fn a_folded_import_goes_when_its_module_adds_nothing() {
    let sizes = |extra: &str| {
        format!(
            "import {{ css, defineTokens }} from \"@kirana-style/core\"\nexport const size = defineTokens(\"size\", {{ sm: \"2px\" }})\n{extra}"
        )
    };
    let reader = "import { css } from \"@kirana-style/core\"\nimport { size } from \"./sizes\"\nexport const box = css({ gap: size.sm })\n";
    let (root, project) = temp_project(&[("package.json", "{\"name\":\"app\"}"), ("sizes.ts", &sizes(""))]);
    let (a, b, file) = (root.join("a.ts"), root.join("b.ts"), root.join("sizes.ts"));
    let kept = |path: &Path| project.transform(path, reader).code.unwrap().contains("./sizes");
    let first = project.transform(&a, reader);
    assert!(!first.code.unwrap().contains("./sizes"));
    assert_eq!(project.work().answered, 1);
    // Its exports were read, so an edit there compiles the reader again; the module itself has no record.
    assert!(first.dependencies.contains(&file));
    assert_eq!(project.work().seen, 1);
    assert!(!kept(&b));

    // A rule there would be in the stylesheet only if the bundler compiled the module: the import stays.
    fs::write(&file, sizes("export const ring = css({ outlineWidth: \"1px\" })\n")).unwrap();
    project.invalidate(&file);
    assert!(kept(&a));
    // So does a diagnostic, which only the bundler's compile of it reports.
    fs::write(&file, sizes("export const odd = css({ colour: \"red\" })\n")).unwrap();
    project.invalidate(&file);
    assert!(kept(&a));
    fs::remove_dir_all(root).unwrap();
}

/// A constant the compiler folded to a literal (a `select` target, a condition, a relation, fixed
/// tokens) goes once every read of it is folded, and so does an import read only by such a constant
/// (D-118). One naming a definition the module's record lists for the build (a variable token,
/// keyframes) stays, and so does the stylesheet.
#[test]
fn a_constant_folded_to_a_literal_goes_with_its_reads() {
    let conditions = "import { media } from \"@kirana-style/core\"\nexport const wide = media(\"(width >= 40rem)\")\n";
    let input = "import { container, css, defineTokens, keyframes, relation, select } from \"@kirana-style/core\"
import { wide } from \"./conditions\"
const at = { wide, narrow: container(\"(max-width: 20rem)\") }
const icon = select.descendant(\"svg\")
const space = defineTokens(\"space\", { 4: \"1rem\" })
const field = relation(\"field\")
const colors = defineTokens(\"colors\", { ink: \"black\" }, { variable: true })
const spin = keyframes({ to: { rotate: \"1turn\" } })
export const row = css({
  gap: { [at.wide]: space[4] },
  flexDirection: { [at.narrow]: \"column\" },
  [icon]: { fill: \"red\" },
  outlineStyle: { [field.within(\":focus-within\")]: \"solid\" },
  color: colors.ink,
  animationName: spin,
})
export const Field = () => <div sx={field.anchor} />
";
    let (root, project) =
        temp_project(&[("package.json", "{\"name\":\"app\"}"), ("conditions.ts", conditions), ("input.tsx", input)]);
    let out = project.transform(&root.join("input.tsx"), input);
    assert!(out.diagnostics.is_empty(), "{:?}", out.diagnostics);
    let code = out.code.unwrap();
    for gone in ["./conditions", "const at", "const icon", "const space", "const field"] {
        assert!(!code.contains(gone), "{gone} in {code}");
    }
    for kept in ["const colors = ", "const spin = "] {
        assert!(code.contains(kept), "{kept} not in {code}");
    }
    let sheet = project.stylesheet(false);
    for rule in ["@media (width >= 40rem)", "@container (width <= 20rem)", ":where(svg)", ":focus-within", "@keyframes"]
    {
        assert!(sheet.contains(rule), "{rule} not in {sheet}");
    }
    fs::remove_dir_all(root).unwrap();
}

/// A module whose exports, evaluated for the import, defined something that goes into the build
/// keeps its import without being compiled again for the answer: a theme over imported
/// variable tokens is the common case. One that defines nothing is still compiled for the answer.
#[test]
fn an_import_of_a_module_that_defines_tokens_stays_without_a_compile() {
    let colors = "import { defineTokens } from \"@kirana-style/core\"\nexport const colors = defineTokens(\"colors\", { fg: \"black\" }, { variable: true })\n";
    let frames = "import { keyframes } from \"@kirana-style/core\"\nexport const spin = keyframes({ to: { rotate: \"1turn\" } })\n";
    let marker = "import { relation } from \"@kirana-style/core\"\nexport const card = relation(\"card\")\n";
    let theme = "import { css, defineTheme } from \"@kirana-style/core\"\nimport { colors } from \"./colors\"\nexport const dark = defineTheme(colors, { fg: \"white\" })\n";
    let spinner = "import { css } from \"@kirana-style/core\"\nimport { spin } from \"./frames\"\nexport const s = css({ animationName: spin })\n";
    let reader = "import { css } from \"@kirana-style/core\"\nimport { card } from \"./marker\"\nexport const t = css({ color: { [card.within(\":hover\")]: \"red\" } })\n";
    let (root, project) = temp_project(&[
        ("package.json", "{\"name\":\"app\"}"),
        ("colors.ts", colors),
        ("frames.ts", frames),
        ("marker.ts", marker),
    ]);
    for (name, source, import) in
        [("theme.ts", theme, "./colors"), ("spinner.ts", spinner, "./frames"), ("reader.ts", reader, "./marker")]
    {
        let out = project.transform(&root.join(name), source);
        assert!(out.code.unwrap().contains(import), "{name}");
    }
    assert_eq!(project.work().answered, 0);
    fs::remove_dir_all(root).unwrap();
}

/// A host that writes no source maps asks for none, and gets the same code; a reused transform is
/// one built the same way.
#[test]
fn a_transform_without_a_map_writes_the_same_code() {
    let input = "import { css } from \"@kirana-style/core\"\nexport const box = css({ gap: \"1px\" })\n";
    let (root, project) = temp_project(&[("package.json", "{\"name\":\"app\"}"), ("input.ts", input)]);
    let path = root.join("input.ts");
    let mapped = project.transform(&path, input);
    let bare = project.transform_with(&path, input, false);
    assert!(mapped.map.is_some());
    assert_eq!(bare.map, None);
    assert_eq!(bare.code, mapped.code);
    project.reuse_transforms();
    project.transform_with(&path, input, false);
    assert!(project.transform(&path, input).map.is_some(), "a transform without a map is not reused for one with");
    assert_eq!(project.work().reused, 0);
    assert_eq!(project.transform(&path, input).map, mapped.map);
    assert_eq!(project.work().reused, 1);
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn a_dependency_changed_on_disk_is_noticed_without_an_invalidation() {
    let tokens = "import { defineTokens } from \"@kirana-style/core\"\nexport const space = defineTokens(\"space\", { 1: \"1px\" })\n";
    let input = "import { css } from \"@kirana-style/core\"\nimport { space } from \"./tokens\"\nexport const box = css({ gap: space[1] })\n";
    let (root, project) =
        temp_project(&[("package.json", "{\"name\":\"app\"}"), ("tokens.ts", tokens), ("input.ts", input)]);
    project.reuse_transforms();
    let path = root.join("input.ts");
    let first = project.transform(&path, input);
    // The token file is compiled with new contents, as a bundler would when it reaches it.
    let tokens_path = root.join("tokens.ts");
    let edited = tokens.replace("1px", "3px");
    fs::write(&tokens_path, &edited).unwrap();
    project.transform(&tokens_path, &edited);
    let again = project.transform(&path, input);
    assert_ne!(again.code, first.code);
    fs::remove_dir_all(root).unwrap();
}

/// A preset's files are listed once however many of its modules read them, and an edit to one they
/// share is still seen through every importer's cached exports.
#[test]
fn a_file_two_imported_modules_share_is_read_once_and_followed() {
    let shared = "export const unit = \"1px\"\n";
    let (root, project) = temp_project(&[
        ("package.json", "{\"name\":\"app\"}"),
        ("shared.ts", shared),
        ("a.ts", "import { unit } from \"./shared\"\nexport const a = unit\n"),
        ("b.ts", "import { unit } from \"./shared\"\nexport const b = unit\n"),
        ("index.ts", "export { a } from \"./a\"\nexport { b } from \"./b\"\n"),
    ]);
    project.reuse_transforms();
    let input = "import { css } from \"@kirana-style/core\"\nimport { a, b } from \"./index\"\nexport const box = css({ width: a, height: b })\n";
    let other = "import { css } from \"@kirana-style/core\"\nimport { a } from \"./index\"\nexport const line = css({ maxWidth: a })\n";
    let first = project.transform(&root.join("input.ts"), input);
    let names = |transformed: &kirana_project::Transformed| {
        transformed
            .dependencies
            .iter()
            .map(|path| path.file_name().unwrap().to_string_lossy().into_owned())
            .collect::<Vec<_>>()
    };
    assert_eq!(names(&first), ["a.ts", "b.ts", "index.ts", "shared.ts"]);
    // Answered from the cached exports of `index.ts`, which read both of its sources.
    assert_eq!(names(&project.transform(&root.join("other.ts"), other)), ["a.ts", "b.ts", "index.ts", "shared.ts"]);
    fs::write(root.join("shared.ts"), shared.replace("1px", "2px")).unwrap();
    project.transform(&root.join("shared.ts"), &shared.replace("1px", "2px"));
    project.transform(&root.join("input.ts"), input);
    project.transform(&root.join("other.ts"), other);
    let sheet = project.stylesheet(false);
    for declaration in ["width: 2px", "height: 2px", "max-width: 2px"] {
        assert!(sheet.contains(declaration), "{declaration} in {sheet}");
    }
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn a_finished_stylesheet_keeps_runtime_tokens_and_what_the_bundle_names() {
    let tokens = "import { defineTokens } from \"@kirana-style/core\"\nexport const glow = defineTokens(\"glow\", { soft: \"1px\" }, { runtime: true })\nexport const size = defineTokens(\"size\", { read: \"2px\", named: \"3px\", unused: \"4px\", kept: { value: \"5px\", runtime: true } }, { variable: true })\n";
    let page = "import { css } from \"@kirana-style/core\"\nimport { size } from \"./tokens\"\nexport const box = css({ gap: size.read })\n";
    let (root, project) =
        temp_project(&[("package.json", "{\"name\":\"app\"}"), ("tokens.ts", tokens), ("page.ts", page)]);
    let tokens_out = project.transform(&root.join("tokens.ts"), tokens).code.unwrap();
    project.transform(&root.join("page.ts"), page);
    let variable = |identity: &str| {
        let at = tokens_out.find(identity).unwrap_or_else(|| panic!("{identity} in {tokens_out}"));
        let rest = &tokens_out[at..];
        let start = rest.find("var(").unwrap() + 4;
        rest[start..start + rest[start..].find(')').unwrap()].to_owned()
    };
    let [soft, read, named, unused, kept] =
        ["\"soft\"", "\"read\"", "\"named\"", "\"unused\"", "\"kept\""].map(variable);

    // Without a bundle, every token its code names is written.
    let everything = project.stylesheet(true);
    for token in [&soft, &read, &named, &unused, &kept] {
        assert!(everything.contains(&format!("{token}:")), "{token} in {everything}");
    }
    // A finished bundle that names one of them.
    let (finished, pruned) = project.finished_stylesheet(true, std::slice::from_ref(&named));
    for token in [&soft, &read, &named, &kept] {
        assert!(finished.contains(&format!("{token}:")), "{token} in {finished}");
    }
    assert!(!finished.contains(&unused), "{finished}");
    assert_eq!(pruned, [(unused, "size.unused".to_owned())]);
    fs::remove_dir_all(root).unwrap();
}

/// The stylesheet and the project's diagnostics are kept until a module's record or a declaration
/// changes: asking again returns them as they were, and every change is seen.
#[test]
fn the_stylesheet_and_diagnostics_are_kept_until_something_changes() {
    let source = "import { css } from \"@kirana-style/core\"\nexport const box = css({ color: \"red\" })\n";
    let relation = "import { relation } from \"@kirana-style/core\"\nexport const card = relation(\"card\")\n";
    let reader = |from: &str| {
        format!(
            "import {{ css }} from \"@kirana-style/core\"\nimport {{ card }} from \"./{from}\"\nexport const x = css({{ color: {{ [card.within(\":hover\")]: \"red\" }} }})\n"
        )
    };
    let (root, project) = temp_project(&[
        ("package.json", "{\"name\":\"kept\"}"),
        ("input.ts", source),
        ("a.ts", relation),
        ("b.ts", relation),
    ]);
    let input = root.join("input.ts");
    let collisions =
        |project: &Project| project.diagnostics().iter().filter(|d| d.code == Code::RelationNameCollision).count();
    project.transform(&input, source);
    let (css, diagnostics) = (project.stylesheet(true), project.diagnostics());
    assert_eq!((project.stylesheet(true), project.diagnostics()), (css.clone(), diagnostics.clone()));
    // The same source again writes an equal record, which changes nothing.
    project.transform(&input, source);
    assert_eq!(project.stylesheet(true), css);
    // Other arguments are another stylesheet.
    assert_ne!(project.stylesheet(false), css);
    assert_eq!(project.finished_stylesheet(true, &[]).0, css);
    assert_eq!(project.stylesheet(true), css);
    // A module that no longer holds a style leaves the stylesheet without a full transform.
    project.transform(&input, "export const nothing = 1\n");
    assert!(!project.stylesheet(true).contains("red"));
    // A module with a style, then without one, and then removed.
    project.transform(&input, &source.replace("red", "blue"));
    assert!(project.stylesheet(true).contains("blue"));
    assert!(project.remove(&input));
    assert!(!project.stylesheet(true).contains("blue"));
    // A declaration read through an import, never transformed itself, is seen. Reading the
    // relation from b.ts instead of a.ts writes the same record (one name, one marker), yet b.ts
    // now declares it a second time.
    project.transform(&root.join("one.ts"), &reader("a"));
    project.transform(&root.join("two.ts"), &reader("a"));
    assert_eq!(collisions(&project), 0);
    project.transform(&root.join("two.ts"), &reader("b"));
    assert_eq!(collisions(&project), 1);
    project.invalidate(&root.join("b.ts"));
    assert_eq!(collisions(&project), 0);
    // A forced collision is seen too.
    project.debug_force_collision(&root.join("one.ts"));
    assert!(project.diagnostics().iter().any(|d| d.code == Code::ClassNameCollision));
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn an_exported_relation_is_unused_only_when_the_project_was_compiled_whole() {
    let unused = |project: &Project| {
        project
            .diagnostics()
            .iter()
            .filter(|diagnostic| diagnostic.code == kirana_diagnostics::Code::RelationUnused)
            .count()
    };
    let markers = r#"import { relation } from "@kirana-style/core"
export const menu = relation("menu")
"#;
    let anchor = r#"import { menu } from "./markers"
export const Menu = () => <div sx={menu.anchor} />
"#;
    let reader = r#"import { css } from "@kirana-style/core"
import { menu } from "./markers"
export const item = css({ padding: { base: "1rem", [menu.within("[data-slot]")]: 0 } })
"#;
    // A build that reaches the anchor but not the reader cannot tell the relation is unused.
    let (root, project) = temp_project(&[("markers.ts", markers), ("menu.tsx", anchor), ("item.ts", reader)]);
    let menu = root.join("menu.tsx");
    project.transform(&menu, &fs::read_to_string(&menu).unwrap());
    assert_eq!(unused(&project), 0);
    // Compiled whole, the reader is found.
    project.compile_paths(std::slice::from_ref(&root));
    assert_eq!(unused(&project), 0);
    // Compiled whole with no reader anywhere, it is reported.
    let (root, project) = temp_project(&[("markers.ts", markers), ("menu.tsx", anchor)]);
    project.compile_paths(std::slice::from_ref(&root));
    assert_eq!(unused(&project), 1);
    // A relation its module keeps to itself is reported by any build.
    let (root, project) = temp_project(&[(
        "local.tsx",
        "import { relation } from \"@kirana-style/core\"\nconst card = relation(\"card\")\nexport const Card = () => <div sx={card.anchor} />\n",
    )]);
    let local = root.join("local.tsx");
    project.transform(&local, &fs::read_to_string(&local).unwrap());
    assert_eq!(unused(&project), 1);
}

/// One configuration of several checked together is not the whole project (D-090): a relation it
/// exports and anchors with no reader of its own is left to the run, which then says what the other
/// configurations read. A relation a module keeps to itself is reported as ever.
#[test]
fn an_exported_relation_waits_for_what_the_other_configurations_read() {
    use kirana_project::Elsewhere;
    let unused = |project: &Project| {
        project
            .diagnostics()
            .iter()
            .filter(|diagnostic| diagnostic.code == kirana_diagnostics::Code::RelationUnused)
            .map(|diagnostic| diagnostic.message.clone())
            .collect::<std::collections::BTreeSet<_>>()
    };
    let named = |names: &[&str]| {
        names
            .iter()
            .map(|name| format!("relation {name:?} is anchored but never read"))
            .collect::<std::collections::BTreeSet<_>>()
    };
    let (root, project) = temp_project(&[
        (
            "markers.ts",
            r#"import { relation } from "@kirana-style/core"
export const menu = relation("menu")
export const list = relation("list")
"#,
        ),
        (
            "menu.tsx",
            r#"import { list, menu } from "./markers"
export const Menu = () => <div sx={[menu.anchor, list.anchor]} />
"#,
        ),
        (
            "item.ts",
            r#"import { css } from "@kirana-style/core"
import { list } from "./markers"
export const item = css({ padding: { base: "1rem", [list.within("[data-slot]")]: 0 } })
"#,
        ),
        // Exported and anchored by a module nothing here imports, as one only an app imports.
        (
            "tabs.tsx",
            r#"import { relation } from "@kirana-style/core"
export const tabs = relation("tabs")
export const Tabs = () => <div sx={tabs.anchor} />
"#,
        ),
        (
            "local.tsx",
            r#"import { relation } from "@kirana-style/core"
const card = relation("card")
export const Card = () => <div sx={card.anchor} />
"#,
        ),
    ]);
    // What the others read is not known yet: the exported ones are left, and named with those read.
    project.read_elsewhere(Elsewhere::Unknown);
    project.compile_paths(std::slice::from_ref(&root));
    assert_eq!(unused(&project), named(&["card"]));
    let relations = project.relation_reads();
    assert_eq!((relations.read.len(), relations.left.len()), (1, 2), "{relations:?}");
    assert!(!relations.left.contains(&relations.read[0]), "{relations:?}");
    // Another configuration reads them.
    project.read_elsewhere(Elsewhere::Reads(relations.left.iter().cloned().collect()));
    assert_eq!(unused(&project), named(&["card"]));
    assert!(project.relation_reads().left.is_empty());
    // None does: they are unused, as in a project compiled whole.
    project.read_elsewhere(Elsewhere::Reads(relations.read.iter().cloned().collect()));
    assert_eq!(unused(&project), named(&["card", "menu", "tabs"]));
    project.read_elsewhere(Elsewhere::Nothing);
    assert_eq!(unused(&project), named(&["card", "menu", "tabs"]));
    fs::remove_dir_all(root).unwrap();
}

/// A check compiles components as the build and the editor do: a relation anchored only in a
/// template is applied, in a Vue, Svelte or Astro template and in an Angular one, inline or
/// in its `.html` file; a block's diagnostics, its own and project-wide ones, are reported in the
/// component, where its text is, and an Angular script's once.
#[test]
fn a_check_compiles_components_as_the_build_does() {
    let files = [
        (
            "toggle.styles.ts",
            "import { css, relation } from \"@kirana-style/core\"\nexport const toggle = relation(\"toggle\")\nexport const menu = relation(\"menu\")\nexport const panel = relation(\"panel\")\nexport const icon = css({ color: { base: \"red\", [toggle.within(\"[data-pressed]\")]: \"blue\" }, backgroundColor: { base: \"white\", [menu.within(\"[data-open]\")]: \"green\" }, borderColor: { base: \"gray\", [panel.within(\"[data-open]\")]: \"teal\" } })\n",
        ),
        (
            "Toggle.vue",
            "<script setup lang=\"ts\">\nimport { toggle, icon } from \"./toggle.styles\"\n</script>\n<template>\n  <Button :sx=\"[toggle.anchor]\"><i :sx=\"icon\" /></Button>\n</template>\n",
        ),
        (
            "Card.svelte",
            "<script>\nimport { css, relation } from \"@kirana-style/core\"\nconst card = relation(\"card\")\nconst tone = css({ color: { \"[data-a]\": \"red\", \"[data-b]\": \"blue\" } })\n</script>\n<div sx={[card.anchor, tone]}></div>\n",
        ),
        ("Empty.astro", "<p>No script.</p>\n"),
        (
            "menu.component.ts",
            "import { Component } from \"@angular/core\"\nimport { css } from \"@kirana-style/core\"\nimport { menu } from \"./toggle.styles\"\nconst tone = css({ color: { \"[data-a]\": \"red\", \"[data-b]\": \"blue\" } })\n@Component({ selector: \"app-menu\", template: `<div [sx]=\"[menu.anchor, tone]\"></div>` })\nexport class Menu {\n  protected readonly menu = menu\n  protected readonly tone = tone\n}\n",
        ),
        (
            "panel.component.ts",
            "import { Component } from \"@angular/core\"\nimport { panel } from \"./toggle.styles\"\n@Component({ selector: \"app-panel\", templateUrl: \"./panel.component.html\" })\nexport class Panel {\n  protected readonly panel = panel\n}\n",
        ),
        ("panel.component.html", "<section [sx]=\"panel.anchor\"></section>\n"),
        // A template no component names compiles nothing.
        ("stray.html", "<p [sx]=\"panel.anchor\"></p>\n"),
    ];
    let (root, project) = temp_project(&files);
    let (diagnostics, sources) = project.compile_paths(std::slice::from_ref(&root));
    let text = |file: &str| files.iter().find(|(name, _)| *name == file).map(|(_, text)| *text).unwrap();
    let found: Vec<(Code, &str, &str)> = diagnostics
        .iter()
        .map(|diagnostic| {
            let span = diagnostic.span.start as usize..diagnostic.span.end as usize;
            (diagnostic.code, diagnostic.file.as_str(), &text(&diagnostic.file)[span])
        })
        .collect();
    // The ties, in their scripts; the card's relation, anchored in the markup and read nowhere, where
    // its script declares it. Every other relation is anchored in a template: nothing is unanchored.
    assert_eq!(
        found,
        [
            (Code::AmbiguousPrecedence, "menu.component.ts", "color"),
            (Code::AmbiguousPrecedence, "Card.svelte", "color"),
            (Code::RelationUnused, "Card.svelte", "relation(\"card\")")
        ]
    );
    let named: Vec<&str> = sources.iter().map(|(name, _)| name.as_str()).collect();
    assert_eq!(named, ["menu.component.ts", "Card.svelte"]);
    assert_eq!(sources[1].1, text("Card.svelte"));
    fs::remove_dir_all(root).unwrap();
}

/// A project-wide diagnostic with a span gets its file's text even when the module reported nothing
/// itself, so every report can show where it is; a file whose diagnostics have no span, and a file
/// with none, keep theirs unread.
#[test]
fn a_project_wide_diagnostic_has_the_text_of_its_file() {
    let files = [
        (
            "menu.tsx",
            "import { css, relation } from \"@kirana-style/core\"\nconst menu = relation(\"menu\")\nexport const chevron = css({ rotate: { base: \"0deg\", [menu.within(\"[data-open]\")]: \"180deg\" } })\n",
        ),
        ("field.ts", "import { relation } from \"@kirana-style/core\"\nexport const field = relation(\"field\")\n"),
        ("anchor.tsx", "import { field } from \"./field\"\nexport const A = () => <div sx={field.anchor} />\n"),
        ("broken.tsx", "import { css } from \"@kirana-style/core\"\nexport const box = css({ colour: \"red\" })\n"),
        ("clean.tsx", "import { css } from \"@kirana-style/core\"\nexport const box = css({ color: \"red\" })\n"),
        (
            "a.tokens.ts",
            "import { defineTokens } from \"@kirana-style/core\"\nexport const color = defineTokens(\"color\", { x: \"red\" })\n",
        ),
        (
            "b.tokens.ts",
            "import { defineTokens } from \"@kirana-style/core\"\nexport const color = defineTokens(\"color\", { y: \"blue\" })\n",
        ),
    ];
    let (root, project) = temp_project(&files);
    // A module the session holds and the disk does not, as an editor's unsaved file is: it is
    // reported all the same, with no text to show.
    project.transform(
        &root.join("unsaved.tsx"),
        "import { css, relation } from \"@kirana-style/core\"\nconst tabs = relation(\"tabs\")\nexport const tab = css({ color: { [tabs.within(\"[data-on]\")]: \"red\" } })\n",
    );
    let (diagnostics, sources) = project.compile_paths(std::slice::from_ref(&root));
    let mut found: Vec<(Code, &str)> =
        diagnostics.iter().map(|diagnostic| (diagnostic.code, diagnostic.file.as_str())).collect();
    found.sort_unstable_by_key(|(_, file)| *file);
    assert_eq!(
        found,
        [
            (Code::TokenNamespaceCollision, "b.tokens.ts"),
            (Code::UnknownProperty, "broken.tsx"),
            (Code::RelationUnused, "field.ts"),
            (Code::RelationWithoutAnchor, "menu.tsx"),
            (Code::RelationWithoutAnchor, "unsaved.tsx"),
        ]
    );
    let named: Vec<&str> = sources.iter().map(|(name, _)| name.as_str()).collect();
    assert_eq!(named, ["broken.tsx", "field.ts", "menu.tsx"]);
    for (name, text) in &sources {
        assert_eq!(text, files.iter().find(|(file, _)| file == name).unwrap().1);
    }
    fs::remove_dir_all(root).unwrap();
}

/// A relation kept private whose readers leave its module inside an exported object is exported all
/// the same: a build that reaches the anchor and no reader says nothing. One whose anchor
/// alone leaves is read nowhere else, and a report names where it is declared.
#[test]
fn a_relation_whose_anchor_and_readers_are_exported_is_exported() {
    let axes = r#"import { css, recipe, relation, select } from "@kirana-style/core"
const ui = relation("ui")
export const axes = {
  anchor: ui.anchor,
  style: { lyra: ui.within('[data-style="lyra"]'), read: ui.within, pick: select.child },
  styled: css({ color: { [ui.within(":hover")]: "red" } }),
  sized: recipe({ variants: { size: { sm: { color: { [ui.within(":focus")]: "blue" } } } } }),
}
"#;
    let app = r#"import { axes } from "./axes"
export const App = () => <div sx={axes.anchor} />
"#;
    let (root, project) = temp_project(&[("package.json", "{\"name\":\"app\"}"), ("axes.ts", axes), ("app.tsx", app)]);
    let entry = root.join("app.tsx");
    project.transform(&entry, &fs::read_to_string(&entry).unwrap());
    let unused = |project: &Project| -> Vec<kirana_diagnostics::Diagnostic> {
        project
            .diagnostics()
            .into_iter()
            .filter(|diagnostic| diagnostic.code == kirana_diagnostics::Code::RelationUnused)
            .collect()
    };
    assert!(unused(&project).is_empty(), "{:?}", unused(&project));
    // An exported anchor alone: no other module can read the relation, so any build reports it.
    let lone = "import { relation } from \"@kirana-style/core\"\nconst ui = relation(\"ui\")\nexport const axes = { anchor: ui.anchor }\n";
    let (root, project) = temp_project(&[("package.json", "{\"name\":\"app\"}"), ("axes.ts", lone), ("app.tsx", app)]);
    let entry = root.join("app.tsx");
    project.transform(&entry, &fs::read_to_string(&entry).unwrap());
    let found = unused(&project);
    assert_eq!(found.len(), 1);
    assert_eq!(found[0].file, "axes.ts");
    let start = lone.find("relation(\"ui\")").unwrap() as u32;
    assert_eq!((found[0].span.start, found[0].span.end), (start, start + "relation(\"ui\")".len() as u32));
}

/// A question costs the sites of its line, not the length of its file: counting every site's line
/// from the file's start costs about 17 ms a question on a 6,000-line module.
#[test]
fn trace_questions_cost_their_line_not_the_file() {
    let mut source = String::from("import { css } from \"@kirana-style/core\"\n");
    for index in 0..3_000 {
        source.push_str(&format!("export const s{index} = css({{ padding: \"{index}px\",\n  color: \"red\" }})\n"));
    }
    let (root, project) = temp_project(&[("package.json", "{\"name\":\"app\"}"), ("probes.ts", &source)]);
    let queries: Vec<kirana_project::TraceQuery> = (0..3_000)
        .map(|index| kirana_project::TraceQuery {
            file: root.join("probes.ts").to_string_lossy().into_owned(),
            line: 2 + index * 2,
            property: "padding".to_owned(),
        })
        .collect();
    let started = std::time::Instant::now();
    let answers = project.trace_all(&queries);
    let took = started.elapsed();
    assert_eq!(answers.len(), 3_000);
    assert_eq!(answers[1_234].entries[0].value, "1234px");
    assert!(answers.iter().all(|answer| answer.entries.len() == 1));
    // Generous, for a debug build under coverage: counting from the file's start takes minutes.
    assert!(took < std::time::Duration::from_secs(20), "{took:?}");
    fs::remove_dir_all(root).unwrap();
}

/// A module's compile grows with its styles, not with their square: the styles a module keeps for
/// the session are found by key. Ten times the styles must take about ten times as long (9 to 12
/// measured, in a debug build beside the workspace's other tests): the bound leaves room for a
/// loaded machine and coverage, while a list searched per style takes 28 to 37.
#[test]
fn a_module_compiles_in_time_linear_in_its_styles() {
    const PROPERTIES: [&str; 6] = ["padding", "marginTop", "width", "height", "gap", "fontSize"];
    let module = |count: usize| {
        let mut source = String::from("import { css } from \"@kirana-style/core\"\nexport const styles = [\n");
        for index in 0..count {
            let property = PROPERTIES[index % PROPERTIES.len()];
            source.push_str(&format!("  css({{ {property}: \"{index:05}px\", color: \"red\" }}),\n"));
        }
        source + "]\n"
    };
    let (small, large) = (module(2_000), module(20_000));
    // A fresh session each time, so no style is answered from the one before.
    let compile = |source: &str| {
        let project = Project::new(r#"{"root":"/app"}"#, Arc::new(MemoryFs::new())).unwrap();
        let started = std::time::Instant::now();
        let result = project.transform_with(Path::new("/app/styles.ts"), source, false);
        let took = started.elapsed();
        assert!(result.diagnostics.is_empty(), "{:?}", result.diagnostics);
        took
    };
    // The fastest of three runs of each, taken in turn: a busy machine only ever adds time, and
    // the other tests running beside this one slow both sizes alike.
    let (mut fastest_small, mut fastest_large) = (std::time::Duration::MAX, std::time::Duration::MAX);
    for _ in 0..3 {
        fastest_small = fastest_small.min(compile(&small));
        fastest_large = fastest_large.min(compile(&large));
    }
    let ratio = fastest_large.as_secs_f64() / fastest_small.as_secs_f64();
    assert!(ratio < 20.0, "20,000 styles took {ratio:.1} times as long as 2,000");
}

/// The stylesheet is written from an atom index kept as records change, not from a walk of
/// every module. After edits and removals it is the stylesheet a fresh session writes for the
/// modules left, byte for byte: shared atoms, the first module's copy of a class, unfolds two
/// modules share, and a theme's marker dependency.
#[test]
fn the_atom_index_writes_what_a_fresh_session_writes() {
    let tokens = "import { defineTokens } from \"@kirana-style/core\"\nexport const theme = defineTokens(\"theme\", { ink: \"black\" }, { variable: true })\n";
    let module = |colour: &str, extra: &str| {
        format!(
            "import {{ css, cx, defineTheme }} from \"@kirana-style/core\"\nimport {{ theme }} from \"./tokens\"\nexport const box = css({{ color: \"{colour}\", padding: \"1rem\" }})\nexport const pick = (on: boolean) => cx(box, on && css({{ paddingTop: null }}))\n{extra}\n"
        )
    };
    // A shorthand unfolded on two targets, and one on a target nothing unfolds.
    let themed = "export const dark = defineTheme(theme, { ink: \"white\" })\nexport const shade = (on: boolean) => cx(css({ \"::before\": { padding: \"2px\" }, \"::after\": { padding: \"3px\" } }), on && css({ \"::before\": { paddingTop: null } }))";
    let (root, project) = temp_project(&[("package.json", "{\"name\":\"app\"}"), ("tokens.ts", tokens)]);
    let path = |name: &str| root.join(name);
    project.transform(&path("a.ts"), &module("red", themed));
    project.transform(&path("b.ts"), &module("red", ""));
    project.transform(&path("c.ts"), &module("blue", ""));
    project.transform(&path("d.ts"), &module("green", ""));
    // An edit keeps one class of the old record and drops another; a removal drops an unfold one
    // other module still has.
    project.transform(&path("b.ts"), &module("green", ""));
    assert!(project.remove(&path("c.ts")));
    // A module earlier in path order now writes classes later ones wrote first.
    project.transform(&path("0.ts"), &module("green", ""));
    let fresh = |files: &[(&str, String)]| {
        let (other, project) = temp_project(&[("package.json", "{\"name\":\"app\"}"), ("tokens.ts", tokens)]);
        for (name, source) in files {
            project.transform(&other.join(name), source);
        }
        let css = project.stylesheet(false);
        fs::remove_dir_all(other).unwrap();
        css
    };
    let left = [
        ("0.ts", module("green", "")),
        ("a.ts", module("red", themed)),
        ("b.ts", module("green", "")),
        ("d.ts", module("green", "")),
    ];
    assert_eq!(project.stylesheet(false), fresh(&left));
    // Every module gone: nothing left of them.
    for name in ["a.ts", "0.ts", "b.ts", "d.ts"] {
        assert!(project.remove(&path(name)));
    }
    assert_eq!(project.stylesheet(false), fresh(&[]));
    fs::remove_dir_all(root).unwrap();
}

/// A style written out in full compiles once a session, wherever it is written; one that
/// reports, reads a name or names an emitted rule compiles where it is written.
#[test]
fn a_style_written_out_in_full_compiles_once_a_session() {
    let tokens = "import { defineTokens } from \"@kirana-style/core\"\nexport const size = defineTokens(\"size\", { gap: \"2px\" }, { variable: true })\n";
    let (root, project) = temp_project(&[("package.json", "{\"name\":\"app\"}"), ("tokens.ts", tokens)]);
    let compile = |name: &str, source: &str| project.transform(&root.join(name), source);
    let variable = {
        let out = compile("tokens.ts", tokens).code.unwrap();
        let start = out.find("var(").unwrap() + 4;
        out[start..start + out[start..].find(')').unwrap()].to_owned()
    };
    let styles = |project: &Project| project.work().styles;
    let full = "{ color: \"red\", zIndex: -1, opacity: 0.5, inset: `0`, padding: { base: \"4px\", \":hover\": null }, \"--x\": \"1px\" }";
    let a = format!(
        "import {{ css }} from \"@kirana-style/core\"\nexport const a = css({full})\nexport const none = css()\n"
    );
    let first = compile("a.ts", &a);
    assert_eq!(first.diagnostics, []);
    assert_eq!(styles(&project), 0);
    // The same style in another module, twice, after other code: answered, and written the same.
    let b = format!(
        "import {{ css }} from \"@kirana-style/core\"\n\nconst pad = 1\nexport const b = css({full})\nexport const c = css({full})\nexport const two = css({full}, {full})\n"
    );
    let second = compile("b.ts", &b);
    // Both arguments are the key of a call that has two.
    assert_eq!(styles(&project), 2);
    let a_class = &first.code.as_deref().unwrap()[first.code.as_deref().unwrap().find("const a = ").unwrap()..];
    let b_class = &second.code.as_deref().unwrap()[second.code.as_deref().unwrap().find("const b = ").unwrap()..];
    assert_eq!(
        a_class.lines().next().unwrap().replace("const a", ""),
        b_class.lines().next().unwrap().replace("const b", "")
    );
    // Each of these compiles where it is written: a report keeps its place, a spread, an operator
    // or a global is evaluated, a variable's emitted name is looked up. A binding read and a
    // computed key are kept too, each written once here.
    let others = format!(
        "import {{ css }} from \"@kirana-style/core\"\nconst hover = \":hover\"\nconst more = {{ color: \"blue\" }}\nexport const d = css({{ colr: \"red\" }})\nexport const e = css({{ colr: \"red\" }})\nexport const f = css({{ color: hover }})\nexport const g = css({{ ...more }})\nexport const h = css({{ color: {{ [hover]: \"red\" }} }})\nexport const i = css({{ gap: \"var({variable})\" }})\nexport const j = css({{ gap: \"var({variable})\" }})\nexport const k = css(...[more])\nexport const l = css({{ m() {{ return 1 }} }})\nexport const m = css({{ get n() {{ return 1 }} }})\nexport const n = css({{ color }})\nexport const o = css({{ margin: -hover }})\nexport const p = css({{ [\"color\"]: \"red\" }})\n"
    );
    let third = compile("c.ts", &others);
    assert_eq!(styles(&project), 2);
    let unknown: Vec<u32> =
        third.diagnostics.iter().filter(|d| d.code == Code::UnknownProperty).map(|d| d.span.start).collect();
    assert_eq!(unknown.len(), 2, "{:?}", third.diagnostics);
    assert_ne!(unknown[0], unknown[1]);
    // Marked names are another key.
    project.mark_dense();
    compile("d.ts", &a);
    assert_eq!(styles(&project), 2);
    compile("e.ts", &a);
    assert_eq!(styles(&project), 3);
    fs::remove_dir_all(root).unwrap();
}

/// A style that reads tokens from another module compiles once a session while they hold the
/// values it compiled with, and so does a recipe: an edit of the module's comment answers
/// both from the session. The module still depends on the tokens' module, which an edit there
/// compiles again with the new value. The same source reading other values compiles on its own.
#[test]
fn a_style_reading_tokens_compiles_once_while_they_hold() {
    let tokens = |red: &str| {
        format!(
            "import {{ defineTokens }} from \"@kirana-style/core\"\nexport const color = defineTokens(\"color\", {{ red: {{ 500: \"{red}\" }}, blue: {{ 500: \"#00f\" }} }})\n"
        )
    };
    let reads = |dark: &str, edit: &str| {
        format!(
            "import {{ css, recipe }} from \"@kirana-style/core\"\nimport {{ color }} from \"./tokens\"\nconst dark = \"{dark}\"\nexport const a = css({{ color: color.red[500], borderColor: color.blue[\"500\"], backgroundColor: {{ base: color.red[500], [dark]: color.blue[500] }} }})\nexport const r = recipe({{ base: {{ color: color.red[500] }}, variants: {{ tone: {{ blue: {{ color: color.blue[500] }} }} }} }})\n// {edit}\n"
        )
    };
    let (root, project) = temp_project(&[("package.json", "{\"name\":\"app\"}"), ("tokens.ts", &tokens("#f00"))]);
    let (a, b) = (root.join("a.ts"), root.join("b.ts"));
    let styles = |project: &Project| project.work().styles;
    let print = "@media print";
    let first = project.transform(&a, &reads(print, "1"));
    assert_eq!(first.diagnostics, []);
    assert_eq!(styles(&project), 0);
    // An edit elsewhere in the module: the style and the recipe answered, the output the same.
    let second = project.transform(&a, &reads(print, "2"));
    assert_eq!(styles(&project), 2);
    assert_eq!(first.code.unwrap().replace("// 1", ""), second.code.unwrap().replace("// 2", ""));
    // Answered, the module still read the tokens: an edit there compiles it again.
    fs::write(root.join("tokens.ts"), tokens("#0f0")).unwrap();
    assert_eq!(project.invalidate(&root.join("tokens.ts")), std::slice::from_ref(&a));
    project.transform(&a, &reads(print, "3"));
    assert_eq!(styles(&project), 2);
    let sheet = project.stylesheet(false);
    assert!(sheet.contains("#0f0") && !sheet.contains("#f00"), "{sheet}");
    // The same source, with its own `dark`: the style compiled, under its own condition, and kept
    // in place of the other's; the recipe, which reads only the tokens, answered.
    project.transform(&b, &reads("@media screen", "3"));
    assert_eq!(styles(&project), 3);
    assert!(project.stylesheet(false).contains("@media screen"));
    project.transform(&b, &reads("@media screen", "4"));
    assert_eq!(styles(&project), 5);
    // A binding known only at runtime, a member of a literal and a key computed by an operator
    // compile where they are written.
    let others = "import { css } from \"@kirana-style/core\"\nimport { color } from \"./tokens\"\nconst pick = Math.random() > 0.5 ? \"red\" : \"blue\"\nexport const c = css({ color: pick })\nexport const d = css({ opacity: [1][0] })\nexport const e = css({ color: color.red[400 + 100] })\nexport const f = css({ [\"col\" + \"or\"]: \"red\" })\n";
    for _ in 0..2 {
        project.transform(&root.join("c.ts"), others);
    }
    assert_eq!(styles(&project), 5);
    fs::remove_dir_all(root).unwrap();
}

/// A long session keeps what its modules define and import now, not everything they ever did: an
/// edited keyframes block's old name leaves the registry, a removed module's names go with it, and
/// an import a module drops no longer compiles it again.
#[test]
fn a_long_session_keeps_only_what_modules_still_define_and_import() {
    let frames = |to: &str| {
        format!(
            "import {{ css, keyframes }} from \"@kirana-style/core\"\nexport const spin = keyframes({{ from: {{ opacity: 0 }}, to: {{ opacity: {to} }} }})\nexport const a = css({{ animationName: spin }})\n"
        )
    };
    let (root, project) =
        temp_project(&[("package.json", "{\"name\":\"app\"}"), ("helper.ts", "export const gap = \"1px\"\n")]);
    let anim = root.join("anim.ts");
    let first = project.transform(&anim, &frames("1")).code.unwrap();
    let name = |code: &str| {
        let at = code.find("spin = ").unwrap() + 8;
        code[at..at + code[at..].find('"').unwrap()].to_owned()
    };
    let old = name(&first);
    // A style naming the keyframes by their emitted name finds them while they are defined.
    let reader = root.join("reader.ts");
    let reads = format!(
        "import {{ css }} from \"@kirana-style/core\"\nexport const b = css({{ animationName: \"{old}\", color: \"red\" }})\n"
    );
    project.transform(&reader, &reads);
    assert!(project.stylesheet(false).contains(&format!("@keyframes {old}")));
    // Edited: the old name is defined nowhere, so a module compiled now does not bring it back.
    let edited = project.transform(&anim, &frames("0.5")).code.unwrap();
    assert_ne!(name(&edited), old);
    project.transform(&reader, &reads.replace("red", "blue"));
    assert!(!project.stylesheet(false).contains(&format!("@keyframes {old}")), "{}", project.stylesheet(false));
    // Removed: its names go too.
    let current = name(&edited);
    project.remove(&anim);
    let reads_current = reads.replace(&old, &current);
    project.transform(&reader, &reads_current);
    assert!(!project.stylesheet(false).contains(&format!("@keyframes {current}")));

    // An import dropped: an edit of the file it named no longer compiles the module again.
    let user = root.join("user.ts");
    let importing =
        "import { css } from \"@kirana-style/core\"\nimport { gap } from \"./helper\"\nexport const c = css({ gap })\n";
    project.transform(&user, importing);
    assert_eq!(project.invalidate(&root.join("helper.ts")), std::slice::from_ref(&user));
    project.transform(&user, importing);
    project.transform(&user, "import { css } from \"@kirana-style/core\"\nexport const c = css({ gap: \"2px\" })\n");
    assert_eq!(project.invalidate(&root.join("helper.ts")), Vec::<PathBuf>::new());
    // Nor does one a module that stopped carrying styles, or one that no longer parses, had.
    project.transform(&user, importing);
    project.transform(&user, "export const plain = 1\n");
    assert_eq!(project.invalidate(&root.join("helper.ts")), Vec::<PathBuf>::new());
    project.transform(&user, importing);
    project.transform(&user, "import { css } from \"@kirana-style/core\"\nexport const c = css({ gap: \n");
    assert_eq!(project.invalidate(&root.join("helper.ts")), Vec::<PathBuf>::new());
    project.transform(&user, importing);
    project.remove(&user);
    assert_eq!(project.invalidate(&root.join("helper.ts")), Vec::<PathBuf>::new());
    fs::remove_dir_all(root).unwrap();
}

/// The session's styles written out in full are bounded: past 16,384 the cache starts over, so an
/// editor typing styles does not keep every keystroke.
#[test]
fn styles_written_out_in_full_are_kept_up_to_a_bound() {
    let (root, project) = temp_project(&[("package.json", "{\"name\":\"app\"}")]);
    let style = |index: usize| format!("css({{ color: \"#{index:06x}\" }})");
    let mut many = String::from("import { css } from \"@kirana-style/core\"\n");
    for index in 0..=16_384 {
        many += &format!("export const s{index} = {}\n", style(index));
    }
    project.transform(&root.join("many.ts"), &many);
    assert_eq!(project.work().styles, 0);
    let again = |index: usize| {
        project.transform(
            &root.join("again.ts"),
            &format!("import {{ css }} from \"@kirana-style/core\"\nexport const x = {}\n", style(index)),
        );
        project.work().styles
    };
    // The last one kept, the first one dropped when the cache started over.
    assert_eq!(again(16_384), 1);
    assert_eq!(again(0), 1);
    fs::remove_dir_all(root).unwrap();
}

/// `unsplittable-shorthand` is reported once per property and value in a module, with a count. A
/// repeat that only counts is still a report: the style is not answered from the session, so
/// another module writing the same `css()` gets its own warning.
#[test]
fn a_repeated_unsplittable_value_is_reported_once_in_each_module() {
    let style = "css({ borderColor: \"var(--divider)\" })";
    let a =
        format!("import {{ css }} from \"@kirana-style/core\"\nexport const x = {style}\nexport const y = {style}\n");
    let b = format!("import {{ css }} from \"@kirana-style/core\"\nexport const z = {style}\n");
    let (root, project) = temp_project(&[("package.json", "{\"name\":\"app\"}")]);
    let warnings = |name: &str, source: &str| -> Vec<String> {
        project
            .transform(&root.join(name), source)
            .diagnostics
            .into_iter()
            .filter(|diagnostic| diagnostic.code == kirana_diagnostics::Code::UnsplittableShorthand)
            .map(|diagnostic| diagnostic.message)
            .collect()
    };
    let first = warnings("a.ts", &a);
    assert_eq!(first.len(), 1, "{first:?}");
    assert!(first[0].ends_with("(2 declarations in this module write border-color: var(--divider))"), "{first:?}");
    assert_eq!(warnings("b.ts", &b).len(), 1);
    fs::remove_dir_all(root).unwrap();
}

/// How an entry was written is recorded only for `export --definitions`, which alone reads
/// it: a build pays nothing for a record per declaration. The export turns the record on, compiles
/// again what the session evaluated without it, and asking again changes nothing.
#[test]
fn written_records_are_kept_only_for_the_export_that_reads_them() {
    let (root, project) = temp_project(&[(
        "src/a.ts",
        "import { css } from \"@kirana-style/core\"\nexport const a = css({ color: \"red\", padding: { \":hover\": \"1px\" } })\n",
    )]);
    let path = root.join("src/a.ts");
    // A build: compiled before any export, without the record.
    project.transform(&path, &fs::read_to_string(&path).unwrap());
    let without = project.design_system_with(std::slice::from_ref(&root), false);
    assert!(without.styles.is_none());
    // Asked straight for the definitions: compiled again, with the record.
    let design = project.design_system_with(std::slice::from_ref(&root), true);
    let styles = design.styles.as_ref().expect("definitions asked for");
    let entries: Vec<_> = styles.iter().flat_map(|style| style.definition.entries.iter()).collect();
    assert!(!entries.is_empty());
    assert!(entries.iter().all(|entry| entry.path.is_some()), "{entries:#?}");
    // The whole export, and again: the record is on already and stays.
    let (first, _) = project.export(std::slice::from_ref(&root), true);
    let (second, _) = project.export(std::slice::from_ref(&root), true);
    assert_eq!(first, second);
    assert_eq!(first["styles"][0]["entries"][0]["path"], serde_json::json!(["color"]));
    fs::remove_dir_all(root).unwrap();
}

/// A compile that leaves the records, token groups and declarations as they were keeps the revision,
/// so the stylesheet, the project check and the dense codes computed before it hold: a module with no
/// styles compiled for the first time, and one compiled again to the record it had.
#[test]
fn a_compile_that_changes_nothing_keeps_the_revision() {
    let box_ = "import { css } from \"@kirana-style/core\"\nexport const box = css({ padding: \"1px\" })\n";
    let plain = "import { cx } from \"@kirana-style/core\"\nexport const join = (a: string, b: string) => cx(a, b)\n";
    let (root, project) = temp_project(&[("package.json", "{\"name\":\"app\"}")]);
    let (box_path, plain_path) = (root.join("box.ts"), root.join("plain.ts"));
    project.transform(&box_path, box_);
    let revision = project.revision();
    project.transform(&plain_path, plain);
    project.transform(&box_path, box_);
    project.transform(&plain_path, plain);
    assert_eq!(project.revision(), revision);
    // A record that changes still moves it, an empty one compiled to styles as one with styles.
    project.transform(&box_path, &box_.replace("1px", "2px"));
    assert!(project.revision() > revision);
    assert!(project.stylesheet(false).contains("padding: 2px"));
    let revision = project.revision();
    project.transform(
        &plain_path,
        &format!("{plain}export const pad = css({{ margin: \"3px\" }})\n").replace("{ cx }", "{ css, cx }"),
    );
    assert!(project.revision() > revision);
    assert!(project.stylesheet(false).contains("margin: 3px"));
    fs::remove_dir_all(root).unwrap();
}

/// A module that defined something and defines nothing now moves the revision when it compiles
/// again: what it declared leaves the session's registries and the token list.
#[test]
fn a_module_that_stops_defining_moves_the_revision() {
    let variable = "import { defineTokens } from \"@kirana-style/core\"\nexport const t = defineTokens(\"t\", { x: { value: \"1px\", variable: true } })\n";
    let inlined = "import { defineTokens } from \"@kirana-style/core\"\nexport const space = defineTokens(\"space\", { 1: \"1px\" })\n";
    let frames = "import { keyframes } from \"@kirana-style/core\"\nexport const spin = keyframes({ to: { rotate: \"1turn\" } })\n";
    let nothing = "import { css } from \"@kirana-style/core\"\nexport const none = 1\n";
    let (root, project) = temp_project(&[("package.json", "{\"name\":\"app\"}")]);
    let listed = |project: &Project, name: &str| project.tokens().iter().any(|token| token.file == name);
    for (name, source, token) in
        [("variable.ts", variable, true), ("inlined.ts", inlined, true), ("frames.ts", frames, false)]
    {
        let path = root.join(name);
        project.transform(&path, source);
        assert_eq!(listed(&project, name), token, "{name}");
        let revision = project.revision();
        project.transform(&path, nothing);
        assert!(project.revision() > revision, "{name}");
        assert!(!listed(&project, name), "{name}");
        // Declaring nothing again changes nothing.
        let revision = project.revision();
        project.transform(&path, nothing);
        assert_eq!(project.revision(), revision, "{name}");
    }
    // Keyframes a module defined when an import evaluated it, which its own first compile, to an
    // empty record, takes back.
    fs::write(root.join("spin.ts"), frames).unwrap();
    let reader = "import { css } from \"@kirana-style/core\"\nimport { spin } from \"./spin\"\nexport const a = css({ animationName: spin })\n";
    project.transform(&root.join("reader.ts"), reader);
    let revision = project.revision();
    project.transform(&root.join("spin.ts"), nothing);
    assert!(project.revision() > revision);
    fs::remove_dir_all(root).unwrap();
}

/// The token groups a module reads are the project check's: a compile that changes them moves the
/// revision even when the module's record is the same, and the check says so.
#[test]
fn a_compile_that_changes_the_groups_in_use_moves_the_revision() {
    let tokens = "import { defineTokens } from \"@kirana-style/core\"\nexport const theme = defineTokens(\"theme\", { background: { value: \"white\", variable: true } })\n";
    let alone = "import { css } from \"@kirana-style/core\"\nexport const box = css({ color: \"red\" })\n";
    let reads = format!(
        "{alone}import {{ theme }} from \"./tokens\"\nimport {{ theme as other }} from \"./registry/tokens\"\nexport const both = [theme, other]\n"
    );
    let (root, project) = temp_project(&[
        ("package.json", "{\"name\":\"app\"}"),
        ("tokens.ts", tokens),
        ("registry/package.json", "{\"name\":\"@workspace/registry\"}"),
        ("registry/tokens.ts", tokens),
    ]);
    let shared = |project: &Project| project.diagnostics().iter().any(|d| d.code == Code::TokenNamespaceShared);
    let path = root.join("input.ts");
    // Both token modules evaluated and cached first: later compiles evaluate nothing again.
    project.transform(&path, &reads);
    assert!(shared(&project));
    for (source, expected) in [(alone, false), (reads.as_str(), true)] {
        let revision = project.revision();
        project.transform(&path, source);
        assert!(project.revision() > revision, "{source}");
        assert_eq!(shared(&project), expected, "{source}");
    }
    fs::remove_dir_all(root).unwrap();
}

/// Dense codes follow a module whose record changes after a compile of it that changed none.
#[test]
fn dense_codes_follow_a_change_after_a_compile_that_changed_nothing() {
    let first = "import { css } from \"@kirana-style/core\"\nexport const a = css({ padding: \"1px\" })\n";
    let second = "import { css } from \"@kirana-style/core\"\nexport const a = css({ margin: \"9px\" })\n";
    let (root, project) = temp_project(&[("package.json", "{\"name\":\"app\"}")]);
    project.mark_dense();
    let a = project.transform(&root.join("a.ts"), first).code.unwrap();
    project.dense_chunk(&a);
    project.transform(&root.join("a.ts"), first);
    project.transform(&root.join("a.ts"), second);
    let css = project.stylesheet(true);
    let rule = |css: &str| css.split('}').find(|rule| rule.contains("margin:9px")).unwrap().to_owned();
    assert_ne!(rule(&project.dense_rename(&css)), rule(&css));
    fs::remove_dir_all(root).unwrap();
}

/// A `nearest()` read reads its own relation and each relation it names in `outside` (KRN-CAS-005,
/// D-136): an `outside` relation whose anchor is never applied is `relation-without-anchor` at the
/// read, and one read only that way is not `relation-unused`.
#[test]
fn a_nearest_read_reads_the_relations_outside_it() {
    let relations = "import { relation } from \"@kirana-style/core\"\nexport const card = relation(\"card\")\nexport const content = relation(\"content\")\nexport const footer = relation(\"footer\")\n";
    let reader = "import { css } from \"@kirana-style/core\"\nimport { card, content, footer } from \"./relations\"\nexport const part = css({ padding: { [card.nearest({ outside: [content, footer] })]: \"1rem\" } })\nexport const Page = () => <div sx={card.anchor}><section sx={content.anchor}><p sx={part} /></section></div>\n";
    let (root, project) = temp_project(&[("relations.ts", relations), ("page.tsx", reader)]);
    project.transform(&root.join("relations.ts"), relations);
    project.transform(&root.join("page.tsx"), reader);
    let found: Vec<(Code, String)> = project
        .diagnostics()
        .into_iter()
        .filter(|diagnostic| matches!(diagnostic.code, Code::RelationWithoutAnchor | Code::RelationUnused))
        .map(|diagnostic| (diagnostic.code, diagnostic.message))
        .collect();
    assert_eq!(
        found,
        [(Code::RelationWithoutAnchor, "relation \"footer\" is read but its anchor is never applied".to_owned())]
    );
    fs::remove_dir_all(root).unwrap();
}

/// The bound `nearest` leaving a module exports its relation, as the bound `within` does: a build that
/// reaches the anchor and no reader says nothing.
#[test]
fn a_relation_whose_nearest_read_is_exported_is_exported() {
    let axes = "import { relation } from \"@kirana-style/core\"\nconst ui = relation(\"ui\")\nexport const axes = { anchor: ui.anchor, read: ui.nearest }\n";
    let app = "import { axes } from \"./axes\"\nexport const App = () => <div sx={axes.anchor} />\n";
    let (root, project) = temp_project(&[("package.json", "{\"name\":\"app\"}"), ("axes.ts", axes), ("app.tsx", app)]);
    project.transform(&root.join("app.tsx"), app);
    let unused: Vec<_> =
        project.diagnostics().into_iter().filter(|diagnostic| diagnostic.code == Code::RelationUnused).collect();
    assert!(unused.is_empty(), "{unused:?}");
    fs::remove_dir_all(root).unwrap();
}

/// The custom property a `nearest()` read is published in is a definition like a variable token's:
/// a dense build gives it a code, in the anchors' rules and the reader's query alike (D-084, D-136).
#[test]
fn a_nearest_read_is_renamed_in_a_dense_build() {
    let page = "import { css, relation } from \"@kirana-style/core\"\nconst tone = relation(\"tone\")\nexport const surface = css(tone.anchor)\nexport const text = css({ color: { [tone.nearest(\"[data-tone=dark]\")]: \"white\" } })\n";
    let (root, project) = temp_project(&[("package.json", "{\"name\":\"app\"}"), ("page.ts", page)]);
    project.mark_dense();
    project.transform(&root.join("page.ts"), page);
    let css = project.stylesheet(true);
    let property = css.split("style(").nth(1).and_then(|rest| rest.split(':').next()).unwrap().to_owned();
    assert!(property.starts_with("--kv") && css.matches(property.as_str()).count() == 3, "{css}");
    let dense = project.dense_stylesheet(&css, &[]);
    assert!(!dense.contains(property.as_str()) && dense.contains("@container style(--kv0:1)"), "{dense}");
    assert_eq!(dense.matches("--kv0:").count(), 3, "{dense}");
    fs::remove_dir_all(root).unwrap();
}

/// A style query cannot be lowered: for targets below the floor it is written as it is, and the rest
/// of the stylesheet is still lowered (KRN-OUT-002, D-136).
#[test]
fn a_nearest_read_is_kept_when_the_stylesheet_is_lowered() {
    let page = "import { css, relation } from \"@kirana-style/core\"\nconst tone = relation(\"tone\")\nexport const surface = css(tone.anchor)\nexport const text = css({ color: { [tone.nearest(\"[data-tone=dark]\")]: \"oklch(70% 0.1 200)\" } })\n";
    let root = std::env::temp_dir().join(format!("kirana-project-{}-{}", std::process::id(), rand_suffix()));
    fs::create_dir_all(&root).unwrap();
    fs::write(root.join("page.ts"), page).unwrap();
    let config = format!(r#"{{"root":{:?},"targets":{{"chrome":"100"}}}}"#, root.to_string_lossy());
    let project = Project::new(&config, Arc::new(OsFs)).unwrap();
    project.transform(&root.join("page.ts"), page);
    let css = project.stylesheet(true);
    assert!(css.contains("@container style(--kv") && !css.contains("oklch"), "{css}");
    fs::remove_dir_all(root).unwrap();
}
