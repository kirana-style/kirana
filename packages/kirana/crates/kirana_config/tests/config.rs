use kirana_config::*;
use kirana_diagnostics::{Code, Level};

fn messages(json: &str) -> Vec<String> {
    Config::from_json(json)
        .unwrap_err()
        .into_iter()
        .map(|diagnostic| {
            assert_eq!(diagnostic.code, Code::InvalidConfig);
            diagnostic.message
        })
        .collect()
}

#[test]
fn defaults() {
    let config = Config::from_json("{}").unwrap();
    assert_eq!(config.names.prefix, "k");
    assert_eq!(config.dynamic.branch_budget, 16);
    assert_eq!(config.jsx, Jsx::React);
    assert!(config.targets_at_floor());
    assert_eq!(config.level(Code::RelationUnused), None);
    assert_eq!(Config::default().dynamic, Dynamic::default());
    assert_eq!(Config::default().names, Names::default());
}

#[test]
fn full_configuration() {
    let config = Config::from_json(
        r#"{"root":"/app","targets":{"chrome":123,"safari":"17.5","firefox":"120"},
            "layers":{"before":["reset","base"],"after":["over-rides_2"],"tiers":true},
            "dynamic":{"branchBudget":8},"names":{"prefix":"ds"},"jsx":"react",
            "diagnostics":{"relation-unused":"off"}}"#,
    )
    .unwrap();
    assert_eq!(config.root, "/app");
    assert_eq!(config.layers.before, ["reset", "base"]);
    assert_eq!(config.layers.after, ["over-rides_2"]);
    assert!(config.layers.tiers);
    assert!(!Config::default().layers.tiers);
    assert!(config.targets_at_floor());
    assert_eq!(config.level(Code::RelationUnused), Some(Level::Off));
    let lower = Config::from_json(r#"{"targets":{"safari":"16.4"}}"#).unwrap();
    assert!(!lower.targets_at_floor());
    let chrome_only = Config::from_json(r#"{"targets":{"chrome":100}}"#).unwrap();
    assert!(!chrome_only.targets_at_floor());
    let firefox_only = Config::from_json(r#"{"targets":{"firefox":100}}"#).unwrap();
    assert!(!firefox_only.targets_at_floor());
}

#[test]
fn versions() {
    assert_eq!(encode_version(&Version::Major(123)), Some(123 << 16));
    assert_eq!(encode_version(&Version::Text("17.5".into())), Some((17 << 16) | (5 << 8)));
    assert_eq!(encode_version(&Version::Text("17".into())), Some(17 << 16));
    assert_eq!(encode_version(&Version::Text("x".into())), None);
    assert_eq!(encode_version(&Version::Text("17.x".into())), None);
    assert_eq!(encode_version(&Version::Text("17.5.1".into())), None);
    assert_eq!(encode_version(&Version::Text("17.300".into())), None);
}

#[test]
fn invalid_configuration() {
    assert_eq!(messages(r#"{"bogus":1}"#), ["bogus is not a configuration key"]);
    let problems = messages(
        r#"{"names":{"prefix":"K1"},"dynamic":{"branchBudget":0},"targets":{"chrome":"new"},
            "layers":{"before":["kirana","9x"]},
            "diagnostics":{"nope":"off","parse-error":"warning"}}"#,
    );
    assert_eq!(problems.len(), 7, "{problems:#?}");
    // A misspelt diagnostic name gets the nearest one in its help.
    let misspelt = Config::from_json(r#"{"diagnostics":{"relation-unsed":"off","nope":"off"}}"#).unwrap_err();
    let helps: Vec<&[String]> = misspelt.iter().map(|problem| problem.help.as_slice()).collect();
    assert_eq!(helps, [&[][..], &["did you mean `relation-unused`?".to_owned()][..]]);
    assert!(messages(r#"{"names":{"prefix":""}}"#)[0].contains("names.prefix"));
    assert!(messages(r#"{"names":{"prefix":"abcde"}}"#)[0].contains("names.prefix"));
}

#[test]
fn exclusive_conditions() {
    let config =
        Config::from_json(r#"{"conditions":{"exclusive":[["[data-open]", "[ data-closed ]", ":hover"]]}}"#).unwrap();
    assert_eq!(config.conditions.exclusive, [["[data-open]", "[data-closed]", ":hover"]]);
    assert_eq!(Config::default().conditions, Conditions::default());
    assert_eq!(
        messages(r#"{"conditions":{"exclusive":[["[data-open]"], ["[a]:hover", "@media (x)", "nope"]]}}"#),
        [
            "conditions.exclusive[0] needs at least two conditions",
            "conditions.exclusive[1]: \"[a]:hover\" is not one attribute or pseudo-class condition",
            "conditions.exclusive[1]: \"@media (x)\" is not one attribute or pseudo-class condition",
            "conditions.exclusive[1]: \"nope\" is not one attribute or pseudo-class condition",
        ]
    );
    // One vocabulary per library, normalized the same way.
    let config =
        Config::from_json(r#"{"conditions":{"exclusiveAcross":[["[ data-starting-style ]"], ["[data-entering]"]]}}"#)
            .unwrap();
    assert_eq!(config.conditions.exclusive_across, [["[data-starting-style]"], ["[data-entering]"]]);
    assert_eq!(
        messages(r#"{"conditions":{"exclusiveAcross":[["[data-open]", "a b"]]}}"#),
        [
            "conditions.exclusiveAcross needs at least two vocabularies",
            "conditions.exclusiveAcross[0]: \"a b\" is not one attribute or pseudo-class condition",
        ]
    );
    // Attributes a project's own components write, by name.
    let config = Config::from_json(r#"{"conditions":{"ownAttributes":["data-side","aria-x2"]}}"#).unwrap();
    assert_eq!(config.conditions.own_attributes, ["data-side", "aria-x2"]);
    assert_eq!(
        messages(r#"{"conditions":{"ownAttributes":["[data-side]","","Data-side","data_side"]}}"#),
        [
            "conditions.ownAttributes[0] must be an attribute name such as \"data-side\", got \"[data-side]\"",
            "conditions.ownAttributes[1] must be an attribute name such as \"data-side\", got \"\"",
            "conditions.ownAttributes[2] must be an attribute name such as \"data-side\", got \"Data-side\"",
            "conditions.ownAttributes[3] must be an attribute name such as \"data-side\", got \"data_side\"",
        ]
    );
}

#[test]
fn libraries() {
    let config = Config::from_json(r#"{"libraries":["acme-ui","@acme/design-system","a.b_c~d"]}"#).unwrap();
    assert_eq!(config.libraries, ["acme-ui", "@acme/design-system", "a.b_c~d"]);
    assert!(Config::default().libraries.is_empty());
    assert_eq!(
        messages(r#"{"libraries":["Acme","@acme","@acme/","@/x","","_x",".x","@acme/Ui"]}"#),
        [
            "libraries: \"Acme\" is not a package name",
            "libraries: \"@acme\" is not a package name",
            "libraries: \"@acme/\" is not a package name",
            "libraries: \"@/x\" is not a package name",
            "libraries: \"\" is not a package name",
            "libraries: \"_x\" is not a package name",
            "libraries: \".x\" is not a package name",
            "libraries: \"@acme/Ui\" is not a package name",
        ]
    );
}

#[test]
fn extra_properties() {
    let config = Config::from_json(r#"{"extraProperties":["box-shadow-offset","wrap-after","x2-y"]}"#).unwrap();
    assert_eq!(config.extra_properties, ["box-shadow-offset", "wrap-after", "x2-y"]);
    assert!(Config::default().extra_properties.is_empty());
    let rejected = Config::from_json(
        r#"{"extraProperties":["--gap","-webkit-box-orient","-moz-x","-ms-y","boxShadowOffset","white_space",
            "","2d","wrap--inside","wrap-","-o-thing","white-space","wrap-after","wrap-after"]}"#,
    )
    .unwrap_err();
    let problems: Vec<(&str, &[String])> =
        rejected.iter().map(|problem| (problem.message.as_str(), problem.help.as_slice())).collect();
    let kebab = |index: usize, name: &str| {
        format!(
            "extraProperties[{index}] must be a property name in kebab case, such as \"box-shadow-offset\", got {name:?}"
        )
    };
    let expected = [
        "extraProperties[0]: \"--gap\" is a custom property, which needs no listing".to_owned(),
        "extraProperties[1]: \"-webkit-box-orient\" is vendor-prefixed, which Kirana knows without a list".to_owned(),
        "extraProperties[2]: \"-moz-x\" is vendor-prefixed, which Kirana knows without a list".to_owned(),
        "extraProperties[3]: \"-ms-y\" is vendor-prefixed, which Kirana knows without a list".to_owned(),
        kebab(4, "boxShadowOffset"),
        kebab(5, "white_space"),
        kebab(6, ""),
        kebab(7, "2d"),
        kebab(8, "wrap--inside"),
        kebab(9, "wrap-"),
        kebab(10, "-o-thing"),
        // When the data catches up, the configuration says so and the list shrinks.
        "extraProperties[11]: Kirana already knows \"white-space\"; take it off the list".to_owned(),
        "extraProperties[13]: \"wrap-after\" is listed twice".to_owned(),
    ];
    assert_eq!(problems.iter().map(|(message, _)| message.to_owned()).collect::<Vec<_>>(), expected);
    // A camel-case name is given back in kebab case.
    assert_eq!(problems[4].1, ["write it \"box-shadow-offset\"".to_owned()]);
    assert!(problems.iter().enumerate().all(|(index, (_, help))| index == 4 || help.is_empty()));
    assert_eq!(messages(r#"{"extraProperties":"box-shadow-offset"}"#).len(), 1);
    // A property a browser has released is in the table before MDN names it (D-137), so it needs no
    // listing either.
    assert_eq!(
        messages(r#"{"extraProperties":["row-rule-color"]}"#),
        ["extraProperties[0]: Kirana already knows \"row-rule-color\"; take it off the list"]
    );
}

#[test]
fn utility_grammar() {
    let config = Config::from_json(
        r#"{"utilities":{
            "scales":{"space":[{"module":"@kirana-style/preset-scales","export":"space"}]},
            "utilities":{
                "flex":[{"static":{"display":"flex"}}],
                "p":[{"properties":["padding"],"scale":"space","negative":true,"alias":null}],
                "items":[{"properties":["alignItems"],"values":{"center":"center"}}]
            },
            "variants":{"hover":":hover"}
        }}"#
        .replace(r#","alias":null"#, "")
        .as_str(),
    )
    .unwrap();
    let grammar = config.utilities.unwrap();
    assert_eq!(grammar.variants["hover"], Variant::from(":hover"));
    assert!(matches!(&grammar.utilities["flex"][0], Rule::Static(rule) if rule.declarations["display"] == "flex"));
    assert!(
        matches!(&grammar.utilities["p"][0], Rule::Scale(rule) if rule.negative && rule.scale.as_deref() == Some("space"))
    );
    assert!(matches!(&grammar.utilities["items"][0], Rule::Keyword(rule) if rule.values["center"] == "center"));
    assert_eq!(Grammar::default().utilities.len(), 0);
    assert_eq!(
        messages(
            r#"{"utilities":{"scales":{},"utilities":{
                "a":[{"static":{}}],
                "b":[{"properties":[],"scale":"missing","pair":{"lineHeight":"gone"}}],
                "c":[{"properties":[],"values":{}}]
            }}}"#
        ),
        [
            "utilities.utilities.a: a static rule sets nothing",
            "utilities.utilities.b: no scale named \"missing\"",
            "utilities.utilities.b: no scale named \"gone\"",
            "utilities.utilities.b: a rule needs at least one property",
            "utilities.utilities.c: a rule needs at least one property",
        ]
    );
    assert_eq!(
        messages(
            r#"{"utilities":{"utilities":{
                "d":[{"properties":["a"]}],
                "e":[{"properties":["a"],"number":{"step":0}}]
            }}}"#
        ),
        [
            "utilities.utilities.d: a rule needs a scale or a number",
            "utilities.utilities.e: a number's step must be positive"
        ]
    );
    // A scale may name the function its bracketed values go through.
    let config = Config::from_json(
        r#"{"utilities":{"scales":{"a":[{"module":"@acme/tokens","export":"a","arbitrary":"aOf"}]}}}"#,
    )
    .unwrap();
    assert_eq!(config.utilities.unwrap().scales["a"][0].arbitrary.as_deref(), Some("aOf"));
    assert_eq!(
        messages(r#"{"utilities":{"scales":{"a":[{"module":"@acme/tokens","export":"a","arbitrary":""}]}}}"#),
        ["utilities.scales.a: `arbitrary` names no export"]
    );
    // A relative module is relative to the project root, wherever the importing file is.
    let config = Config::from_json(
        r#"{"root":"/app/web","utilities":{"scales":{
            "a":[{"module":"./src/./theme.ts","export":"a"}],
            "b":[{"module":"../ui/tokens.ts","export":"b"}],
            "c":[{"module":"@acme/tokens","export":"c"}]
        }}}"#,
    )
    .unwrap();
    let scales = config.utilities.unwrap().scales;
    let module = |name: &str| scales[name][0].module.replace('\\', "/");
    assert!(module("a").ends_with("/app/web/src/theme.ts"), "{}", module("a"));
    assert!(module("b").ends_with("/app/ui/tokens.ts"), "{}", module("b"));
    assert_eq!(module("c"), "@acme/tokens");
    // Without a root there is nothing to be relative to, and the module stays as written.
    let config = Config::from_json(r#"{"utilities":{"scales":{"a":[{"module":"./theme.ts","export":"a"}]}}}"#).unwrap();
    assert_eq!(config.utilities.unwrap().scales["a"][0].module, "./theme.ts");
}

/// A variant may name an exported condition, and a utility an exported handle (D-115).
#[test]
fn exported_variants_and_handles() {
    let config = Config::from_json(
        r#"{"root":"/app","utilities":{
            "variants":{
                "md":{"module":"@kirana-style/preset-scales","export":"breakpoint","path":["md"]},
                "dark":{"module":"./styles/mode.ts","export":"DARK"}
            },
            "handles":{"scroll-fade":{"module":"./styles/scroll-fade.styles.ts","export":"scrollFade"}}
        }}"#,
    )
    .unwrap();
    let grammar = config.utilities.unwrap();
    let Variant::Export(md) = &grammar.variants["md"] else { panic!("an export") };
    assert_eq!((md.module.as_str(), md.reference()), ("@kirana-style/preset-scales", "breakpoint.md".to_owned()));
    let Variant::Export(dark) = &grammar.variants["dark"] else { panic!("an export") };
    assert!(dark.module.replace('\\', "/").ends_with("/app/styles/mode.ts"), "{}", dark.module);
    assert!(dark.path.is_empty());
    let handle = &grammar.handles["scroll-fade"];
    assert!(handle.module.replace('\\', "/").ends_with("/app/styles/scroll-fade.styles.ts"), "{}", handle.module);
    assert_eq!(handle.reference(), "scrollFade");
    assert_eq!(
        messages(
            r#"{"utilities":{
                "variants":{"a":{"module":"","export":"x"},"b":{"module":"m","export":"x","path":[""]},"c":":c"},
                "handles":{"d":{"module":"m","export":""},"md:e":{"module":"m","export":"e"},
                           "-f":{"module":"m","export":"f"},"g h":{"module":"m","export":"g"},"":{"module":"m","export":"i"}}
            }}"#
        ),
        [
            "utilities.variants.a: a module, an export and non-empty path keys are needed",
            "utilities.variants.b: a module, an export and non-empty path keys are needed",
            "utilities.handles.d: a module, an export and non-empty path keys are needed",
            "utilities.handles: \"\" is not a utility name (no variant, `-`, `!` or space)",
            "utilities.handles: \"-f\" is not a utility name (no variant, `-`, `!` or space)",
            "utilities.handles: \"g h\" is not a utility name (no variant, `-`, `!` or space)",
            "utilities.handles: \"md:e\" is not a utility name (no variant, `-`, `!` or space)",
        ]
    );
    assert_eq!(
        messages(r#"{"utilities":{"variants":{"x":{"module":"m"}}}}"#),
        ["utilities.variants.x.export is required"]
    );
    assert_eq!(
        messages(r#"{"utilities":{"variants":{"x":5}}}"#),
        [
            "utilities.variants.x: invalid type: integer `5`, expected a condition key, or the { module, export, path } holding one"
        ]
    );
}

/// The full problem: its message and its help.
fn problem(json: &str) -> (String, Vec<String>) {
    let mut problems = Config::from_json(json).unwrap_err();
    assert_eq!(problems.len(), 1, "{problems:#?}");
    let problem = problems.remove(0);
    (problem.message, problem.help)
}

/// A problem names the key's path, never a line and column of the JSON the Driver wrote, and the key
/// or value meant when it is near one.
#[test]
fn problems_name_the_key_and_the_nearest_one() {
    let help = |text: &str| vec![text.to_owned()];
    // An unknown key, with the nearest key; `root` is the Driver's and never offered.
    assert_eq!(
        problem(r#"{"root":"/app","diagnositcs":{}}"#),
        ("diagnositcs is not a configuration key".to_owned(), help("did you mean `diagnostics`?"))
    );
    let (message, helps) = problem(r#"{"zzzzzzzz":1}"#);
    assert_eq!(message, "zzzzzzzz is not a configuration key");
    assert!(helps[0].starts_with("expected one of `targets`, `layers`, "), "{helps:?}");
    assert!(!helps[0].contains("`root`"), "{helps:?}");
    assert_eq!(
        problem(r#"{"classes":{"modules":[],"outt":"x"}}"#),
        ("classes.outt is not a configuration key".to_owned(), help("did you mean `out`?"))
    );
    // A missing key, by its path.
    assert_eq!(problem(r#"{"classes":{"modules":["src"]}}"#), ("classes.out is required".to_owned(), vec![]));
    // A value outside its set, with every value and the one it begins.
    assert_eq!(
        problem(r#"{"diagnostics":{"unknown-keyword":"warn"}}"#),
        (
            "diagnostics.unknown-keyword: `warn` is not one of `off`, `info`, `warning`, `error`".to_owned(),
            help("did you mean `warning`?")
        )
    );
    assert_eq!(
        problem(r#"{"jsx":"preac"}"#),
        ("jsx: `preac` is not one of `react`, `preact`, `solid`, `qwik`".to_owned(), help("did you mean `preact`?"))
    );
    // Two letters are too few to guess from, and a name nothing begins gets the list alone.
    assert_eq!(problem(r#"{"jsx":"so"}"#).1, Vec::<String>::new());
    assert_eq!(problem(r#"{"jsx":"vue"}"#).1, Vec::<String>::new());
    assert_eq!(problem(r#"{"jsx":5}"#).0, "jsx: expected one of `react`, `preact`, `solid`, `qwik`, got 5");
    // A value of the wrong type, by its path, in lists too.
    assert_eq!(
        problem(r#"{"dynamic":{"branchBudget":"x"}}"#).0,
        "dynamic.branchBudget: invalid type: string \"x\", expected u32"
    );
    assert_eq!(problem(r#"{"libraries":["a",1]}"#).0, "libraries[1]: invalid type: integer `1`, expected a string");
    assert_eq!(problem(r#"{"libraries":"acme"}"#).0, "libraries: invalid type: string \"acme\", expected a sequence");
    assert_eq!(problem(r#"{"libraries":{}}"#).0, "libraries: invalid type: map, expected a sequence");
    assert_eq!(problem(r#"{"layers":null}"#).0, "layers: invalid type: null, expected struct Layers");
    assert_eq!(problem(r#"{"layers":[]}"#).0, "layers: invalid type: sequence, expected struct Layers");
    // The whole configuration of the wrong shape has no path to name.
    assert_eq!(problem("[]").0, "invalid type: sequence, expected struct Config");
    assert_eq!(problem("{").0, "EOF while parsing an object at line 1 column 1");
    // A version, as written.
    assert_eq!(
        problem(r#"{"targets":{"safari":"17.5.1"}}"#),
        (
            "targets.safari is not a version: \"17.5.1\"".to_owned(),
            help("a version is a major number or \"major.minor\", such as \"17.5\"")
        )
    );
    assert_eq!(
        problem(r#"{"targets":{"safari":17.5}}"#).0,
        "targets.safari: invalid type: floating point `17.5`, expected a major version number or \"major.minor\""
    );
    assert_eq!(
        problem(r#"{"targets":{"chrome":5000000000}}"#).0,
        "targets.chrome: invalid value: integer `5000000000`, expected a major version number or \"major.minor\""
    );
    assert_eq!(
        Config::from_json(r#"{"targets":{"chrome":130}}"#).unwrap().targets.unwrap().chrome,
        Some(Version::Major(130))
    );
}

/// A utility rule's kind follows from its keys, and a key no kind takes is named against all of them.
#[test]
fn utility_rules_by_their_keys() {
    let rule = |text: &str| format!(r#"{{"utilities":{{"utilities":{{"p":[{text}]}}}}}}"#);
    assert_eq!(
        problem(&rule(r#"{"propertes":["padding"],"scale":"space"}"#)),
        (
            "utilities.utilities.p[0].propertes is not a configuration key".to_owned(),
            vec!["did you mean `properties`?".to_owned()]
        )
    );
    assert_eq!(
        problem(&rule(r#"{"static":{"display":"flex"},"properties":["x"],"alpha":true}"#)).0,
        "utilities.utilities.p[0]: a `static` rule takes no other key, and this one has `properties`, `alpha`"
    );
    assert_eq!(
        problem(&rule(r#"{"scale":"space"}"#)).0,
        "utilities.utilities.p[0]: a rule needs `properties`, or `static` for a utility with no value"
    );
    assert_eq!(
        problem(&rule(r#"{"properties":["x"],"values":{"a":"b"},"scale":"space","negative":true}"#)).0,
        "utilities.utilities.p[0]: a rule with `values` takes only `properties` and `also` beside them, and this one has `scale`, `negative`"
    );
    assert_eq!(
        problem(&rule(r#"{"properties":["x"],"number":{"stp":2}}"#)).0,
        "utilities.utilities.p[0].number.stp is not a configuration key"
    );
    // Every key of a scale rule is read.
    let config = Config::from_json(&rule(
        r#"{"properties":["inset"],"scale":"space","number":{"step":0.25,"unit":"rem"},"pair":{"a":"space"},"alpha":true,"negative":true,"fractions":true,"aliases":{"x":"y"},"also":{"b":"c"},"format":"f({value})"}"#,
    ).replace(r#""utilities":{"p""#, r#""scales":{"space":[]},"utilities":{"p""#))
    .unwrap();
    let Rule::Scale(scale) = &config.utilities.unwrap().utilities["p"][0] else { panic!("a scale rule") };
    assert!(scale.alpha && scale.negative && scale.fractions);
    assert_eq!(
        (scale.aliases["x"].as_str(), scale.also["b"].as_str(), scale.format.as_deref()),
        ("y", "c", Some("f({value})"))
    );
    // A number's step is one unless written; `null` is an option left out.
    let config = Config::from_json(
        &rule(r#"{"properties":["x"],"number":{"unit":"px"},"scale":null}"#).replace("}}}", "}},\"targets\":null}"),
    )
    .unwrap();
    assert_eq!(config.targets, None);
    let Rule::Scale(scale) = &config.utilities.unwrap().utilities["p"][0] else { panic!("a scale rule") };
    assert_eq!((scale.number.as_ref().unwrap().step, scale.scale.as_deref()), (1.0, None));
    assert_eq!([Jsx::React, Jsx::Solid].map(Jsx::class_attribute), ["className", "class"]);
    let config = Config::from_json(&rule(r#"{"properties":["x"],"values":{"a":"b"},"also":{"c":"d"}}"#)).unwrap();
    let Rule::Keyword(keyword) = &config.utilities.unwrap().utilities["p"][0] else { panic!("a keyword rule") };
    assert_eq!(keyword.also["c"], "d");
}
