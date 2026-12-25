//! The `kirana-style` command line ([12-tooling-and-dx](../../../../spec/12-tooling-and-dx.md)).
//! The binary is shipped through the native addon (`runCli`), so one artifact serves the bundler
//! adapters and the command line.

mod analyze;
mod diff;
mod report;

use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use clap::{Parser, Subcommand, ValueEnum};
use kirana_diagnostics::{Diagnostic, LineIndex, Severity, render_github, render_human, render_json_located};
pub use kirana_project::plain_path;
use kirana_project::{Elsewhere, Project};
use kirana_shared::OsFs;

#[derive(Parser, Debug)]
#[command(
    name = "kirana-style",
    version,
    about = "Styling, compiled.",
    arg_required_else_help = true,
    disable_help_subcommand = true
)]
struct Cli {
    /// The resolved configuration as JSON, which the `kirana-style` package passes after loading
    /// kirana.config.*; not for people.
    #[arg(long, global = true, default_value = "{}", hide = true)]
    config_json: String,
    /// The file that configuration was loaded from, as a problem with it names the file; the
    /// `kirana-style` package passes it beside `--config-json`.
    #[arg(long, global = true, hide = true)]
    config_name: Option<String>,
    #[command(subcommand)]
    command: Command,
}

/// The commands the `kirana-style` package runs in Node.js itself, because they read and write the
/// project around the compiler or load another package: they are listed here so that `--help` lists
/// every command, and their own `--help` is the package's.
pub const NODE_COMMANDS: &[&str] = &["init", "dev", "ui", "doctor"];

