use std::fs;
use std::path::PathBuf;

fn temp(files: &[(&str, &[u8])]) -> PathBuf {
    let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
    let root = std::env::temp_dir().join(format!("kirana-cli-{}-{stamp}", std::process::id()));
    for (name, contents) in files {
        let path = root.join(name);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, contents).unwrap();
    }
    root
}

fn run(args: &[&str]) -> (i32, String) {
    let mut out = Vec::new();
    let mut all = vec!["kirana-style".to_owned()];
    all.extend(args.iter().map(|arg| (*arg).to_owned()));
    let code = kirana_cli::run(&all, &mut out);
    (code, String::from_utf8(out).unwrap())
}

const STYLE: &[u8] = b"import { css } from \"@kirana-style/core\"\nexport const box = css({\n  color: { base: \"black\", \":hover\": \"red\" },\n})\n";
const BROKEN: &[u8] = b"import { css } from \"@kirana-style/core\"\nexport const box = css({ colour: \"red\" })\n";

#[test]
fn verbatim_windows_paths_become_plain() {
    use kirana_cli::plain_path;
    assert_eq!(plain_path(PathBuf::from(r"\\?\D:\a\app.tsx")), PathBuf::from(r"D:\a\app.tsx"));
    assert_eq!(plain_path(PathBuf::from(r"\\?\UNC\server\share")), PathBuf::from(r"\\?\UNC\server\share"));
    assert_eq!(plain_path(PathBuf::from("/home/app.tsx")), PathBuf::from("/home/app.tsx"));
}

