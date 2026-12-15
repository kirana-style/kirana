//! A member of an object whose value is static is read as that value, though another member of
//! the object is known only at runtime: the object is held to the test a static one is, and only
//! what is static in it is taken.

use std::fs;
use std::path::PathBuf;
use std::sync::Arc;

use kirana_diagnostics::Code;
use kirana_project::{Project, Transformed};
use kirana_shared::OsFs;

fn temp_project(files: &[(&str, &str)]) -> (PathBuf, Project) {
    let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
    let root = std::env::temp_dir().join(format!("kirana-static-members-{}-{nanos}", std::process::id()));
    fs::create_dir_all(&root).unwrap();
    fs::write(root.join("package.json"), r#"{"name":"static-members"}"#).unwrap();
    for (name, contents) in files {
        fs::write(root.join(name), contents).unwrap();
    }
    let config = format!(r#"{{"root":{:?}}}"#, root.to_string_lossy());
    (root.clone(), Project::new(&config, Arc::new(OsFs)).unwrap())
}

const PRELUDE: &str = "import { css } from \"@kirana-style/core\"\nconst styles = { text: css({ color: \"red\" }), code: css({ lineHeight: String(Date.now()) }) }\n";

fn transform(body: &str) -> (Transformed, String) {
    let (root, project) = temp_project(&[]);
    let source = format!("{PRELUDE}{body}\n");
    (project.transform(&root.join("app.tsx"), &source), source)
}

fn codes(result: &Transformed) -> Vec<Code> {
    result.diagnostics.iter().map(|diagnostic| diagnostic.code).filter(|code| *code != Code::DynamicBridged).collect()
}

/// The element that names the static member is compiled to its class, and its site is recorded
/// as any static element's is, so the editor and the stylesheet's source map have a place for it.
#[test]
fn a_static_member_is_a_class_with_its_site() {
    let (root, project) = temp_project(&[]);
    let path = root.join("app.tsx");
    let source =
        format!("{PRELUDE}export const A = () => <p><span sx={{styles.text}} /><code sx={{styles.code}} /></p>\n");
    let result = project.transform(&path, &source);
    let code = result.code.unwrap();
    assert!(code.contains("<span className=\"k50_D9ur\" />"), "{code}");
    assert!(code.contains("<code {...__k.sx([(styles.code)])} />"), "{code}");
    assert_eq!(result.diagnostics.iter().map(|d| d.code).collect::<Vec<_>>(), [Code::DynamicBridged]);
    let at = u32::try_from(source.find("sx={styles.text}").unwrap()).unwrap();
    let sites = project.sites(&path);
    let site = sites.iter().find(|site| site.span.start == at).unwrap_or_else(|| panic!("{sites:#?}"));
    assert_eq!(
        site.atoms.iter().map(|atom| (atom.property.as_str(), atom.value.as_str())).collect::<Vec<_>>(),
        [("color", "red")]
    );
}

/// A pattern that takes a static member holds it, as a member read does; one that takes the member
/// known only at runtime is read at runtime.
#[test]
fn a_destructured_static_member_is_a_class() {
    let (result, _) =
        transform("const { text, code } = styles\nexport const A = () => <p><span sx={text} /><code sx={code} /></p>");
    let code = result.code.unwrap();
    assert!(code.contains("<span className=\"k50_D9ur\" />"), "{code}");
    assert!(code.contains("<code {...__k.sx([(code)])} />"), "{code}");
}

/// A read that stays at runtime reports what the object depends on, as before; a static member
/// depends on nothing, so a read of it reports nothing. A namespace import is such an object when
/// one of its module's exports is not static.
#[test]
fn only_a_runtime_read_reports_what_the_object_depends_on() {
    let parts = "import { css } from \"@kirana-style/core\"\nexport { icon } from \"./missing\"\nexport const text = css({ color: \"red\" })\n";
    let (root, project) = temp_project(&[("parts.ts", parts)]);
    let read = |member: &str| {
        let source =
            format!("import * as parts from \"./parts\"\nexport const A = () => <p sx={{parts.{member}}} />\n");
        let result = project.transform(&root.join("app.tsx"), &source);
        let reports: Vec<(Code, String)> = result
            .diagnostics
            .iter()
            .map(|d| (d.code, source[d.span.start as usize..d.span.end as usize].to_owned()))
            .collect();
        (result.code.unwrap_or_default(), reports)
    };
    let (code, reports) = read("text");
    assert_eq!(reports, []);
    assert!(code.contains("<p className=\"k50_D9ur\" />"), "{code}");
    let (code, reports) = read("icon");
    assert_eq!(reports, [(Code::UnresolvedImport, "parts".to_owned())]);
    assert!(code.contains("<p {...__k.sx([(parts.icon)])} />"), "{code}");
}

/// A style written out in full that reads a static member of such an object folds it.
#[test]
fn a_written_out_style_reads_a_static_member() {
    let (root, project) = temp_project(&[]);
    let palette = "import { css } from \"@kirana-style/core\"\nconst palette = { red: \"crimson\", later: String(Date.now()) }\nexport const a = css({ color: palette.red })\n";
    for name in ["a.ts", "b.ts"] {
        let result = project.transform(&root.join(name), palette);
        assert_eq!(codes(&result), []);
        assert!(result.code.unwrap().contains("export const a = \"k50_"), "{name}");
    }
    assert!(project.stylesheet(false).contains("color: crimson"));
}

/// In a helper, a member of such an object is read when no parameter decides it: a key that is a
/// parameter, an object chosen at runtime or a member known only at runtime leave the call a
/// runtime value.
#[test]
fn a_helper_reads_a_static_member_no_parameter_decides() {
    let plain = "const plain = { text: css({ color: \"blue\" }) }\n";
    for (helper, folds) in [
        ("const pick = (loud: boolean) => (loud ? styles.text : plain.text)", true),
        ("const pick = (key: \"text\") => styles[key]", false),
        ("const pick = (loud: boolean) => (loud ? styles : plain).text", false),
        ("const pick = (loud: boolean) => (loud ? styles.code : plain.text)", false),
        ("const pick = (loud: boolean) => (loud ? globalThis.styles.text : plain.text)", false),
    ] {
        let (result, _) =
            transform(&format!("{plain}{helper}\nexport const A = () => <p sx={{pick(\"text\" as never)}} />"));
        let code = result.code.unwrap();
        assert_eq!(code.contains("<p className="), folds, "{helper}\n{code}");
    }
}

/// `export default` of such an object gives an importer its static members, as `export const` does.
#[test]
fn a_default_export_keeps_its_static_members() {
    let shared = "import { css } from \"@kirana-style/core\"\nconst shared = { text: css({ color: \"teal\" }), code: css({ lineHeight: String(Date.now()) }) }\nexport default shared\n";
    let (root, project) = temp_project(&[("shared.ts", shared)]);
    let source =
        "import shared from \"./shared\"\nexport const A = () => <p><b sx={shared.text} /><i sx={shared.code} /></p>\n";
    let code = project.transform(&root.join("app.tsx"), source).code.unwrap();
    assert!(code.contains("<b className=\"k50_s0K3\" />"), "{code}");
    assert!(code.contains("<i {...__k.sx([(shared.code)])} />"), "{code}");
}