#[derive(Subcommand, Debug)]
enum Command {
    /// Set a project up: the configuration, the bundler plugin, the stylesheet and the `sx` types.
    #[command(disable_help_flag = true)]
    Init {
        #[arg(trailing_var_arg = true, allow_hyphen_values = true, hide = true)]
        args: Vec<String>,
    },
    /// Report diagnostics without writing anything.
    Check {
        /// Files and directories to check.
        paths: Vec<PathBuf>,
        #[arg(long, value_enum, default_value_t = Format::Human)]
        format: Format,
        /// Fail when more than this many warnings are reported, as when an error is.
        #[arg(long)]
        max_warnings: Option<usize>,
        /// Also report how much work the engine did: modules seen, skipped and parsed.
        #[arg(long)]
        stats: bool,
        /// Print the infos in installed components too, which are otherwise only counted: those in a
        /// file `kirana-style ui` installed and nobody has edited since.
        #[arg(long)]
        all_infos: bool,
        /// A file installed from a registry and unchanged, named from the project's root, whose infos
        /// are counted rather than printed; the `kirana-style` package reads the lockfile.
        #[arg(long, value_name = "FILE", hide = true)]
        installed: Vec<String>,
        /// Read this configuration file for every path, instead of each path's nearest kirana.config.*
        /// (the kirana-style package reads it).
        #[arg(long, value_name = "FILE")]
        config: Option<PathBuf>,
        /// One group of a check the `kirana-style` package runs over several configurations: files
        /// are named from this directory, where the command ran, `--max-warnings` is left to the
        /// package, which totals the groups, and the output ends with the counts it adds up.
        #[arg(long, value_name = "DIR", hide = true)]
        grouped_from: Option<PathBuf>,
        /// A group checked with other configurations: a relation this one exports and anchors but
        /// never reads may be read by another, so it is not reported, and a line before the counts
        /// names the relations this configuration reads, then those it left.
        #[arg(long, hide = true)]
        other_configurations: bool,
        /// A relation, by its marker, that another configuration of the run reads: the package names
        /// them when it runs a group again, to report the relations no configuration reads.
        #[arg(long, value_name = "MARKER", hide = true)]
        read_elsewhere: Vec<String>,
    },
    /// Compile files and directories and write the stylesheet.
    Build {
        /// Files and directories to compile; the project root when none are given.
        paths: Vec<PathBuf>,
        /// Where to write the stylesheet.
        #[arg(long)]
        out: PathBuf,
        /// Write minified CSS.
        #[arg(long)]
        minify: bool,
        /// Also write a source map beside the stylesheet (`<out>.map`), so a browser's Styles pane
        /// shows the `css()` call behind each rule.
        #[arg(long)]
        source_map: bool,
    },
    /// Watch files and rewrite the stylesheet when they change, for a project without a bundler
    /// plugin.
    #[command(disable_help_flag = true)]
    Dev {
        #[arg(trailing_var_arg = true, allow_hyphen_values = true, hide = true)]
        args: Vec<String>,
    },
    /// Report what the stylesheet holds and why, and the tokens nothing reads.
    ///
    /// Atoms and reuse, bytes by layer and by module, runtime values and recipes, themes, unproven
    /// relation reads, tokens nothing reads.
    Analyze {
        /// Files and directories to compile; the project root when none are given.
        paths: Vec<PathBuf>,
        /// Print JSON instead of the summary.
        #[arg(long, conflicts_with = "html")]
        json: bool,
        /// Write a self-contained HTML report to this file.
        #[arg(long)]
        html: Option<PathBuf>,
    },
    /// Describe the design system as JSON: tokens, themes, recipes, relations and named definitions,
    /// each with the file that declares it.
    Export {
        /// Sources to read; the project root when none are given.
        paths: Vec<PathBuf>,
        /// Write the JSON to this file instead of printing it.
        #[arg(long)]
        out: Option<PathBuf>,
        /// Also give each exported style's and recipe's evaluated definition: its entries with their
        /// conditions, the tokens they read and the relations they anchor.
        #[arg(long)]
        definitions: bool,
        /// Read this configuration file for every path, instead of each path's nearest kirana.config.*
        /// (the kirana-style package reads it).
        #[arg(long, value_name = "FILE")]
        config: Option<PathBuf>,
    },
    /// What a bug report needs from the engine, as JSON (`kirana-style doctor --report` runs it).
    #[command(hide = true)]
    Report {
        /// Sources to compile; the project root when none are given.
        paths: Vec<PathBuf>,
    },
    /// Explain which value wins for a property at `file:line`.
    ///
    /// Several `file:line property` pairs are answered in one compile.
    Trace {
        /// `file:line property`, once or several times.
        #[arg(required = true, num_args = 2.., value_names = ["LOCATION", "PROPERTY"])]
        queries: Vec<String>,
        #[arg(long, value_enum, default_value_t = TraceFormat::Human)]
        format: TraceFormat,
        /// Read this configuration file for every path, instead of each path's nearest kirana.config.*
        /// (the kirana-style package reads it).
        #[arg(long, value_name = "FILE")]
        config: Option<PathBuf>,
    },
    /// Rewrite sources from another styling system: Tailwind, StyleX, CSS Modules, styled-components
    /// or Emotion.
    Migrate {
        #[command(subcommand)]
        from: From,
    },
    /// Install components from a registry and keep them up to date, with @kirana-style/registry.
    #[command(disable_help_flag = true)]
    Ui {
        #[arg(trailing_var_arg = true, allow_hyphen_values = true, hide = true)]
        args: Vec<String>,
    },
    /// Say what the project's Kirana setup is and what is missing; `--report` writes a bug report.
    #[command(disable_help_flag = true)]
    Doctor {
        #[arg(trailing_var_arg = true, allow_hyphen_values = true, hide = true)]
        args: Vec<String>,
    },
    /// Start the language server on stdin and stdout; editors run it, people rarely do.
    Lsp,
}

/// How `kirana-style check` prints its diagnostics.
#[derive(ValueEnum, Clone, Copy, Debug, PartialEq, Eq)]
enum Format {
    /// For a terminal, with the source line.
    Human,
    /// One JSON array: each diagnostic's code, name, severity, file, span, line and column, message
    /// and help.
    Json,
    /// GitHub Actions workflow commands, which annotate the pull request's files.
    Github,
}

/// How `kirana-style trace` prints its answers.
#[derive(ValueEnum, Clone, Copy, Debug, PartialEq, Eq)]
enum TraceFormat {
    /// Aligned for reading.
    Human,
    /// One JSON array, an answer per query: each entry's value, conditions with their kind, layer,
    /// target, recipe part and the ladder step that ranks it.
    Json,
}