#[test]
fn a_module_named_through_dot_dot_is_the_module_its_importers_resolve() {
    let root = temp(&[
        ("app/src/a.tsx", b"import { css } from \"@kirana-style/core\"\nimport { space } from \"../../lib/tokens\"\nexport const box = css({ padding: space.x })\n"),
        ("lib/tokens.ts", b"import { defineTokens } from \"@kirana-style/core\"\nexport const space = defineTokens(\"space\", { x: \"1rem\" }, { variable: true })\n"),
    ]);
    let config = format!(r#"{{"root":{:?}}}"#, root.join("app").to_string_lossy());
    let lib = root.join("app/../lib").to_string_lossy().into_owned();
    let src = root.join("app/src").to_string_lossy().into_owned();
    let (code, output) = run(&["--config-json", &config, "check", &src, &lib, "--format", "json"]);
    assert_eq!((code, output.trim()), (0, "[]"));
    fs::remove_dir_all(root).unwrap();
}

/// A diagnostic about a file in another package of the workspace names it from the project root, as
/// its file and in its message, in every format and in the bug report: a CI log or an issue never
/// carries the folders above the project.
#[test]
fn files_outside_the_root_are_named_from_it() {
    let root = temp(&[
        ("app/package.json", b"{\"name\":\"app\"}"),
        ("app/src/tokens.ts", b"import { defineTokens } from \"@kirana-style/core\"\nexport const theme = defineTokens(\"theme\", { ink: \"black\" })\n"),
        (
            "app/src/menu.tsx",
            b"import { css } from \"@kirana-style/core\"\nimport { theme } from \"./tokens\"\nimport { theme as shared } from \"../../lib/tokens\"\nimport { menu } from \"../../lib/markers\"\nconst box = css({ color: theme.ink, background: shared.paper })\nexport const Menu = () => <div sx={[menu.anchor, box]} />\n",
        ),
        ("lib/package.json", b"{\"name\":\"@acme/lib\"}"),
        ("lib/tokens.ts", b"import { defineTokens } from \"@kirana-style/core\"\nexport const theme = defineTokens(\"theme\", { paper: \"white\" })\n"),
        ("lib/markers.ts", b"import { relation } from \"@kirana-style/core\"\nexport const menu = relation(\"menu\")\n"),
    ]);
    let root = fs::canonicalize(root).unwrap();
    let absolute = root.to_string_lossy().into_owned();
    let config = format!(r#"{{"root":{:?}}}"#, root.join("app").to_string_lossy());
    let (code, human) = run(&["--config-json", &config, "check"]);
    assert_eq!(code, 0, "{human}");
    assert!(human.contains(" is also declared by \"@acme/lib\" in ../lib/tokens.ts: the two stay apart"), "{human}");
    assert!(human.contains("relation \"menu\" is anchored but never read\n   ╭─[../lib/markers.ts:2:21]\n"), "{human}");
    let (_, json) = run(&["--config-json", &config, "check", "--format", "json"]);
    let diagnostics: serde_json::Value = serde_json::from_str(&json).unwrap();
    let files: Vec<&str> =
        diagnostics.as_array().unwrap().iter().map(|diagnostic| diagnostic["file"].as_str().unwrap()).collect();
    assert_eq!(files, ["src/tokens.ts", "../lib/markers.ts"]);
    let (_, report) = run(&["--config-json", &config, "report"]);
    assert!(report.contains("\"first\": \"../lib/markers.ts:2:21\""), "{report}");
    for output in [&human, &json, &report] {
        assert!(!output.contains(&absolute), "{output}");
    }
    fs::remove_dir_all(root).unwrap();
}

/// `build --source-map` writes `<out>.map` beside the stylesheet and names it at the stylesheet's end;
/// without the flag nothing else is written and the stylesheet is the same.
#[test]
fn builds_write_a_source_map_when_asked() {
    let root = temp(&[("src/a.tsx", STYLE)]);
    let config = format!(r#"{{"root":{:?}}}"#, root.to_string_lossy());
    let src = root.join("src").to_string_lossy().into_owned();
    let out = root.join("dist/out.css");
    let map = root.join("dist/out.css.map");
    let target = out.to_string_lossy().into_owned();
    for minify in [false, true] {
        let flags: &[&str] = if minify { &["--minify"] } else { &[] };
        let (code, output) = run(&[&["--config-json", &config, "build", &src, "--out", &target], flags].concat());
        assert_eq!(code, 0, "{output}");
        let plain = fs::read_to_string(&out).unwrap();
        assert!(!map.exists());
        let (code, output) =
            run(&[&["--config-json", &config, "build", &src, "--out", &target, "--source-map"], flags].concat());
        assert_eq!(code, 0, "{output}");
        let mapped = fs::read_to_string(&out).unwrap();
        let comment = "/*# sourceMappingURL=out.css.map */\n";
        assert_eq!(mapped, format!("{plain}{}{comment}", if minify { "\n" } else { "" }));
        let json: serde_json::Value = serde_json::from_str(&fs::read_to_string(&map).unwrap()).unwrap();
        assert_eq!(json["file"], "out.css");
        assert_eq!(json["sources"], serde_json::json!(["../src/a.tsx"]));
        assert_eq!(json["sourcesContent"][0].as_str().unwrap().as_bytes(), STYLE);
        // The base rule maps to its `base` key, line 2, column 11 (`AEW`: the first source, two lines
        // down, 11 columns in), and the `:hover` rule to its `":hover"` key, 15 columns on (`AAe`).
        let mappings = json["mappings"].as_str().unwrap();
        assert!(mappings.contains("AEW,") || mappings.contains("AEW;"), "{json}");
        assert!(mappings.contains("AAe"), "{json}");
        fs::remove_file(&map).unwrap();
    }
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn builds_checks_and_traces() {
    let root = temp(&[
        ("src/a.tsx", STYLE),
        ("src/types.d.ts", b"export {}"),
        ("src/readme.md", b"# not a script"),
        ("src/node_modules/dep/index.js", b"export const x = 1"),
        ("src/dist/out.js", b"export const x = 1"),
        ("src/.hidden/x.js", b"export const x = 1"),
    ]);
    let config = format!(r#"{{"root":{:?}}}"#, root.to_string_lossy());
    let src = root.join("src").to_string_lossy().into_owned();
    let out = root.join("out.css").to_string_lossy().into_owned();

    let (code, output) = run(&["--config-json", &config, "build", &src, "--out", &out, "--minify"]);
    assert_eq!(code, 0, "{output}");
    assert!(fs::read_to_string(&out).unwrap().contains("color:black"));
    assert!(output.contains("0 diagnostic(s)"));
    // No path builds the project root, as `check` checks it; a path that does not exist fails.
    fs::remove_file(&out).unwrap();
    let (code, output) = run(&["--config-json", &config, "build", "--out", &out]);
    assert_eq!(code, 0, "{output}");
    assert!(fs::read_to_string(&out).unwrap().contains("color: black"));
    let missing = root.join("scr").to_string_lossy().into_owned();
    let (code, output) = run(&["--config-json", &config, "build", &src, &missing, "--out", &out]);
    assert_eq!((code, output), (2, format!("kirana-style build: {missing} does not exist\n")));

    let (code, output) = run(&["--config-json", &config, "check", &src, "--format", "json"]);
    assert_eq!((code, output.trim()), (0, "[]"));

    let file = root.join("src/a.tsx").to_string_lossy().into_owned();
    let (code, output) = run(&["--config-json", &config, "trace", &format!("{file}:3"), "color"]);
    assert_eq!(code, 0, "{output}");
    assert!(output.contains("✓ red"));
    let (code, output) = run(&["--config-json", &config, "trace", &format!("{file}:1"), "maxWidth"]);
    assert_eq!(code, 1);
    assert!(output.contains("no maxWidth declarations"));
    let (code, output) = run(&["--config-json", &config, "trace", "no-line-number", "color"]);
    assert_eq!(code, 2);
    assert!(output.contains("expected <file>:<line>"));
    let (code, output) = run(&["--config-json", &config, "trace", "file.tsx:x", "color"]);
    assert_eq!(code, 2);
    assert!(output.contains("expected <file>:<line>"));
    let (code, _) =
        run(&["--config-json", &config, "trace", &format!("{}:1", root.join("missing.tsx").display()), "color"]);
    assert_eq!(code, 2);
    fs::remove_dir_all(root).unwrap();
}

/// `trace --format json` answers several queries in one run, and says which part of a recipe each
/// entry comes from.
#[test]
fn traces_recipes_as_json_in_one_compile() {
    let root = temp(&[(
        "button.tsx",
        b"import { css, cx, recipe, relation } from \"@kirana-style/core\"\nexport const group = relation(\"group\")\nexport const button = recipe({\n  slots: [\"root\", \"icon\"],\n  base: { root: { height: { base: \"2rem\", \":hover\": \"3rem\" } }, icon: { height: \"1rem\" } },\n  variants: { size: { sm: { root: { height: \"1.5rem\" } }, lg: { root: { height: { [group.within(\":hover\")]: \"4rem\" } } } } },\n  compoundVariants: [{ size: \"sm\", css: { icon: { height: \"0.75rem\" } } }],\n})\nexport const box = css({ color: { base: \"black\", \"@media (min-width: 40rem)\": \"red\" } })\nexport const pick = (open: boolean) => cx(open ? css({ color: \"red\" }) : css({ color: \"red\", width: \"1px\" }))\n",
    )]);
    let config = format!(r#"{{"root":{:?}}}"#, root.to_string_lossy());
    let file = root.join("button.tsx").to_string_lossy().into_owned();
    let (code, output) = run(&[
        "--config-json",
        &config,
        "trace",
        &format!("{file}:3"),
        "height",
        &format!("{file}:9"),
        "color",
        "--format",
        "json",
    ]);
    assert_eq!(code, 0, "{output}");
    let answers: serde_json::Value = serde_json::from_str(&output).unwrap();
    let parts: Vec<String> = answers[0]["entries"]
        .as_array()
        .unwrap()
        .iter()
        .map(|entry| format!("{} {} {}", entry["value"], entry["part"], entry["step"]))
        .collect();
    assert_eq!(parts.len(), 6, "{parts:#?}");
    assert!(
        parts.contains(&r#""4rem" {"slot":"root","options":{"size":"lg"},"compound":false} 2"#.to_owned()),
        "{parts:#?}"
    );
    assert!(
        parts.contains(&r#""0.75rem" {"slot":"icon","options":{"size":"sm"},"compound":true} null"#.to_owned()),
        "{parts:#?}"
    );
    let relation = answers[0]["entries"]
        .as_array()
        .unwrap()
        .iter()
        .find(|entry| entry["value"] == "4rem")
        .map(|entry| &entry["conditions"][0])
        .unwrap();
    assert_eq!(answers[0]["entries"][0]["conditions"], serde_json::json!([{ "kind": "pseudo", "text": ":hover" }]));
    assert_eq!(
        relation,
        &serde_json::json!({ "kind": "relation", "text": ":hover", "relation": "group", "placement": "within" })
    );
    assert_eq!(
        answers[1]["entries"][0]["conditions"],
        serde_json::json!([{ "kind": "media", "text": "(width >= 40rem)" }])
    );
    assert_eq!(answers[1]["entries"][1]["step"], serde_json::Value::Null);
    // Both branches of a runtime choice write the same class: it is one candidate.
    let (_, output) = run(&["--config-json", &config, "trace", &format!("{file}:10"), "color", "--format", "json"]);
    let pick: serde_json::Value = serde_json::from_str(&output).unwrap();
    assert_eq!(pick[0]["entries"].as_array().unwrap().len(), 1, "{output}");
    // The human format names the part too.
    let (_, output) = run(&["--config-json", &config, "trace", &format!("{file}:3"), "height"]);
    assert!(output.contains(" [root · size: lg] "), "{output}");
    let (code, output) = run(&["--config-json", &config, "trace", &format!("{file}:3"), "height", "x"]);
    assert_eq!(code, 2);
    assert!(output.contains("pairs"), "{output}");
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn reports_errors_with_source_excerpts() {
    let root = temp(&[("broken.ts", BROKEN), ("binary.ts", &[0xff, 0xfe, 0x00])]);
    let config = format!(r#"{{"root":{:?}}}"#, root.to_string_lossy());
    let broken = root.join("broken.ts").to_string_lossy().into_owned();
    let (code, output) = run(&["--config-json", &config, "check", &broken]);
    assert_eq!(code, 1);
    assert!(output.contains("  × KRN1201 unknown-property"), "{output}");
    assert!(output.contains("╭─[broken.ts:2:"), "{output}");
    assert!(!output.contains('\u{1b}'), "{output}");
    // For a terminal that shows them, the same report in colour (D-116).
    let mut coloured = Vec::new();
    let args: Vec<String> = ["kirana-style", "--config-json", &config, "check", &broken].map(String::from).to_vec();
    assert_eq!(kirana_cli::run_coloured(&args, &mut coloured, true), 1);
    assert!(String::from_utf8(coloured).unwrap().contains("\u{1b}[38;2;225;80;80;1m×\u{1b}[0m"));
    let binary = root.join("binary.ts").to_string_lossy().into_owned();
    let (code, output) = run(&["--config-json", &config, "check", &binary]);
    assert_eq!(code, 1, "{output}");
    // A file stands where the folder would be created.
    let out = root.join("broken.ts/out.css").to_string_lossy().into_owned();
    let (code, output) = run(&["--config-json", &config, "build", &broken, "--out", &out]);
    assert_eq!(code, 1);
    assert!(output.contains("cannot write"));
    fs::remove_dir_all(root).unwrap();
}

/// A diagnostic of the project check, raised in a module that reported nothing itself, is located as
/// a module's own is: in the terminal's frame, in JSON's lines and columns, in a CI annotation, in a
/// build and in a bug report.
#[test]
fn a_project_wide_diagnostic_is_located_in_every_format() {
    let menu = b"import { css, relation } from \"@kirana-style/core\"\n\nconst menu = relation(\"menu\")\n\nexport const chevron = css({\n  rotate: { base: \"0deg\", [menu.within(\"[data-open]\")]: \"180deg\" },\n})\n";
    let root = temp(&[("src/menu.tsx", menu)]);
    let config = format!(r#"{{"root":{:?}}}"#, root.to_string_lossy());
    let src = root.join("src").to_string_lossy().into_owned();
    let (code, output) = run(&["--config-json", &config, "check", &src]);
    assert_eq!(code, 1, "{output}");
    assert!(output.contains("  × KRN1401 relation-without-anchor: relation \"menu\" is read but its anchor is never applied\n   ╭─[src/menu.tsx:6:3]\n"), "{output}");
    let (_, output) = run(&["--config-json", &config, "check", &src, "--format", "json"]);
    let found: serde_json::Value = serde_json::from_str(&output).unwrap();
    assert_eq!(
        [&found[0]["line"], &found[0]["column"], &found[0]["endLine"], &found[0]["endColumn"]],
        [6, 3, 6, 9],
        "{output}"
    );
    let (_, output) = run(&["--config-json", &config, "check", &src, "--format", "github"]);
    assert!(output.starts_with("::error file=src/menu.tsx,line=6,col=3,title=KRN1401 "), "{output}");
    // Named from where a workspace check ran, as the group's other files are.
    let base = root.join("src").to_string_lossy().into_owned();
    let (_, output) = run(&["--config-json", &config, "check", &src, "--grouped-from", &base]);
    assert!(output.contains("╭─[menu.tsx:6:3]"), "{output}");
    let out = root.join("out.css").to_string_lossy().into_owned();
    let (_, output) = run(&["--config-json", &config, "build", &src, "--out", &out]);
    assert!(output.contains("╭─[src/menu.tsx:6:3]"), "{output}");
    let (_, json) = run(&["--config-json", &config, "report"]);
    let value: serde_json::Value = serde_json::from_str(&json).unwrap();
    assert_eq!(value["diagnostics"][0]["first"], "src/menu.tsx:6:3", "{json}");
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn builds_write_the_class_map() {
    let styles = b"import { css, recipe } from \"@kirana-style/core\"\nexport const card = css({ color: \"red\" })\nexport const pick = recipe({ base: { color: \"red\" }, variants: {} })\nexport const bad = css({ width: 5 })\n";
    let root = temp(&[("styles/app.styles.ts", styles), ("src/a.tsx", STYLE)]);
    let config = format!(
        r#"{{"root":{:?},"classes":{{"modules":["styles"],"out":"public/kirana/classes.json"}}}}"#,
        root.to_string_lossy()
    );
    let paths = [root.join("src").to_string_lossy().into_owned(), root.join("styles").to_string_lossy().into_owned()];
    let out = root.join("public/kirana/app.css").to_string_lossy().into_owned();
    let (code, output) = run(&["--config-json", &config, "build", &paths[0], &paths[1], "--out", &out]);
    assert_eq!(code, 1, "{output}");
    // Reported once, though the module is both a path and a class-map module.
    assert_eq!(output.matches("classes-not-static").count(), 1, "{output}");
    assert_eq!(output.matches("unitless-length").count(), 1, "{output}");
    let map: serde_json::Value =
        serde_json::from_str(&fs::read_to_string(root.join("public/kirana/classes.json")).unwrap()).unwrap();
    assert!(map["classes"]["card"].as_str().unwrap().starts_with('k'));
    assert!(fs::read_to_string(&out).unwrap().contains("color: red"));
    // The class map cannot be written where a file stands in for its folder.
    fs::write(root.join("public/kirana/blocked"), "").unwrap();
    let blocked = config.replace("public/kirana/classes.json", "public/kirana/blocked/classes.json");
    let (code, output) = run(&["--config-json", &blocked, "build", &paths[0], "--out", &out]);
    assert_eq!(code, 1);
    assert!(output.contains("cannot write"), "{output}");
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn the_binary_runs_the_same_command_line() {
    let output = std::process::Command::new(env!("CARGO_BIN_EXE_kirana-style")).arg("--version").output().unwrap();
    assert!(output.status.success());
    assert!(String::from_utf8_lossy(&output.stdout).contains("kirana-style"));
}

#[test]
fn rejects_bad_invocations() {
    let (code, output) = run(&["--bogus"]);
    assert_eq!(code, 2);
    assert!(output.contains("unexpected argument"));
    let (code, output) = run(&["--version"]);
    assert_eq!(code, 0);
    assert!(output.contains("kirana-style"));
    let (code, output) = run(&["--config-json", "{", "check"]);
    assert_eq!(code, 2);
    assert!(output.contains("invalid --config-json"));
    let (code, output) = run(&["--config-json", r#"{"names":{"prefix":"X"}}"#, "check"]);
    assert_eq!(code, 2);
    assert!(output.contains("invalid-config"));
    // A configuration that does not validate is a diagnostic in the format asked for.
    let (code, output) = run(&["--config-json", r#"{"diagnositcs":{}}"#, "check", "--format", "json"]);
    assert_eq!(code, 2);
    let entries: serde_json::Value = serde_json::from_str(&output).unwrap();
    assert_eq!((entries[0]["code"].as_str(), entries.as_array().unwrap().len()), (Some("KRN1901"), 1), "{output}");
    let (code, output) = run(&["--config-json", r#"{"diagnositcs":{}}"#, "check", "--format", "github"]);
    assert_eq!(code, 2);
    assert_eq!(
        output,
        "::error title=KRN1901 invalid-config::diagnositcs is not a configuration key%0Ahelp: did you mean `diagnostics`?\n"
    );
    let (code, output) = run(&["--config-json", r#"{"diagnositcs":{}}"#, "analyze", "--json"]);
    assert_eq!(code, 2);
    assert!(output.contains("  × KRN1901 invalid-config: diagnositcs is not a configuration key"), "as text: {output}");
    // The file it was loaded from, as the `kirana-style` package names it, in every format.
    let named = ["--config-json", r#"{"diagnositcs":{}}"#, "--config-name", "apps/web/kirana.config.ts"];
    let (_, output) = run(&[&named[..], &["check"]].concat());
    assert!(output.contains("diagnositcs is not a configuration key (apps/web/kirana.config.ts)\n"), "{output}");
    let (_, output) = run(&[&named[..], &["check", "--format", "github"]].concat());
    assert!(output.starts_with("::error file=apps/web/kirana.config.ts,title=KRN1901"), "{output}");
    let (_, output) = run(&[&named[..], &["check", "--format", "json"]].concat());
    let entries: serde_json::Value = serde_json::from_str(&output).unwrap();
    assert_eq!(entries[0]["file"], "apps/web/kirana.config.ts");
    // An option that takes a value refuses to go without one.
    let (code, output) = run(&["check", ".", "--config"]);
    assert_eq!(code, 2);
    assert!(output.contains("a value is required for '--config <FILE>'"), "{output}");
    // Without a root in the configuration, the working directory is the root.
    let (code, output) = run(&["check"]);
    assert_eq!(code, 0, "{output}");
}

/// `kirana-style migrate stylex`: shows the rewrite, then applies it.
#[test]
fn migrates_stylex_sources() {
    let source = b"import * as stylex from \"@stylexjs/stylex\"\nexport const t = stylex.defineVars({ a: \"1px\" })\nconst el = <div {...stylex.props(stylex.defaultMarker())} />\n";
    let styles =
        b"import * as stylex from \"@stylexjs/stylex\"\nexport const s = stylex.create({ a: { width: 10 } })\n";
    let root =
        temp(&[("src/tokens.stylex.tsx", source), ("src/styles.tsx", styles), ("src/readme.md", b"# not a source")]);
    let src = root.join("src").to_string_lossy().into_owned();
    let config = serde_json::json!({ "root": root.to_string_lossy() }).to_string();

    // Without `--write` the file is untouched and the diff and report are printed, every file named
    // from the project's root, and a renamed one from its old name to its new.
    let (code, output) = run(&["--config-json", &config, "migrate", "stylex", &src]);
    assert_eq!(code, 0, "{output}");
    assert!(output.contains("--- src/tokens.stylex.tsx\n+++ src/tokens.tsx\n@@ -1,3 +1,3 @@\n"), "{output}");
    assert!(output.contains("\n-export const t = stylex.defineVars"), "{output}");
    assert!(output.contains("\n+export const t = defineTokens(\"t\", { a: \"1px\" }, { variable: true })"), "{output}");
    assert!(
        output.contains(
            "2 file(s), 2 to rewrite, 1 report item(s)\n  src/tokens.stylex.tsx:1:1: uses the default marker"
        ),
        "{output}"
    );
    assert!(output.contains("default marker"), "{output}");
    assert!(!output.contains(&*root.to_string_lossy()), "{output}");
    assert_eq!(fs::read(root.join("src/tokens.stylex.tsx")).unwrap(), source);

    // With it, the file is rewritten under its new name (`.stylex` goes) and the report is
    // written where asked.
    let report = root.join("report.txt").to_string_lossy().into_owned();
    let (code, output) = run(&["--config-json", &config, "migrate", "stylex", &src, "--write", "--report", &report]);
    assert_eq!(code, 0, "{output}");
    assert!(output.contains("2 rewritten"), "{output}");
    assert!(!root.join("src/tokens.stylex.tsx").exists());
    // A file that keeps its name is written in place.
    assert!(fs::read_to_string(root.join("src/styles.tsx")).unwrap().contains("width: \"10px\""));
    let rewritten = fs::read_to_string(root.join("src/tokens.tsx")).unwrap();
    assert!(rewritten.contains("defineTokens"), "{rewritten}");
    let written = fs::read_to_string(&report).unwrap();
    assert!(
        written.starts_with("src/tokens.stylex.tsx:1:1: uses the default marker") && written.contains("default marker"),
        "{written}"
    );

    // A second run has nothing left to do.
    let (_, output) = run(&["--config-json", &config, "migrate", "stylex", &src]);
    assert!(output.contains("2 file(s), 0 to rewrite"), "{output}");
    fs::remove_dir_all(root).unwrap();
}

/// `kirana-style migrate stylex` reads the project: a component from an installed package, which
/// does not read `sx`, keeps a `props` spread, and one of the project's own takes `sx`.
#[test]
fn migrate_stylex_reads_the_project() {
    let menu = b"import * as stylex from \"@stylexjs/stylex\"\nimport { Menu } from \"@base-ui/react/menu\"\nimport { Card } from \"./card\"\nconst s = stylex.create({ a: { color: \"red\" } })\nexport const A = () => <Menu.Popup {...stylex.props(s.a)} />\nexport const B = () => <Card {...stylex.props(s.a)} />\n";
    let root = temp(&[
        (
            "node_modules/@base-ui/react/package.json",
            br#"{"name":"@base-ui/react","exports":{"./menu":"./menu/index.js"}}"#,
        ),
        ("node_modules/@base-ui/react/menu/index.js", b"export const Menu = {}\n"),
        ("src/card.tsx", b"export const Card = () => null\n"),
        ("src/menu.tsx", menu),
    ]);
    let src = root.join("src").to_string_lossy().into_owned();
    let config = serde_json::json!({ "root": root.to_string_lossy() }).to_string();

    let (code, output) = run(&["--config-json", &config, "migrate", "stylex", &src, "--write"]);
    assert_eq!(code, 0, "{output}");
    let rewritten = fs::read_to_string(root.join("src/menu.tsx")).unwrap();
    assert!(rewritten.contains("<Menu.Popup {...styleProps(s.a)} />"), "{rewritten}");
    assert!(rewritten.contains("<Card sx={[s.a]} />"), "{rewritten}");
    assert!(rewritten.contains("import { css, props as styleProps } from \"@kirana-style/core\""), "{rewritten}");
    fs::remove_dir_all(root).unwrap();
}

/// `kirana-style migrate css-modules`: a module becomes a module of handles beside it, the script
/// importing it reads them, and a plain stylesheet is left alone.
#[test]
fn migrates_css_modules() {
    let css = b".root { padding: 4px; }\n.root:hover { color: red; }\n";
    let script =
        b"import styles from \"./card.module.css\"\nexport const Card = () => <div className={styles.root} />\n";
    let root = temp(&[
        ("tsconfig.json", b"{}"),
        ("src/card.module.css", css),
        ("src/card.tsx", script),
        ("src/global.css", b"body { margin: 0; }"),
    ]);
    let src = root.join("src").to_string_lossy().into_owned();
    let config = serde_json::json!({ "root": root.to_string_lossy() }).to_string();

    let (code, output) = run(&["--config-json", &config, "migrate", "css-modules", &src]);
    assert_eq!(code, 0, "{output}");
    assert!(output.contains("\n+export const root = css({"), "{output}");
    assert!(output.contains("--- src/card.module.css\n+++ src/card.styles.ts\n"), "{output}");
    assert!(output.contains("\n+export const Card = () => <div sx={styles.root} />"), "{output}");

    let (code, output) = run(&["--config-json", &config, "migrate", "css-modules", &src, "--write"]);
    assert_eq!(code, 0, "{output}");
    assert!(!root.join("src/card.module.css").exists());
    assert!(fs::read_to_string(root.join("src/card.styles.ts")).unwrap().contains("color: { \":hover\": \"red\" }"));
    assert!(fs::read_to_string(root.join("src/card.tsx")).unwrap().contains("from \"./card.styles\""));
    assert_eq!(fs::read_to_string(root.join("src/global.css")).unwrap(), "body { margin: 0; }");
    fs::remove_dir_all(root).unwrap();
}

/// `kirana-style migrate css-modules` takes a property the configuration lists as the compiler does
/// (D-135): converted, with no report line. Unlisted, it is reported and left in a comment.
#[test]
fn migrate_css_modules_reads_the_listed_properties() {
    let css = b".card { display: grid; wrap-after: avoid; }\n";
    let script =
        b"import styles from \"./card.module.css\"\nexport const Card = () => <div className={styles.card} />\n";
    let root = temp(&[("tsconfig.json", b"{}"), ("src/card.module.css", css), ("src/card.tsx", script)]);
    let src = root.join("src").to_string_lossy().into_owned();
    let unknown = "`wrap-after: avoid;` is not a property Kirana knows";

    let listed = serde_json::json!({ "root": root.to_string_lossy(), "extraProperties": ["wrap-after"] }).to_string();
    let (code, output) = run(&["--config-json", &listed, "migrate", "css-modules", &src]);
    assert_eq!(code, 0, "{output}");
    assert!(output.contains("\n+  display: \"grid\",\n+  wrapAfter: \"avoid\",\n+})"), "{output}");
    assert!(output.contains("2 file(s), 2 to rewrite, 0 report item(s)"), "{output}");
    assert!(!output.contains(unknown), "{output}");

    let plain = serde_json::json!({ "root": root.to_string_lossy() }).to_string();
    let (code, output) = run(&["--config-json", &plain, "migrate", "css-modules", &src]);
    assert_eq!(code, 0, "{output}");
    assert!(output.contains("\n+  /* not migrated: wrap-after: avoid; */\n"), "{output}");
    assert!(output.contains(&format!("1 report item(s)\n  src/card.module.css:1:24: {unknown}")), "{output}");
    fs::remove_dir_all(root).unwrap();
}

/// `kirana-style migrate styled-components` (and its other name, `emotion`): a styled component in a
/// `.ts` file becomes a component, and the file `.tsx`.
#[test]
fn migrates_styled_components_and_emotion() {
    let source = b"import styled from \"styled-components\"\nexport const Box = styled.div`\n  padding: 4px;\n  &.on { color: red; }\n`\n";
    let emotion = b"import { css } from \"@emotion/css\"\nexport const a = css({ margin: 0 })\n";
    let root = temp(&[("src/box.ts", source), ("src/a.ts", emotion)]);
    let src = root.join("src").to_string_lossy().into_owned();
    let config = serde_json::json!({ "root": root.to_string_lossy() }).to_string();

    let (code, output) = run(&["--config-json", &config, "migrate", "styled-components", &src]);
    assert_eq!(code, 0, "{output}");
    assert!(output.contains("\n+export const Box = ({ sx, ...props }"), "{output}");
    assert!(output.contains("--- src/box.ts\n+++ src/box.tsx\n"), "{output}");
    assert!(output.contains("2 file(s), 2 to rewrite, 1 report item(s)"), "{output}");

    let (code, output) = run(&["--config-json", &config, "migrate", "emotion", &src, "--write"]);
    assert_eq!(code, 0, "{output}");
    assert!(!root.join("src/box.ts").exists());
    assert!(fs::read_to_string(root.join("src/box.tsx")).unwrap().contains("const boxStyle = css({"));
    assert!(fs::read_to_string(root.join("src/a.ts")).unwrap().contains("margin: 0"));
    fs::remove_dir_all(root).unwrap();
}

/// `kirana-style migrate tailwind`: needs a grammar, reads the CSS's custom variants, rewrites.
#[test]
fn migrates_tailwind_sources() {
    let root = temp(&[
        ("scales.ts", b"import { defineTokens } from \"@kirana-style/core\"\nexport const space = defineTokens(\"space\", { \"2\": \"0.5rem\" })\nexport const compose = defineTokens(\"compose\", { width: { value: \"0px\", syntax: \"*\", inherits: false } })\n"),
        ("src/a.tsx", b"import { Thing } from \"./thing\"\nexport const A = () => <p className=\"p-2 data-open:block no-scrollbar\" />\nexport const B = () => <Thing className=\"p-2\" />\n"),
        // A host element styled by nothing else gets its composition resolved; a component keeps it.
        ("src/ring.tsx", b"import { Thing } from \"./thing\"\nexport const R = () => <><p className=\"ring-2\" /><Thing className=\"ring-2\" /></>\n"),
        ("src/theme.css", b"@custom-variant data-open (&[data-state=open]);\n@utility no-scrollbar {\n  scrollbar-width: none;\n}\n@utility {\n}\n.card {\n  @apply p-2;\n  color: theme(--color-ink);\n}\n"),
        // A listed library's component reads `sx`; an installed one that is not listed does not.
        ("src/c.tsx", b"import { Button } from \"@acme/ds\"\nimport { Popup } from \"menu-lib\"\nexport const C = () => <Button className=\"p-2\" />\nexport const D = () => <Popup className=\"p-2\" />\n"),
        ("node_modules/@acme/ds/package.json", b"{\"name\":\"@acme/ds\",\"main\":\"index.js\"}"),
        ("node_modules/@acme/ds/index.js", b"export const Button = () => null\n"),
        ("node_modules/menu-lib/package.json", b"{\"name\":\"menu-lib\",\"main\":\"index.js\"}"),
        ("node_modules/menu-lib/index.js", b"export const Popup = () => null\n"),
    ]);
    let src = root.join("src").to_string_lossy().into_owned();

    let (code, output) = run(&["migrate", "tailwind", &src]);
    assert_eq!(code, 2, "{output}");
    assert!(output.contains("needs a utility grammar"), "{output}");
    // The preset is a default export: the hint imports it so.
    assert!(output.contains("import scales from \"@kirana-style/preset-scales/preset\""), "{output}");

    let config = serde_json::json!({
        "root": root.to_string_lossy(),
        "libraries": ["@acme/ds"],
        "utilities": {
            "scales": {
                "space": [{ "module": "./scales.ts", "export": "space" }],
                "compose": [{ "module": "./scales.ts", "export": "compose" }]
            },
            "utilities": {
                "p": [{ "properties": ["padding"], "scale": "space" }],
                "ring": [{ "properties": ["{compose.width}"], "number": { "unit": "px" }, "also": { "boxShadow": "0 0 0 {compose.width} currentcolor" } }]
            }
        }
    })
    .to_string();
    let (code, output) = run(&["--config-json", &config, "migrate", "tailwind", &src]);
    assert_eq!(code, 0, "{output}");
    assert!(output.contains("\n+    boxShadow: \"0 0 0 2px currentcolor\","), "{output}");
    assert!(output.contains("\n+    boxShadow: `0 0 0 ${compose.width} currentcolor`,"), "{output}");
    assert!(output.contains("\n+const styles = {"), "{output}");
    assert!(output.contains("`data-open:` is a custom variant in your CSS"), "{output}");
    assert!(output.contains("`no-scrollbar` is a custom utility in your CSS"), "{output}");
    // The CSS's `@apply` and `theme()` are reported where they stand.
    assert!(output.contains("\n  src/theme.css:8:3: `@apply p-2` is Tailwind's"), "{output}");
    assert!(output.contains("\n  src/theme.css:9:10: `theme(--color-ink)` reads Tailwind's theme"), "{output}");

    let (code, output) = run(&["--config-json", &config, "migrate", "tailwind", &src, "--write"]);
    assert_eq!(code, 0, "{output}");
    let rewritten = fs::read_to_string(root.join("src/a.tsx")).unwrap();
    assert!(rewritten.contains("import { space } from \"../scales\""), "{rewritten}");
    assert!(rewritten.contains("<p sx={styles.aP} />"), "{rewritten}");
    let rewritten = fs::read_to_string(root.join("src/c.tsx")).unwrap();
    assert!(rewritten.contains("<Button sx={"), "{rewritten}");
    assert!(rewritten.contains("<Popup {...styleProps("), "{rewritten}");

    // The same lowering, one class string at a time, for a tool.
    let project = kirana_project::Project::new(&config, std::sync::Arc::new(kirana_shared::OsFs)).unwrap();
    let lowered = kirana_cli::lower_tailwind(&project, &root.join("src/b.tsx"), "p-2 block").unwrap();
    assert_eq!(
        lowered.style.as_deref(),
        Some("css({\n    // tailwind: block — `block` is not a utility\n    padding: space[2],\n  })")
    );
    assert!(
        lowered.module.starts_with("import { css } from \"@kirana-style/core\"\nimport { space } from \"../scales\"\n")
    );
    let bare = kirana_project::Project::new(
        &serde_json::json!({ "root": root.to_string_lossy() }).to_string(),
        std::sync::Arc::new(kirana_shared::OsFs),
    )
    .unwrap();
    let error = kirana_cli::lower_tailwind(&bare, &root.join("src/b.tsx"), "p-2").unwrap_err();
    assert!(error.starts_with("the Tailwind lowering needs a utility grammar"), "{error}");
    fs::remove_dir_all(root).unwrap();
}

/// A relation anchored in a package is imported by the files that read it, the way each would
/// import any module: through the package's `exports`, or relatively.
#[test]
fn migrated_relations_are_imported_where_they_are_read() {
    let root = temp(&[
        ("scales.ts", b"import { defineTokens } from \"@kirana-style/core\"\nexport const space = defineTokens(\"space\", { \"2\": \"0.5rem\" })\n"),
        ("ui/package.json", br#"{"name":"@w/ui","exports":{".":{"import":"./src/index.ts"},"./x":"./src/x.tsx","./components/*":"./src/components/*.tsx"}}"#),
        ("ui/src/components/card.tsx", b"export const Card = () => <div className=\"group/card\" />\n"),
        ("ui/src/x.tsx", b"export const X = () => <div className=\"group/x\" />\n"),
        ("ui/src/hidden.tsx", b"export const H = () => <div className=\"group/h\" />\n"),
        ("ui/src/components/reader.tsx", b"export const R = () => <p className=\"group-hover/card:p-2\" />\n"),
        ("loose/z.tsx", b"export const Z = () => <div className=\"group/z\" />\n"),
        ("app/package.json", br#"{"name":"app"}"#),
        (
            "app/src/page.tsx",
            b"export const P = () => <p className=\"group-hover/card:p-2 group-hover/x:p-2 group-hover/h:p-2 group-hover/z:p-2\" />\n",
        ),
    ]);
    let config = serde_json::json!({
        "root": root.to_string_lossy(),
        "utilities": {
            "scales": { "space": [{ "module": "./scales.ts", "export": "space" }] },
            "utilities": { "p": [{ "properties": ["padding"], "scale": "space" }] },
            "variants": { "hover": ":hover" }
        }
    })
    .to_string();
    let paths = ["ui", "loose", "app"].map(|dir| root.join(dir).to_string_lossy().into_owned());
    let (code, output) =
        run(&["--config-json", &config, "migrate", "tailwind", &paths[0], &paths[1], &paths[2], "--write"]);
    assert_eq!(code, 0, "{output}");
    let page = fs::read_to_string(root.join("app/src/page.tsx")).unwrap();
    assert!(page.contains("import { cardGroup } from \"@w/ui/components/card\""), "{page}");
    assert!(page.contains("import { xGroup } from \"@w/ui/x\""), "{page}");
    assert!(page.contains("import { hGroup } from \"../../ui/src/hidden\""), "{page}");
    assert!(page.contains("import { zGroup } from \"../../loose/z\""), "{page}");
    let reader = fs::read_to_string(root.join("ui/src/components/reader.tsx")).unwrap();
    assert!(reader.contains("import { cardGroup } from \"./card\""), "{reader}");
    let card = fs::read_to_string(root.join("ui/src/components/card.tsx")).unwrap();
    assert!(card.contains("export const cardGroup = relation(\"card\")"), "{card}");
    fs::remove_dir_all(root).unwrap();
}

/// `kirana-style migrate tailwind` against a design system (D-115): its breakpoint and dark condition
/// as exports, and a utility its CSS defines that it has as a handle.
#[test]
fn migrates_tailwind_against_a_design_system() {
    let root = temp(&[
        ("scales.ts", b"import { defineTokens } from \"@kirana-style/core\"\nexport const space = defineTokens(\"space\", { \"2\": \"0.5rem\", \"6\": \"1.5rem\" })\n"),
        ("styles/conditions.ts", b"import { media } from \"@kirana-style/core\"\nexport const breakpoint = { md: media(\"(width >= 48rem)\") }\nexport const DARK = \"@media (prefers-color-scheme: dark)\"\n"),
        ("styles/scroll-fade.styles.ts", b"import { css } from \"@kirana-style/core\"\nexport const scrollFade = css({ maskImage: \"linear-gradient(black, transparent)\" })\n"),
        ("src/a.tsx", b"export const A = () => <p className=\"p-2 md:p-6 dark:p-6 scroll-fade md:scroll-fade\" />\n"),
        ("src/theme.css", b"@utility scroll-fade {\n  mask-image: linear-gradient(black, transparent);\n}\n@utility shimmer {\n  opacity: 0.5;\n}\n"),
        ("src/b.tsx", b"export const B = () => <p className=\"shimmer\" />\n"),
    ]);
    let config = serde_json::json!({
        "root": root.to_string_lossy(),
        "utilities": {
            "scales": { "space": [{ "module": "./scales.ts", "export": "space" }] },
            "utilities": { "p": [{ "properties": ["padding"], "scale": "space" }] },
            "variants": {
                "md": { "module": "./styles/conditions.ts", "export": "breakpoint", "path": ["md"] },
                "dark": { "module": "./styles/conditions.ts", "export": "DARK" }
            },
            "handles": { "scroll-fade": { "module": "./styles/scroll-fade.styles.ts", "export": "scrollFade" } }
        }
    })
    .to_string();
    let src = root.join("src").to_string_lossy().into_owned();
    let (code, output) = run(&["--config-json", &config, "migrate", "tailwind", &src, "--write"]);
    assert_eq!(code, 0, "{output}");
    assert!(output.contains("`md:scroll-fade`: `scroll-fade` is a handle, applied whole"), "{output}");
    assert!(output.contains("or the handle that has them under `utilities.handles`"), "{output}");
    assert!(!output.contains("per-mode tokens"), "{output}");
    let rewritten = fs::read_to_string(root.join("src/a.tsx")).unwrap();
    assert!(rewritten.contains("import { DARK, breakpoint } from \"../styles/conditions\"\n"), "{rewritten}");
    assert!(rewritten.contains("import { scrollFade } from \"../styles/scroll-fade.styles\"\n"), "{rewritten}");
    assert!(
        rewritten.contains("padding: { base: space[2], [breakpoint.md]: space[6], [DARK]: space[6] },"),
        "{rewritten}"
    );
    assert!(rewritten.contains("<p sx={[scrollFade, styles.aP]} />"), "{rewritten}");
    fs::remove_dir_all(root).unwrap();
}

/// A `.stylex.ts` file is renamed when the rewrite is applied.
#[test]
fn migrating_renames_token_files() {
    let root = temp(&[(
        "theme.stylex.ts",
        b"import * as stylex from \"@stylexjs/stylex\"\nexport const t = stylex.defineVars({ a: \"1px\" })\n",
    )]);
    let path = root.join("theme.stylex.ts").to_string_lossy().into_owned();
    let config = serde_json::json!({ "root": root.to_string_lossy() }).to_string();
    let (_, output) = run(&["--config-json", &config, "migrate", "stylex", &path]);
    assert!(output.starts_with("--- theme.stylex.ts\n+++ theme.ts\n"), "{output}");
    let (code, _) = run(&["migrate", "stylex", &path, "--write"]);
    assert_eq!(code, 0);
    assert!(root.join("theme.ts").exists());
    assert!(!root.join("theme.stylex.ts").exists());
    fs::remove_dir_all(root).unwrap();
}

/// Every way the command can fail to do what it was asked.
#[test]
fn migration_reports_what_it_cannot_do() {
    let root = temp(&[("a.ts", b"export const a = 1\n")]);

    // A report it cannot write.
    let missing = root.join("nowhere/report.txt").to_string_lossy().into_owned();
    let path = root.join("a.ts").to_string_lossy().into_owned();
    let (code, output) = run(&["migrate", "stylex", &path, "--report", &missing]);
    assert_eq!(code, 1, "{output}");
    assert!(output.contains("cannot write"), "{output}");

    // A source it cannot read.
    let absent = root.join("absent.ts").to_string_lossy().into_owned();
    let (code, output) = run(&["migrate", "stylex", &absent]);
    assert_eq!(code, 0, "{output}");
    assert!(output.contains("cannot read"), "{output}");

    // A source it cannot rewrite, because the file is read-only.
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let locked = root.join("locked.ts");
        fs::write(&locked, "import * as stylex from \"@stylexjs/stylex\"\nconst a = stylex.props(x)\n").unwrap();
        fs::set_permissions(&locked, fs::Permissions::from_mode(0o444)).unwrap();
        let (code, output) = run(&["migrate", "stylex", &locked.to_string_lossy(), "--write"]);
        assert_eq!(code, 1, "{output}");
        assert!(output.contains("cannot write"), "{output}");
        fs::set_permissions(&locked, fs::Permissions::from_mode(0o644)).unwrap();
    }
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn check_without_a_path_checks_the_project_and_says_when_it_checked_nothing() {
    let root = temp(&[("src/broken.tsx", BROKEN)]);
    let config = format!(r#"{{"root":{:?}}}"#, root.to_string_lossy());
    let (code, output) = run(&["--config-json", &config, "check"]);
    assert_eq!(code, 1, "{output}");
    assert!(!output.contains("nothing checked"), "{output}");

    let empty = temp(&[("README.md", b"# empty\n")]);
    let config = format!(r#"{{"root":{:?}}}"#, empty.to_string_lossy());
    let (code, output) = run(&["--config-json", &config, "check"]);
    assert_eq!(code, 0, "{output}");
    assert!(output.starts_with("nothing checked: no script or component under the project\n"), "{output}");
    let named = empty.to_string_lossy().into_owned();
    let (_, output) = run(&["--config-json", &config, "check", &named]);
    assert!(output.starts_with(&format!("nothing checked: no script or component under {named}\n")), "{output}");
    // JSON stays a list.
    let (_, output) = run(&["--config-json", &config, "check", "--format", "json"]);
    assert_eq!(output.trim(), "[]");
    // A path that does not exist is a mistake, not an empty project: a misspelt folder fails CI.
    let missing = empty.join("scr").to_string_lossy().into_owned();
    let (code, output) = run(&["--config-json", &config, "check", &named, &missing, "--max-warnings", "0"]);
    assert_eq!((code, output), (2, format!("kirana-style check: {missing} does not exist\n")));
    fs::remove_dir_all(root).unwrap();
    fs::remove_dir_all(empty).unwrap();
}

/// `check --stats`: what the engine did, for KRN-PERF-002.
#[test]
fn check_reports_how_much_work_it_did() {
    let root = temp(&[
        ("src/styled.tsx", STYLE),
        ("src/plain.ts", b"export const value = 1\n"),
        ("src/also-plain.ts", b"export const other = 2\n"),
    ]);
    let config = format!(r#"{{"root":{:?}}}"#, root.to_string_lossy());
    let src = root.join("src").to_string_lossy().into_owned();
    let (code, output) = run(&["--config-json", &config, "check", &src, "--stats"]);
    assert_eq!(code, 0, "{output}");
    assert!(output.contains("3 module(s) seen"), "{output}");
    assert!(output.contains("2 rejected by the prefilter (66.7 %)"), "{output}");
    assert!(output.contains("1 parsed"), "{output}");

    // Nothing to compile: no division by a module count of zero.
    let empty = root.join("empty").to_string_lossy().into_owned();
    fs::create_dir_all(&empty).unwrap();
    let (code, output) = run(&["--config-json", &config, "check", &empty, "--stats"]);
    assert_eq!(code, 0, "{output}");
    assert!(output.contains("0 module(s) seen, 0 rejected by the prefilter (0.0 %)"), "{output}");

    // Under `--format json` the output is the array alone, and the line goes to standard error.
    let (code, output) = run(&["--config-json", &config, "check", &src, "--format", "json", "--stats"]);
    assert_eq!(code, 0, "{output}");
    assert_eq!(serde_json::from_str::<serde_json::Value>(&output).unwrap(), serde_json::json!([]));
    let binary = std::process::Command::new(env!("CARGO_BIN_EXE_kirana-style"))
        .args(["--config-json", &config, "check", &src, "--format", "json", "--stats"])
        .output()
        .unwrap();
    assert_eq!(String::from_utf8_lossy(&binary.stdout).trim(), "[]");
    assert!(String::from_utf8_lossy(&binary.stderr).starts_with("3 module(s) seen"), "{binary:?}");
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn lsp_serves_over_stdio_and_fails_without_a_client() {
    use std::io::{Read, Write};
    use std::process::{Command, Stdio};
    let frame = |body: &str| format!("Content-Length: {}\r\n\r\n{body}", body.len());
    let root = temp(&[("a.tsx", STYLE)]);
    let mut child = Command::new(env!("CARGO_BIN_EXE_kirana-style"))
        .args(["--config-json", "{}", "lsp"])
        .current_dir(&root)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    let mut stdin = child.stdin.take().unwrap();
    for body in [
        r#"{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"capabilities":{}}}"#,
        r#"{"jsonrpc":"2.0","method":"initialized","params":{}}"#,
        r#"{"jsonrpc":"2.0","id":2,"method":"shutdown"}"#,
        r#"{"jsonrpc":"2.0","method":"exit"}"#,
    ] {
        stdin.write_all(frame(body).as_bytes()).unwrap();
    }
    drop(stdin);
    let mut output = String::new();
    child.stdout.take().unwrap().read_to_string(&mut output).unwrap();
    assert!(child.wait().unwrap().success());
    assert!(output.contains("\"hoverProvider\":true"), "{output}");
    fs::remove_dir_all(&root).unwrap();
    // Without an `initialize`, the server stops with an error.
    let status = Command::new(env!("CARGO_BIN_EXE_kirana-style"))
        .args(["--config-json", r#"{"root":"/nonexistent-kirana-root"}"#, "lsp"])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .unwrap();
    assert_eq!(status.code(), Some(1));
}

#[test]
fn analyzes_a_project_as_a_summary_json_and_a_page() {
    let mut tokens = String::from(
        "import { defineTokens } from \"@kirana-style/core\"\nexport const color = defineTokens(\"color\", {\n",
    );
    for index in 0..22 {
        tokens.push_str(&format!("  t{index}: {{ value: \"#00000{}\", variable: true }},\n", index % 10));
    }
    tokens.push_str("})\n");
    let mut app = String::from(
        "import { css, defineTheme, recipe, relation } from \"@kirana-style/core\"\nimport { color } from \"./tokens\"\n\
         const card = relation(\"card\")\nconst dark = defineTheme(color, { t0: \"white\" })\n\
         const button = recipe({ variants: { tone: { a: { color: \"blue\" }, b: { color: \"gray\" } } } })\n\
         export const read = css({ color: color.t0, opacity: { [card.within(\":hover\")]: 0.5 } })\n",
    );
    for index in 0..30 {
        app.push_str(&format!("export const c{index} = css({{ display: \"grid\", zIndex: {index} }})\n"));
    }
    app.push_str(
        "export function App({ w, tone }: { w: string; tone: \"a\" | \"b\" }) {\n  return <div sx={[dark, read]}>\n",
    );
    for _ in 0..21 {
        app.push_str("    <p sx={css({ width: w })} />\n");
    }
    app.push_str("    <button sx={button({ tone })} />\n  </div>\n}\n");
    let root = temp(&[("src/tokens.ts", tokens.as_bytes()), ("src/app.tsx", app.as_bytes())]);
    let config = format!(r#"{{"root":{:?}}}"#, root.to_string_lossy());
    let src = root.join("src").to_string_lossy().into_owned();

    // A relation read without its anchor is an error, so the exit code says so, as `check`'s does.
    let (code, summary) = run(&["--config-json", &config, "analyze", &src]);
    assert_eq!(code, 1, "{summary}");
    for expected in [
        "kB stylesheet",
        "Stylesheet by layer",
        "kirana.themes",
        "10+",
        "Most reused",
        "display: grid",
        "src/app.tsx",
        "Values bridged to runtime (dynamic-bridged) (21)",
        "… and 1 more (--json or --html for all)",
        "Recipes resolved at runtime (dynamic-variant) (1)",
        "Themes (1)",
        "overrides color.t0",
        "Relation reads without an anchor (1)",
        "card  read in src/app.tsx",
        "Tokens nothing reads (21)",
        "color.t1  src/tokens.ts",
    ] {
        assert!(summary.contains(expected), "{expected:?} in\n{summary}");
    }

    let (_, json) = run(&["--config-json", &config, "analyze", &src, "--json"]);
    let value: serde_json::Value = serde_json::from_str(&json).unwrap();
    assert_eq!(value["bridged"].as_array().unwrap().len(), 21);
    assert_eq!(value["unused_tokens"].as_array().unwrap().len(), 21);

    let page = root.join("report.html");
    let (code, output) = run(&["--config-json", &config, "analyze", &src, "--html", &page.to_string_lossy()]);
    assert_eq!((code, output.trim()), (1, format!("wrote {}", page.display()).as_str()));
    let html = fs::read_to_string(&page).unwrap();
    let name = root.file_name().unwrap().to_string_lossy().into_owned();
    assert!(html.starts_with("<!doctype html>") && html.contains(&format!("<h1>{name}</h1>")));
    assert!(html.contains("<code>color.t21</code>") && html.contains("Declared or applied in"));
    assert!(!html.contains("http"), "the page makes no requests");

    // Nothing to report: every section says so; a page that cannot be written fails.
    let empty = r#"{"root":"/"}"#;
    let nothing = root.join("nothing").to_string_lossy().into_owned();
    fs::create_dir_all(&nothing).unwrap();
    let (code, output) = run(&["--config-json", empty, "analyze", &nothing]);
    assert_eq!(code, 0);
    assert!(output.starts_with("0 module(s), 0 site(s), 0 atom(s)") && !output.contains("Most reused"), "{output}");
    let (_, _) = run(&["--config-json", empty, "analyze", &nothing, "--html", &page.to_string_lossy()]);
    let html = fs::read_to_string(&page).unwrap();
    assert!(html.contains("<h1>Project</h1>") && html.contains("None."));
    let unwritable = root.join("missing/report.html").to_string_lossy().into_owned();
    let (code, output) = run(&["--config-json", &config, "analyze", &src, "--html", &unwritable]);
    assert_eq!(code, 1);
    assert!(output.starts_with("cannot write"));
    let (code, _) = run(&["--config-json", &config, "analyze", &src, "--json", "--html", "x.html"]);
    assert_eq!(code, 2, "--json and --html are one or the other");
    // No path analyzes the project root; a path that does not exist fails.
    let (_, json) = run(&["--config-json", &config, "analyze", "--json"]);
    assert_eq!(serde_json::from_str::<serde_json::Value>(&json).unwrap()["modules"], 2, "{json}");
    let missing = root.join("scr").to_string_lossy().into_owned();
    let (code, output) = run(&["--config-json", &config, "analyze", &missing]);
    assert_eq!((code, output), (2, format!("kirana-style analyze: {missing} does not exist\n")));
    fs::remove_dir_all(root).unwrap();
}

/// `kirana-style report`: the engine's half of `kirana-style doctor --report`, without any source text.
#[test]
fn reports_what_a_bug_report_needs_from_the_engine() {
    let root = temp(&[
        ("src/a.tsx", STYLE),
        ("src/broken.tsx", BROKEN),
        (
            "src/twice.tsx",
            b"import { css } from \"@kirana-style/core\"\nexport const a = css({ colour: \"red\", fill: \"x\", widht: 1 })\n",
        ),
    ]);
    let config = format!(r#"{{"root":{:?}}}"#, root.to_string_lossy());
    // With no paths, the whole project.
    let (code, json) = run(&["--config-json", &config, "report"]);
    assert_eq!(code, 0, "{json}");
    let value: serde_json::Value = serde_json::from_str(&json).unwrap();
    assert_eq!(value["engine"], env!("CARGO_PKG_VERSION"));
    assert_eq!(value["work"]["seen"], 3);
    assert!(value["stylesheet"]["atoms"].as_u64().unwrap() >= 2, "{value}");
    let unknown = &value["diagnostics"][0];
    assert_eq!(unknown["code"], "KRN1201");
    assert_eq!(unknown["name"], "unknown-property");
    assert_eq!(unknown["severity"], "error");
    assert_eq!(unknown["count"], 3);
    assert_eq!(unknown["first"], "src/broken.tsx:2:26");
    assert!(!json.contains("colour: \\\"red\\\""), "no source text: {json}");

    // Given paths, only those.
    let one = root.join("src/a.tsx").to_string_lossy().into_owned();
    let (_, json) = run(&["--config-json", &config, "report", &one]);
    let value: serde_json::Value = serde_json::from_str(&json).unwrap();
    assert_eq!(value["work"]["seen"], 1);
    assert_eq!(value["diagnostics"], serde_json::json!([]));
    // A hidden command: the help does not list it.
    let (_, help) = run(&["--help"]);
    assert!(!help.lines().any(|line| line.trim_start().starts_with("report ")), "{help}");
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn check_annotates_github_and_caps_warnings() {
    let root = temp(&[(
        "warn.ts",
        b"import { css, firstThatWorks } from \"@kirana-style/core\"\nexport const a = css({ \"--gap\": firstThatWorks(\"1dvh\", \"1vh\") })\n",
    )]);
    let config = format!(r#"{{"root":{:?}}}"#, root.to_string_lossy());
    let file = root.join("warn.ts").to_string_lossy().into_owned();
    let (code, output) = run(&["--config-json", &config, "check", &file, "--format", "github"]);
    assert_eq!(code, 0, "{output}");
    assert!(output.starts_with("::warning file=warn.ts,line=2,col="), "{output}");
    assert!(output.contains(",title=KRN1207 fallback-on-variable::"), "{output}");

    // One warning: within a cap of one, over a cap of none.
    let (code, _) = run(&["--config-json", &config, "check", &file, "--max-warnings", "1"]);
    assert_eq!(code, 0);
    let (code, output) = run(&["--config-json", &config, "check", &file, "--max-warnings", "0"]);
    assert_eq!(code, 1);
    assert!(output.ends_with("1 warning(s), more than --max-warnings 0\n"), "{output}");
    let (code, output) = run(&["--config-json", &config, "check", &file, "--max-warnings", "0", "--format", "json"]);
    assert_eq!(code, 1);
    assert!(output.trim_end().ends_with(']'), "{output}");

    let (code, output) = run(&["--config-json", &config, "check", &file, "--format", "sarif"]);
    assert_eq!(code, 2);
    assert!(output.contains("invalid value 'sarif'"), "{output}");
    // The summary counts the warnings when there are some.
    let (_, output) = run(&["--config-json", &config, "check", &file]);
    assert!(output.ends_with("\n1 diagnostic(s), 0 error(s), 1 warning(s)\n"), "{output}");
    fs::remove_dir_all(root).unwrap();
}

/// The infos in the files the `kirana-style` package names as installed and unchanged (`--installed`)
/// are one count in the human output, every one of them in the summary; `--all-infos` and the other
/// formats print them, and an error in such a file is always printed.
#[test]
fn infos_in_installed_files_are_counted_unless_asked_for() {
    let info = b"import { css } from \"@kirana-style/core\"\nexport const a = (w: number) => css({ width: w })\n";
    let root = temp(&[("src/ui/a.ts", info), ("src/own.ts", info), ("src/ui/broken.ts", BROKEN)]);
    let config = format!(r#"{{"root":{:?}}}"#, root.to_string_lossy());
    let src = root.join("src").to_string_lossy().into_owned();
    let plain = ["--config-json", &config, "check", &src];
    let installed = [&plain[..], &["--installed=src/ui/a.ts", "--installed=src/ui/broken.ts"]].concat();
    let (code, output) = run(&installed);
    assert_eq!(code, 1);
    assert!(output.contains("╭─[src/own.ts:2:"), "{output}");
    assert!(output.contains("╭─[src/ui/broken.ts:2:"), "{output}");
    assert!(!output.contains("src/ui/a.ts"), "{output}");
    let summary =
        "\n\n1 info(s) in installed components not shown; --all-infos shows them\n3 diagnostic(s), 1 error(s)\n";
    assert!(output.ends_with(summary), "{output}");
    for more in [&["--all-infos"][..], &["--format", "json"], &["--format", "github"]] {
        assert_eq!(run(&[&installed[..], more].concat()), run(&[&plain[..], more].concat()));
    }
    assert!(run(&[&plain[..], &["--all-infos"]].concat()) == run(&plain));
    // In a group the files are named from where the command ran, and still found.
    let base = root.join("src").to_string_lossy().into_owned();
    let (_, output) = run(&[&installed[..], &["--grouped-from", &base]].concat());
    assert!(!output.contains("ui/a.ts"), "{output}");
    assert!(output.ends_with("\n3 diagnostic(s), 1 error(s)\nkirana-style counts: 3 1 0\n"), "{output}");
    fs::remove_dir_all(root).unwrap();
}

/// One group of a workspace check, as the `kirana-style` package runs it (`--grouped-from`): its
/// files named from where the command ran, in every format, `--max-warnings` left to the package,
/// and the counts it totals on the last line.
#[test]
fn a_group_of_a_workspace_check_names_files_from_where_it_ran_and_counts() {
    let warn = b"import { css, firstThatWorks } from \"@kirana-style/core\"\nexport const a = css({ \"--gap\": firstThatWorks(\"1dvh\", \"1vh\") })\n";
    let root = temp(&[("apps/web/src/warn.ts", warn)]);
    let config = format!(r#"{{"root":{:?}}}"#, root.join("apps/web").to_string_lossy());
    let src = root.join("apps/web/src").to_string_lossy().into_owned();
    let base = root.to_string_lossy().into_owned();
    let group = ["--config-json", &config, "check", &src, "--grouped-from", &base, "--max-warnings", "0"];
    let (code, output) = run(&group);
    assert_eq!(code, 0, "the package applies the cap to the total: {output}");
    assert!(output.contains("╭─[apps/web/src/warn.ts:2:"), "{output}");
    assert!(output.ends_with("\n1 diagnostic(s), 0 error(s), 1 warning(s)\nkirana-style counts: 1 0 1\n"), "{output}");
    let (_, output) = run(&[&group[..], &["--format", "github"]].concat());
    assert!(output.starts_with("::warning file=apps/web/src/warn.ts,line=2,"), "{output}");
    assert!(output.ends_with("\nkirana-style counts: 1 0 1\n"), "{output}");
    let (_, output) = run(&[&group[..], &["--format", "json"]].concat());
    let (array, counts) = output.trim_end().rsplit_once('\n').unwrap();
    assert_eq!(counts, "kirana-style counts: 1 0 1");
    assert_eq!(serde_json::from_str::<serde_json::Value>(array).unwrap()[0]["file"], "apps/web/src/warn.ts");
    // From inside the package, a name climbs out of the folder and back.
    let inside = root.join("apps/web/src/deeper").to_string_lossy().into_owned();
    let (_, output) = run(&["--config-json", &config, "check", &src, "--grouped-from", &inside, "--format", "github"]);
    assert!(output.starts_with("::warning file=../warn.ts,"), "{output}");
    // A configuration that does not validate still counts its problems.
    let (code, output) = run(&["--config-json", r#"{"jsx":"vue"}"#, "check", &src, "--grouped-from", &base]);
    assert_eq!(code, 2);
    assert!(output.ends_with("\n1 diagnostic(s), 1 error(s)\nkirana-style counts: 1 1 0\n"), "{output}");
    fs::remove_dir_all(root).unwrap();
}

/// A group checked with other configurations (`--other-configurations`) leaves a relation it exports
/// and anchors but never reads, and names it on the line before the counts, after the relations it
/// reads; run again with what the others read (`--read-elsewhere`), it reports the rest (D-090).
#[test]
fn a_group_among_other_configurations_leaves_an_exported_relation_to_the_run() {
    let root = temp(&[
        (
            "packages/ui/src/axes.ts",
            br#"import { relation } from "@kirana-style/core"
const ui = relation("ui")
export const axes = { anchor: ui.anchor, dark: ui.within("[data-mode]") }
export const list = relation("list")
"#,
        ),
        (
            "packages/ui/src/root.tsx",
            br#"import { css } from "@kirana-style/core"
import { axes, list } from "./axes"
const item = css({ gap: { base: 0, [list.within(":hover")]: "1px" } })
export const Root = () => <div sx={[axes.anchor, list.anchor]}><i sx={item} /></div>
"#,
        ),
    ]);
    let config = format!(r#"{{"root":{:?}}}"#, root.join("packages/ui").to_string_lossy());
    let src = root.join("packages/ui/src").to_string_lossy().into_owned();
    let base = root.to_string_lossy().into_owned();
    let group = ["--config-json", &config, "check", &src, "--grouped-from", &base];
    // Alone, the configuration is the whole project.
    let (_, output) = run(&group);
    assert!(output.contains(r#"relation "ui" is anchored but never read"#), "{output}");
    assert!(output.ends_with("\nkirana-style counts: 1 0 1\n"), "{output}");
    assert!(!output.contains("kirana-style relations"), "{output}");
    // Among others, it is left and named.
    let (_, output) = run(&[&group[..], &["--other-configurations"]].concat());
    assert!(!output.contains("never read"), "{output}");
    let lines: Vec<&str> = output.trim_end().lines().collect();
    assert_eq!(lines[lines.len() - 1], "kirana-style counts: 0 0 0");
    let (read, left) =
        lines[lines.len() - 2].strip_prefix("kirana-style relations: ").unwrap().split_once(';').unwrap();
    assert!(!read.is_empty() && !left.is_empty() && !read.contains(',') && read != left, "{output}");
    // Told that another configuration reads it, it reports nothing; told of another relation, it does.
    let (_, output) = run(&[&group[..], &[format!("--read-elsewhere={left}").as_str()]].concat());
    assert!(output.ends_with("\nkirana-style counts: 0 0 0\n"), "{output}");
    let (_, output) = run(&[&group[..], &[format!("--read-elsewhere={read}").as_str()]].concat());
    assert!(output.ends_with("\nkirana-style counts: 1 0 1\n"), "{output}");
    fs::remove_dir_all(root).unwrap();
}

const DESIGN_TOKENS: &[u8] = br##"import { defineTokens } from "@kirana-style/core"
export const color = defineTokens("color", { brand: "light-dark(#000, #fff)", muted: "#888" }, { variable: true })
export const space = defineTokens("space", { x: "1rem" })
"##;
const DESIGN: &[u8] =
    br#"import { counterStyle, css, defineTheme, keyframes, positionTry, recipe, relation, viewTransition } from "@kirana-style/core"
import { color } from "./tokens"
export const ocean = defineTheme(color, { brand: "navy" })
export const button = recipe({
  base: { color: color.brand },
  variants: { size: { sm: { height: "1rem" }, md: { height: "2rem" } }, tone: { quiet: {} } },
  compoundVariants: [{ size: "sm", tone: "quiet", css: { opacity: 0.5 } }],
  defaultVariants: { size: "md" },
})
export const card = recipe({ slots: ["root", "title"], base: { root: {}, title: {} } })
export const spin = keyframes({ to: { transform: "rotate(1turn)" } })
export const below = positionTry({ positionArea: "bottom" })
export const slide = viewTransition({ old: { animationDuration: "1s" } })
export const check = counterStyle({ system: "cyclic", symbols: '"*"' })
export const field = relation("field")
export const plain = css({ color: "red" })
export const count = 3
export { spin as rotate }
"#;

#[test]
fn exports_the_design_system() {
    let root = temp(&[("src/tokens.ts", DESIGN_TOKENS), ("src/design.ts", DESIGN)]);
    let config = format!(r#"{{"root":{:?}}}"#, root.to_string_lossy());
    let (code, output) = run(&["--config-json", &config, "export"]);
    assert_eq!(code, 0, "{output}");
    let json: serde_json::Value = serde_json::from_str(&output).unwrap();
    let mut shown = json.clone();
    shown["engine"] = "[version]".into();
    insta::assert_snapshot!(serde_json::to_string_pretty(&shown).unwrap());

    let out = root.join("design-system.json").to_string_lossy().into_owned();
    let src = root.join("src").to_string_lossy().into_owned();
    let (code, output) = run(&["--config-json", &config, "export", &src, "--out", &out]);
    assert_eq!((code, output.trim()), (0, format!("wrote {out}").as_str()));
    assert_eq!(serde_json::from_str::<serde_json::Value>(&fs::read_to_string(&out).unwrap()).unwrap(), json);
    let blocked = root.join("src/tokens.ts/x.json").to_string_lossy().into_owned();
    let (code, output) = run(&["--config-json", &config, "export", "--out", &blocked]);
    assert_eq!(code, 1);
    assert!(output.starts_with("cannot write"));
    let missing = root.join("scr").to_string_lossy().into_owned();
    let (code, output) = run(&["--config-json", &config, "export", &missing]);
    assert_eq!((code, output), (2, format!("kirana-style export: {missing} does not exist\n")));
    fs::remove_dir_all(root).unwrap();

    // A file that cannot be read exports nothing; the exit code says the project has an error.
    let root = temp(&[("binary.ts", &[0xff, 0xfe, 0x00])]);
    let config = format!(r#"{{"root":{:?}}}"#, root.to_string_lossy());
    let (code, output) = run(&["--config-json", &config, "export"]);
    assert_eq!(code, 1);
    let json: serde_json::Value = serde_json::from_str(&output).unwrap();
    assert_eq!(json["tokens"], serde_json::json!([]));
    fs::remove_dir_all(root).unwrap();
}

/// `export --definitions` gives what each exported style and recipe evaluates to.
#[test]
fn exports_definitions() {
    let root = temp(&[
        ("src/tokens.ts", DESIGN_TOKENS),
        (
            "src/styles.ts",
            br##"import { css, keyframes, positionTry, recipe, relation, select } from "@kirana-style/core"
import { color, space } from "./tokens"
export const field = relation("field")
const spin = keyframes({ to: { transform: "rotate(1turn)" } })
const below = positionTry({ positionArea: "bottom" })
export const styles = {
  root: css(field.anchor, { padding: space.x, color: { base: color.brand, ":hover": "red" } }),
  label: css({ opacity: { [field.within(":focus-within")]: 1 }, [select.child("svg")]: { width: "1rem" } }),
  reset: css({ padding: null, margin: { ":hover": null } }),
  themed: css({ [color.muted]: "#999", animationName: spin }),
  edges: css({
    color: {
      "@container card (width > 30rem)": "red",
      "@container (width > 1px)": "blue",
      "@supports (display: grid)": "green",
      [field.after(":checked")]: "navy",
      [field.before(":checked")]: "teal",
      [field.parent()]: "olive",
    },
    "::after": { content: '""' },
    padding: "1px",
    paddingTop: "2px",
    positionTryFallbacks: below,
  }),
  unfolded: css(css({ padding: "1px" }), { paddingTop: null }),
  count: 3,
}
export const chip = recipe({ slots: ["root"], base: { root: { height: "1rem" } }, variants: { size: { lg: { root: { height: "2rem" } } } } })
"##,
        ),
    ]);
    let config = format!(r#"{{"root":{:?}}}"#, root.to_string_lossy());
    let src = root.join("src").to_string_lossy().into_owned();
    let (_, check) = run(&["--config-json", &config, "check", &src]);
    let (code, output) = run(&["--config-json", &config, "export", "--definitions"]);
    assert_eq!(code, 0, "{check}");
    let json: serde_json::Value = serde_json::from_str(&output).unwrap();
    let styles = json["styles"].as_array().unwrap();
    let names: Vec<&str> = styles.iter().map(|style| style["name"].as_str().unwrap()).collect();
    assert_eq!(
        names,
        ["styles.root", "styles.label", "styles.reset", "styles.themed", "styles.edges", "styles.unfolded"]
    );
    // A shorthand a later style partly removes unfolds into its longhands; the unfold sets nothing.
    let unfolded: Vec<String> = styles[5]["entries"]
        .as_array()
        .unwrap()
        .iter()
        .map(|entry| format!("{} {}", entry["property"].as_str().unwrap(), entry["value"]))
        .collect();
    assert_eq!(
        unfolded,
        ["padding-bottom \"1px\"", "padding-left \"1px\"", "padding-right \"1px\"", "padding-top null"]
    );
    let kinds: Vec<String> = styles[4]["entries"]
        .as_array()
        .unwrap()
        .iter()
        .flat_map(|entry| entry["conditions"].as_array().cloned().unwrap_or_default())
        .map(|condition| format!("{} {} {}", condition["kind"], condition["text"], condition["placement"]))
        .collect();
    assert!(kinds.contains(&r#""container" "card (width > 30rem)" null"#.to_owned()), "{kinds:#?}");
    assert!(kinds.contains(&r#""container" "(width > 1px)" null"#.to_owned()), "{kinds:#?}");
    assert!(kinds.contains(&r#""supports" "(display: grid)" null"#.to_owned()), "{kinds:#?}");
    assert!(kinds.contains(&r#""relation" ":checked" "after""#.to_owned()), "{kinds:#?}");
    assert!(kinds.contains(&r#""relation" ":checked" "before""#.to_owned()), "{kinds:#?}");
    assert!(kinds.contains(&r#""relation" "" "parent""#.to_owned()), "{kinds:#?}");
    assert!(styles[4]["entries"].as_array().unwrap().iter().any(|entry| entry["target"] == "::after"));
    let root_style = &styles[0];
    assert_eq!(root_style["anchors"], serde_json::json!(["field"]));
    assert_eq!(root_style["entries"][1]["tokens"], serde_json::json!(["color.brand"]));
    assert_eq!(root_style["entries"][2]["conditions"], serde_json::json!([{ "kind": "pseudo", "text": ":hover" }]));
    assert_eq!(
        styles[1]["entries"][0]["conditions"][0],
        serde_json::json!({ "kind": "relation", "text": ":focus-within", "relation": "field", "placement": "within" })
    );
    assert_eq!(styles[1]["entries"][1]["target"], "> svg");
    // `padding: null` removes under every condition; `{ ":hover": null }` under its own.
    assert_eq!(
        styles[2]["entries"][0],
        serde_json::json!({ "property": "padding", "value": null, "conditions": null })
    );
    // The whole box removed on both axes, and the hover removal after it.
    let removed: Vec<&str> =
        styles[2]["entries"].as_array().unwrap().iter().filter_map(|entry| entry["property"].as_str()).collect();
    assert!(removed.contains(&"padding-inline") && removed.contains(&"padding-block-end"), "{removed:?}");
    assert!(styles[2]["entries"].as_array().unwrap().iter().any(|entry| entry["conditions"][0]["text"] == ":hover"));
    assert_eq!(styles[3]["entries"][0]["assigns"], "color.muted");
    assert_eq!(styles[3]["entries"][1]["keyframes"].as_array().unwrap().len(), 1);
    let parts = &json["recipes"][0]["parts"];
    assert_eq!(parts[1]["options"], serde_json::json!({ "size": "lg" }));
    assert_eq!(parts[1]["entries"][0]["value"], "2rem");
    // Without the flag, neither appears.
    let (_, output) = run(&["--config-json", &config, "export"]);
    let plain: serde_json::Value = serde_json::from_str(&output).unwrap();
    assert!(plain.get("styles").is_none() && plain["recipes"][0].get("parts").is_none());
    fs::remove_dir_all(root).unwrap();
}

/// `export --definitions` says how each entry was written, so a tool can write the style back as
/// source: the keys down to it in order, the value as the source spells it, and every token
/// it reads, constant ones included.
#[test]
fn exports_how_entries_were_written() {
    let root = temp(&[
        ("src/tokens.ts", DESIGN_TOKENS),
        (
            "src/edge.ts",
            b"import { color, space } from \"./tokens\"\nexport const edge = `${space.x} 0`\nexport const ring = `0 0 1px ${color.brand}`\n",
        ),
        (
            "src/styles.ts",
            br##"import { css, firstThatWorks, keyframes, mode, relation, select } from "@kirana-style/core"
import { color, space } from "./tokens"
import { edge, ring } from "./edge"
const field = relation("field")
const lyra = "[data-base=lyra]"
const spin = keyframes({ to: { opacity: 0 } })
const gap = `0 ${space.x}`
export const scheme = mode.dark
export const anchor = css(field.anchor)
export const styles = css({
  zIndex: 0,
  opacity: 0.5,
  padding: space.x,
  boxShadow: `inset ${gap} ${space.x} ${2}px ${color.brand}`,
  textShadow: ring,
  inset: edge,
  cursor: `pointer`,
  color: { [lyra]: { ":hover": color.brand } },
  backgroundColor: { ":hover": { [lyra]: "red", [field.within(":focus")]: "blue" } },
  width: firstThatWorks("100dvh", "100vh"),
  [select.child("svg")]: { height: "1rem" },
  [color.muted]: "#999",
  borderColor: { ":focus": null },
  animationName: spin,
})
"##,
        ),
    ]);
    let config = format!(r#"{{"root":{:?}}}"#, root.to_string_lossy());
    let (code, output) = run(&["--config-json", &config, "export", "--definitions"]);
    let json: serde_json::Value = serde_json::from_str(&output).unwrap();
    assert_eq!(code, 0, "{output}");
    let entries = |name: &str| -> Vec<serde_json::Value> {
        let style = json["styles"].as_array().unwrap().iter().find(|style| style["name"] == name).unwrap();
        style["entries"].as_array().unwrap().clone()
    };
    let entry = |property: &str| -> serde_json::Value {
        entries("styles").into_iter().find(|entry| entry["property"] == property).unwrap()
    };
    let written = |property: &str| {
        let entry = entry(property);
        serde_json::json!([entry["path"], entry["written"], entry.get("tokens")])
    };
    // A whole number stays whole; a constant token is named, not only its value.
    assert_eq!(written("z-index"), serde_json::json!([["zIndex"], 0, null]));
    assert_eq!(written("opacity"), serde_json::json!([["opacity"], 0.5, null]));
    assert_eq!(written("padding"), serde_json::json!([["padding"], { "token": "space.x" }, ["space.x"]]));
    // A template keeps its tokens through a template it reads, beside text and numbers; each token
    // is listed once.
    assert_eq!(
        written("box-shadow")[1],
        serde_json::json!({
            "template": [
                "inset 0 ",
                { "token": "space.x" },
                " ",
                { "token": "space.x" },
                " 2px ",
                { "token": "color.brand" }
            ]
        })
    );
    assert_eq!(written("box-shadow")[2], serde_json::json!(["space.x", "color.brand"]));
    // A template built in another module, and one that reads no token, read as their text.
    assert_eq!(written("top")[1], "1rem 0");
    // A variable token is still named from the compiled text.
    assert_eq!(written("text-shadow")[2], serde_json::json!(["color.brand"]));
    assert_eq!(written("cursor")[1], "pointer");
    // The nesting order the condition set forgets.
    assert_eq!(written("color")[0], serde_json::json!(["color", "[data-base=lyra]", ":hover"]));
    let background = entries("styles").into_iter().filter(|entry| entry["property"] == "background-color");
    let paths: Vec<serde_json::Value> = background.map(|entry| entry["path"].clone()).collect();
    assert_eq!(
        paths,
        [
            serde_json::json!(["backgroundColor", ":hover", "[data-base=lyra]"]),
            serde_json::json!(["backgroundColor", ":hover", {
                "conditions": [{ "kind": "relation", "text": ":focus", "relation": "field", "placement": "within" }]
            }]),
        ]
    );
    assert_eq!(written("width")[1], serde_json::json!({ "firstThatWorks": ["100dvh", "100vh"] }));
    assert_eq!(written("height")[0], serde_json::json!([{ "select": "> svg" }, "height"]));
    let assigned = entries("styles").into_iter().find(|entry| entry["assigns"] == "color.muted").unwrap();
    assert_eq!(assigned["path"], serde_json::json!([{ "token": "color.muted" }]));
    // A removal has a path and no written value; a keyframes value is named by `keyframes`.
    assert_eq!(written("border-color"), serde_json::json!([["borderColor", ":focus"], null, null]));
    assert_eq!(written("animation-name"), serde_json::json!([["animationName"], null, null]));
    // A handle the compiler builds itself was written by no one.
    assert!(entries("scheme")[0].get("path").is_none());
    fs::remove_dir_all(root).unwrap();
}

/// `--help` lists every command with one line, the ones the `kirana-style` package runs in Node.js
/// too, and no help text names an internal specification or decision id. Those commands reached
/// through the engine alone say where they run.
#[test]
fn help_lists_every_command_and_no_internal_id() {
    let (code, help) = run(&["--help"]);
    assert_eq!(code, 0);
    let listed: Vec<&str> = help
        .lines()
        .skip_while(|line| *line != "Commands:")
        .skip(1)
        .take_while(|line| !line.is_empty())
        .filter_map(|line| line.split_whitespace().next())
        .collect();
    let commands = ["init", "check", "build", "dev", "analyze", "export", "trace", "migrate", "ui", "doctor", "lsp"];
    assert_eq!(listed, commands, "{help}");
    for name in kirana_cli::NODE_COMMANDS {
        assert!(listed.contains(name), "{name}");
        assert_eq!(
            run(&[name, "--help"]),
            (2, format!("kirana-style {name} runs in Node.js: run it through the kirana-style package\n"))
        );
    }
    let mut texts = vec![help];
    for command in commands {
        texts.push(run(&[command, "--help"]).1);
    }
    for from in ["stylex", "tailwind", "css-modules", "styled-components"] {
        texts.push(run(&["migrate", from, "--help"]).1);
    }
    let id = internal_id(&texts.join("\n"));
    assert_eq!(id, None);
}

/// The first internal id in `text`: a requirement (`KRN-DX-011`), a decision (`D-049`), or a
/// feedback or experiment number.
fn internal_id(text: &str) -> Option<String> {
    let words = text.split(|c: char| !(c.is_ascii_alphanumeric() || c == '-'));
    words
        .filter(|word| {
            let parts: Vec<&str> = word.split('-').collect();
            match parts.as_slice() {
                ["KRN", family, number] => {
                    family.chars().all(|c| c.is_ascii_uppercase()) && number.parse::<u32>().is_ok()
                }
                ["D" | "KF" | "E", number] => number.len() >= 2 && number.parse::<u32>().is_ok(),
                _ => false,
            }
        })
        .map(str::to_owned)
        .next()
}