#[derive(Subcommand, Debug)]
enum From {
    /// Rewrite StyleX sources. Prints a diff and a report; `--write` applies it.
    Stylex {
        paths: Vec<PathBuf>,
        /// Apply the rewrite instead of only showing it.
        #[arg(long)]
        write: bool,
        /// Also write the report to this file.
        #[arg(long)]
        report: Option<PathBuf>,
    },
    /// Rewrite Tailwind class strings into css() objects, with the configured utility grammar.
    /// Prints a diff and a report; `--write` applies it.
    Tailwind {
        /// Sources, and the CSS files whose `@custom-variant`s and `@utility`s they use.
        paths: Vec<PathBuf>,
        /// Apply the rewrite instead of only showing it.
        #[arg(long)]
        write: bool,
        /// Also write the report to this file.
        #[arg(long)]
        report: Option<PathBuf>,
    },
    /// Rewrite CSS Modules: each `*.module.css` among the paths becomes a module of handles beside it,
    /// and the scripts importing it read the handles. Prints a diff and a report; `--write` applies it.
    #[command(name = "css-modules")]
    CssModules {
        /// Sources and the CSS modules they import.
        paths: Vec<PathBuf>,
        /// Apply the rewrite instead of only showing it.
        #[arg(long)]
        write: bool,
        /// Also write the report to this file.
        #[arg(long)]
        report: Option<PathBuf>,
    },
    /// Rewrite styled-components and Emotion sources: styled components, css, keyframes and the css
    /// prop. Prints a diff and a report; `--write` applies it.
    #[command(name = "styled-components", visible_alias = "emotion")]
    StyledComponents {
        paths: Vec<PathBuf>,
        /// Apply the rewrite instead of only showing it.
        #[arg(long)]
        write: bool,
        /// Also write the report to this file.
        #[arg(long)]
        report: Option<PathBuf>,
    },
}

/// Runs the command line; returns the exit code. Output goes to `out`, without colours.
pub fn run(args: &[String], out: &mut dyn Write) -> i32 {
    run_coloured(args, out, false)
}

/// Runs the command line as [`run`] does; `colour` adds ANSI colours to the diagnostics, for a
/// terminal that shows them ([`kirana_diagnostics::colour`]).
pub fn run_coloured(args: &[String], out: &mut dyn Write, colour: bool) -> i32 {
    let cli = match Cli::try_parse_from(args) {
        Ok(cli) => cli,
        Err(error) => {
            let _ = write!(out, "{error}");
            return if error.use_stderr() { 2 } else { 0 };
        }
    };
    let mut config: serde_json::Value = match serde_json::from_str(&cli.config_json) {
        Ok(value) => value,
        Err(error) => {
            let _ = writeln!(out, "invalid --config-json: {error}");
            return 2;
        }
    };
    if config.get("root").is_none() {
        let root = std::env::current_dir().map(|dir| dir.to_string_lossy().into_owned()).unwrap_or_default();
        config["root"] = serde_json::Value::String(root);
    }
    let project = match Project::new(&config.to_string(), Arc::new(OsFs)) {
        Ok(project) => project,
        Err(mut diagnostics) => {
            if let Some(name) = &cli.config_name {
                for diagnostic in &mut diagnostics {
                    diagnostic.file.clone_from(name);
                }
            }
            // `check --format json` and `github` stay readable by the tool that asked for them.
            let (format, grouped) = match cli.command {
                Command::Check { format, grouped_from, .. } => (format, grouped_from.is_some()),
                _ => (Format::Human, false),
            };
            print_diagnostics(out, &diagnostics, format, &[], &[], colour);
            if grouped {
                let _ = writeln!(out, "{}", counts(&diagnostics));
            }
            return 2;
        }
    };
    match cli.command {
        Command::Init { .. } => node_only(out, "init"),
        Command::Dev { .. } => node_only(out, "dev"),
        Command::Ui { .. } => node_only(out, "ui"),
        Command::Doctor { .. } => node_only(out, "doctor"),
        // The server owns stdin and stdout, and opens its own session; `out` stays empty.
        Command::Lsp => kirana_lsp::serve_stdio(&config.to_string(), None),
        Command::Build { mut paths, out: target, minify, source_map } => {
            if let Some(code) = missing_path(out, "build", &paths) {
                return code;
            }
            if paths.is_empty() {
                paths.push(project.root().to_path_buf());
            }
            // A map points each rule at the key that wrote it, which entries record when asked.
            if source_map {
                project.record_written();
            }
            let (mut diagnostics, mut sources) = project.compile_paths(&paths);
            // The class map compiles its modules first, so the stylesheet holds their atoms (D-069).
            let map = project.class_map();
            // A module both in `paths` and in `classes.modules` reports once.
            for diagnostic in map.iter().flat_map(|map| &map.diagnostics) {
                if !diagnostics.contains(diagnostic) {
                    let text = fs::read_to_string(project.path_of(&diagnostic.file)).unwrap_or_default();
                    sources.push((diagnostic.file.clone(), text));
                    diagnostics.push(diagnostic.clone());
                }
            }
            print_diagnostics(out, &diagnostics, Format::Human, &sources, &[], colour);
            let mut css = project.stylesheet(minify);
            let mut writes = Vec::new();
            if source_map {
                let (file, text) = stylesheet_map(&project, &target, &css);
                css.push_str(if css.ends_with('\n') { "" } else { "\n" });
                css.push_str(&format!("/*# sourceMappingURL={} */\n", plain_name(&file)));
                writes.push((file, text));
            }
            writes.insert(0, (target, css));
            writes.extend(map.map(|map| (map.out, map.json)));
            for (file, text) in writes {
                // The folder the file goes in (`with_file_name("")`: empty for a bare file name).
                let _ = fs::create_dir_all(file.with_file_name(""));
                if let Err(error) = fs::write(&file, text) {
                    let _ = writeln!(out, "cannot write {}: {error}", file.display());
                    return 1;
                }
            }
            exit_code(&diagnostics)
        }
        Command::Check {
            mut paths,
            format,
            max_warnings,
            stats,
            all_infos,
            mut installed,
            grouped_from,
            other_configurations,
            read_elsewhere,
            ..
        } => {
            if all_infos {
                installed.clear();
            }
            if other_configurations {
                project.read_elsewhere(Elsewhere::Unknown);
            } else if !read_elsewhere.is_empty() {
                project.read_elsewhere(Elsewhere::Reads(read_elsewhere.into_iter().collect()));
            }
            // No path checks the project, as `report` does: checking nothing would print what a clean
            // project prints.
            if let Some(code) = missing_path(out, "check", &paths) {
                return code;
            }
            let given = !paths.is_empty();
            if !given {
                paths.push(project.root().to_path_buf());
            }
            let tree = project.compile_tree(&paths);
            if tree.checked == 0 && format == Format::Human {
                let place = if given {
                    paths.iter().map(|path| path.display().to_string()).collect::<Vec<_>>().join(", ")
                } else {
                    "the project".to_owned()
                };
                let _ = writeln!(out, "nothing checked: no script or component under {place}");
            }
            let (mut diagnostics, mut sources) = (tree.diagnostics, tree.sources);
            // A group of a workspace check names its files from where the command ran, so the names
            // of two packages' `src/a.tsx` differ, and a CI annotation finds its file.
            if let Some(base) = &grouped_from {
                let name = |file: &str| named_from(&project.path_of(file), base);
                for diagnostic in &mut diagnostics {
                    diagnostic.file = name(&diagnostic.file);
                }
                for (file, _) in &mut sources {
                    *file = name(file);
                }
                for file in &mut installed {
                    *file = name(file);
                }
            }
            print_diagnostics(out, &diagnostics, format, &sources, &installed, colour);
            if stats {
                let work = project.work();
                let share = if work.seen == 0 {
                    0.0
                } else {
                    f64::from(u32::try_from(work.prefiltered).unwrap_or(u32::MAX)) * 100.0
                        / f64::from(u32::try_from(work.seen).unwrap_or(u32::MAX))
                };
                let line = format!(
                    "{} module(s) seen, {} rejected by the prefilter ({share:.1} %), {} parsed, {} parsed for imports",
                    work.seen, work.prefiltered, work.parsed, work.resolved
                );
                // JSON is the array alone, so the line goes to standard error there.
                if format == Format::Json {
                    eprintln!("{line}");
                } else {
                    let _ = writeln!(out, "{line}");
                }
            }
            if other_configurations {
                let relations = project.relation_reads();
                let _ =
                    writeln!(out, "kirana-style relations: {};{}", relations.read.join(","), relations.left.join(","));
            }
            if grouped_from.is_some() {
                let _ = writeln!(out, "{}", counts(&diagnostics));
            }
            let warnings = diagnostics.iter().filter(|diagnostic| diagnostic.severity == Severity::Warning).count();
            match max_warnings {
                Some(max) if grouped_from.is_none() && warnings > max => {
                    if format == Format::Human {
                        let _ = writeln!(out, "{warnings} warning(s), more than --max-warnings {max}");
                    }
                    1
                }
                _ => exit_code(&diagnostics),
            }
        }
        Command::Analyze { mut paths, json, html } => {
            if let Some(code) = missing_path(out, "analyze", &paths) {
                return code;
            }
            if paths.is_empty() {
                paths.push(project.root().to_path_buf());
            }
            let (diagnostics, _) = project.compile_paths(&paths);
            let analysis = project.analyze(&diagnostics);
            if json {
                let _ = writeln!(out, "{}", serde_json::to_string_pretty(&analysis).expect("serializable"));
            } else if let Some(target) = html {
                // The report is titled by the project's directory.
                let root = config["root"].as_str().unwrap_or_default();
                let name = root.rsplit(['/', '\\']).find(|part| !part.is_empty()).unwrap_or("Project");
                if let Err(error) = fs::write(&target, analyze::html(&analysis, name)) {
                    let _ = writeln!(out, "cannot write {}: {error}", target.display());
                    return 1;
                }
                let _ = writeln!(out, "wrote {}", target.display());
            } else {
                let _ = write!(out, "{}", analyze::human(&analysis));
            }
            exit_code(&diagnostics)
        }
        Command::Export { paths, out: target, definitions, .. } => {
            if let Some(code) = missing_path(out, "export", &paths) {
                return code;
            }
            let (description, diagnostics) = project.export(&paths, definitions);
            let text = format!("{}\n", serde_json::to_string_pretty(&description).expect("serializable"));
            match target {
                Some(file) => {
                    if let Err(error) = fs::write(&file, text) {
                        let _ = writeln!(out, "cannot write {}: {error}", file.display());
                        return 1;
                    }
                    let _ = writeln!(out, "wrote {}", file.display());
                }
                None => {
                    let _ = write!(out, "{text}");
                }
            }
            exit_code(&diagnostics)
        }
        Command::Report { mut paths } => {
            if paths.is_empty() {
                paths.push(project.root().to_path_buf());
            }
            let (diagnostics, sources) = project.compile_paths(&paths);
            let analysis = project.analyze(&diagnostics);
            let report = report::report(&diagnostics, &sources, &project.work(), &analysis);
            let _ = writeln!(out, "{}", serde_json::to_string_pretty(&report).expect("serializable"));
            0
        }
        Command::Trace { queries, format, .. } => {
            if queries.len() % 2 != 0 {
                let _ = writeln!(out, "expected <file>:<line> <property> pairs, got {} arguments", queries.len());
                return 2;
            }
            let mut parsed = Vec::new();
            for pair in queries.chunks(2) {
                let location = &pair[0];
                let Some((file, line)) =
                    location.rsplit_once(':').and_then(|(file, line)| Some((file, line.parse::<usize>().ok()?)))
                else {
                    let _ = writeln!(out, "expected <file>:<line>, got {location:?}");
                    return 2;
                };
                parsed.push(kirana_project::TraceQuery { file: file.to_owned(), line, property: pair[1].clone() });
            }
            let answers = project.trace_all(&parsed);
            if let Some(error) = answers.iter().find_map(|answer| answer.error.as_ref()) {
                let _ = writeln!(out, "{error}");
                return 2;
            }
            if format == TraceFormat::Json {
                let _ = writeln!(out, "{}", serde_json::to_string_pretty(&answers).expect("serializable"));
                return 0;
            }
            let mut code = 0;
            for answer in &answers {
                let location = format!("{}:{}", answer.file, answer.line);
                if answer.entries.is_empty() {
                    let _ = writeln!(out, "no {} declarations at {location}", answer.property);
                    code = 1;
                    continue;
                }
                let _ = writeln!(out, "{} at {location}", answer.property);
                for (index, line) in answer.entries.iter().enumerate() {
                    let mark = if index == 0 { "✓" } else { " " };
                    let _ = writeln!(
                        out,
                        "  {mark} {:<24} {:<32} {:<18} {}",
                        line.value,
                        line.context(),
                        line.layer,
                        line.reason
                    );
                }
            }
            code
        }
        Command::Migrate { from: From::Stylex { paths, write, report } } => {
            migrate_files(out, &project, &paths, &[], write, report.as_deref(), |file, source| {
                let environment = kirana_migrate::environment::ProjectEnvironment { project: &project, file };
                kirana_migrate::migrate(file, source, &environment)
            })
        }
        Command::Migrate { from: From::CssModules { paths, write, report } } => {
            // First the modules, so each script knows the classes of those it imports.
            let mut files = Vec::new();
            for path in &paths {
                kirana_project::collect_sources(path, &mut files, &["css"]);
            }
            let mut modules = kirana_migrate::css_modules::Modules::new();
            let mut converted = BTreeMap::new();
            for file in files.into_iter().filter(|file| kirana_migrate::css_modules::is_module(file)) {
                let source = fs::read_to_string(&file).unwrap_or_default();
                let typescript = file.ancestors().any(|directory| directory.join("tsconfig.json").is_file());
                let environment = kirana_migrate::environment::ProjectEnvironment { project: &project, file: &file };
                let (migration, module) =
                    kirana_migrate::css_modules::convert(&file, &source, typescript, &environment);
                modules.insert(file.clone(), module);
                converted.insert(file, migration);
            }
            migrate_files(out, &project, &paths, &["css"], write, report.as_deref(), |file, source| {
                match converted.get(file) {
                    Some(migration) => migration.clone(),
                    None if file.extension().is_some_and(|extension| extension == "css") => {
                        kirana_migrate::Migration { source: source.to_owned(), notes: Vec::new(), rename: None }
                    }
                    None => {
                        let environment = kirana_migrate::environment::ProjectEnvironment { project: &project, file };
                        kirana_migrate::css_modules::migrate(file, source, &modules, &environment)
                    }
                }
            })
        }
        Command::Migrate { from: From::StyledComponents { paths, write, report } } => {
            migrate_files(out, &project, &paths, &[], write, report.as_deref(), |file, source| {
                let environment = kirana_migrate::environment::ProjectEnvironment { project: &project, file };
                kirana_migrate::styled::migrate(file, source, &environment)
            })
        }
        Command::Migrate { from: From::Tailwind { paths, write, report } } => {
            let Some(grammar) = project.config().utilities.clone() else {
                let _ = writeln!(out, "kirana-style migrate tailwind {}", kirana_migrate::tailwind::NO_GRAMMAR);
                return 2;
            };
            let (custom_variants, custom_utilities) = custom_declarations(&paths);
            let empty = kirana_migrate::tailwind::ProjectMap::default();
            let mut options = kirana_migrate::tailwind::Options {
                grammar: &grammar,
                custom_variants: &custom_variants,
                custom_utilities: &custom_utilities,
                project: &empty,
            };
            // First pass: which file anchors each relation, and which read it elsewhere.
            let mut relations = kirana_migrate::tailwind::ProjectMap::default();
            let mut files = Vec::new();
            for path in &paths {
                kirana_project::collect_sources(path, &mut files, kirana_project::SCRIPT_EXTENSIONS);
            }
            for file in &files {
                let source = fs::read_to_string(file).unwrap_or_default();
                let environment = kirana_migrate::environment::ProjectEnvironment { project: &project, file };
                relations.add(file, &kirana_migrate::tailwind::survey(file, &source, &options, &environment));
            }
            options.project = &relations;
            // The CSS is read too: what in it has no Kirana counterpart is reported.
            migrate_files(out, &project, &paths, &["css"], write, report.as_deref(), |file, source| {
                if file.extension().is_some_and(|extension| extension == "css") {
                    let notes = kirana_migrate::tailwind::stylesheet_notes(source);
                    return kirana_migrate::Migration { source: source.to_owned(), notes, rename: None };
                }
                let environment = kirana_migrate::environment::ProjectEnvironment { project: &project, file };
                kirana_migrate::tailwind::migrate(file, source, &options, &environment)
            })
        }
    }
}

/// A path that does not exist is a malformed argument, exit 2: a misspelt `src` would otherwise
/// compile nothing and pass. A path that exists and holds no source is not one.
fn missing_path(out: &mut dyn Write, command: &str, paths: &[PathBuf]) -> Option<i32> {
    let path = paths.iter().find(|path| !path.exists())?;
    let _ = writeln!(out, "kirana-style {command}: {} does not exist", path.display());
    Some(2)
}

/// The source map of `css`, the stylesheet written to `target` (KRN-OUT-012): its file, `<target>.map`
/// beside it, and its text, naming the sources from that folder so a browser finds them.
fn stylesheet_map(project: &Project, target: &Path, css: &str) -> (PathBuf, String) {
    let absolute = std::path::absolute(target).unwrap_or_default();
    let folder = absolute.with_file_name("");
    // The folder first, so the sources are named from where the map will be.
    let _ = fs::create_dir_all(&folder);
    let name = plain_name(target);
    let options = kirana_project::MapOptions { file: Some(name.clone()), sources_from: folder };
    (target.with_file_name(format!("{name}.map")), project.source_map(css, &options))
}

/// A file's name as text.
fn plain_name(path: &Path) -> String {
    path.file_name().map(|name| name.to_string_lossy().into_owned()).unwrap_or_default()
}

/// A command the `kirana-style` package runs in Node.js ([`NODE_COMMANDS`]), reached through the
/// engine alone: exit 2, with where it runs.
fn node_only(out: &mut dyn Write, name: &str) -> i32 {
    let _ = writeln!(out, "kirana-style {name} runs in Node.js: run it through the kirana-style package");
    2
}

/// One class string lowered as `migrate tailwind` lowers a `className` in `file`, with no
/// custom variants or utilities declared; an error without a utility grammar.
pub fn lower_tailwind(
    project: &Project,
    file: &Path,
    classes: &str,
) -> Result<kirana_migrate::tailwind::Lowering, String> {
    let grammar = project
        .config()
        .utilities
        .clone()
        .ok_or_else(|| format!("the Tailwind lowering {}", kirana_migrate::tailwind::NO_GRAMMAR))?;
    let none = BTreeSet::new();
    let map = kirana_migrate::tailwind::ProjectMap::default();
    let options = kirana_migrate::tailwind::Options {
        grammar: &grammar,
        custom_variants: &none,
        custom_utilities: &none,
        project: &map,
    };
    let environment = kirana_migrate::environment::ProjectEnvironment { project, file };
    Ok(kirana_migrate::tailwind::lower(file, classes, &options, &environment))
}

/// The names of the `@custom-variant`s and `@utility`s declared in the CSS files under `paths`.
fn custom_declarations(paths: &[PathBuf]) -> (BTreeSet<String>, BTreeSet<String>) {
    let mut files = Vec::new();
    for path in paths {
        kirana_project::collect_sources(path, &mut files, &["css"]);
    }
    let (mut variants, mut utilities) = (BTreeSet::new(), BTreeSet::new());
    for file in files {
        let source = fs::read_to_string(&file).unwrap_or_default();
        for (at_rule, names) in [("@custom-variant ", &mut variants), ("@utility ", &mut utilities)] {
            for (index, _) in source.match_indices(at_rule) {
                let rest = &source[index + at_rule.len()..];
                let name: String = rest
                    .chars()
                    .take_while(|character| !character.is_whitespace() && !"({;".contains(*character))
                    .collect();
                if !name.is_empty() {
                    names.insert(name);
                }
            }
        }
    }
    (variants, utilities)
}

/// `kirana-style migrate stylex`, `styled-components`, `css-modules` and `tailwind`: rewrite, or show what
/// the rewrite would be. `also` names extensions read beside scripts (`css` for CSS modules).
///
/// Nothing is written without `--write`, so a codemod is read before it runs. The report is printed
/// either way: it is the part a person still has to do. Files are named from the project's root, as
/// diagnostics name them.
fn migrate_files(
    out: &mut dyn Write,
    project: &Project,
    paths: &[PathBuf],
    also: &[&str],
    write: bool,
    report: Option<&Path>,
    migrate: impl Fn(&Path, &str) -> kirana_migrate::Migration,
) -> i32 {
    let mut files = Vec::new();
    let extensions: Vec<&str> = kirana_project::SCRIPT_EXTENSIONS.iter().chain(also).copied().collect();
    for path in paths {
        kirana_project::collect_sources(path, &mut files, &extensions);
    }
    files.sort();
    let mut notes = Vec::new();
    let mut changed = 0usize;
    for file in &files {
        let Ok(source) = fs::read_to_string(file) else {
            let _ = writeln!(out, "cannot read {}", file.display());
            continue;
        };
        let migration = migrate(file, &source);
        let lines = LineIndex::new(&source);
        let name = project.display_name(file);
        for note in &migration.notes {
            let (line, column) = lines.line_column(&source, note.offset);
            notes.push(format!("{name}:{line}:{column}: {}", note.message));
        }
        if !migration.changed(&source) {
            continue;
        }
        changed += 1;
        let target = match &migration.rename {
            Some(name) => file.with_file_name(name),
            None => file.clone(),
        };
        if write {
            // The rename is part of applying the rewrite: written under the new name, removed
            // under the old one, and either failing is the same failure to report.
            let applied = fs::write(&target, &migration.source)
                .and_then(|()| if target == *file { Ok(()) } else { fs::remove_file(file) });
            if let Err(error) = applied {
                let _ = writeln!(out, "cannot write {}: {error}", target.display());
                return 1;
            }
        } else {
            // A renamed file's diff goes from its old name to its new one.
            let _ = write!(out, "{}", diff::unified(&name, &project.display_name(&target), &source, &migration.source));
        }
    }
    let _ = writeln!(
        out,
        "{} file(s), {changed} {}, {} report item(s)",
        files.len(),
        if write { "rewritten" } else { "to rewrite" },
        notes.len()
    );
    for note in &notes {
        let _ = writeln!(out, "  {note}");
    }
    if let Some(path) = report
        && let Err(error) = fs::write(path, notes.join("\n"))
    {
        let _ = writeln!(out, "cannot write {}: {error}", path.display());
        return 1;
    }
    0
}

/// Prints the diagnostics in `format`. The human output counts an info in one of the `installed` files
/// instead of printing it, a note to that file's author, who is not the reader; the summary counts it.
fn print_diagnostics(
    out: &mut dyn Write,
    diagnostics: &[Diagnostic],
    format: Format,
    sources: &[(String, String)],
    installed: &[String],
    colour: bool,
) {
    let texts: std::collections::HashMap<&str, &str> =
        sources.iter().map(|(name, text)| (name.as_str(), text.as_str())).collect();
    match format {
        Format::Json => {
            let _ = writeln!(out, "{}", render_json_located(diagnostics, &|file| texts.get(file).copied()));
            return;
        }
        Format::Github => {
            // Each file's lines are indexed once, for all of its diagnostics.
            let indexed: std::collections::HashMap<&str, (&str, LineIndex)> =
                texts.iter().map(|(name, text)| (*name, (*text, LineIndex::new(text)))).collect();
            for diagnostic in diagnostics {
                let source = indexed.get(diagnostic.file.as_str()).map(|(text, lines)| (*text, lines));
                let _ = writeln!(out, "{}", render_github(diagnostic, source));
            }
            return;
        }
        Format::Human => {}
    }
    let (noted, shown): (Vec<_>, Vec<_>) = diagnostics
        .iter()
        .cloned()
        .partition(|diagnostic| diagnostic.severity == Severity::Info && installed.contains(&diagnostic.file));
    for report in render_human(&shown, &|file| texts.get(file).copied(), colour) {
        let _ = write!(out, "{report}");
    }
    if !shown.is_empty() {
        let _ = writeln!(out);
    }
    if !noted.is_empty() {
        let _ = writeln!(out, "{} info(s) in installed components not shown; --all-infos shows them", noted.len());
    }
    let count = |severity: Severity| diagnostics.iter().filter(|diagnostic| diagnostic.severity == severity).count();
    let warnings = match count(Severity::Warning) {
        0 => String::new(),
        warnings => format!(", {warnings} warning(s)"),
    };
    let _ = writeln!(out, "{} diagnostic(s), {} error(s){warnings}", diagnostics.len(), count(Severity::Error));
}

/// `path` written from `base`, with `/` between its parts as every file name has: `../b/src/x.ts`.
fn named_from(path: &Path, base: &Path) -> String {
    let shared = path.components().zip(base.components()).take_while(|(a, b)| a == b).count();
    let up = base.components().skip(shared).map(|_| "..".to_owned());
    let down = path.components().skip(shared).map(|part| part.as_os_str().to_string_lossy().into_owned());
    up.chain(down).collect::<Vec<_>>().join("/")
}

/// The last line of a group of a workspace check ([`Command::Check`]'s `grouped_from`): its
/// diagnostics, errors and warnings, which the `kirana-style` package reads, totals and removes.
fn counts(diagnostics: &[Diagnostic]) -> String {
    let count = |severity: Severity| diagnostics.iter().filter(|diagnostic| diagnostic.severity == severity).count();
    format!("kirana-style counts: {} {} {}", diagnostics.len(), count(Severity::Error), count(Severity::Warning))
}

fn exit_code(diagnostics: &[Diagnostic]) -> i32 {
    i32::from(diagnostics.iter().any(|diagnostic| diagnostic.severity == Severity::Error))
}
