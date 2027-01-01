use std::borrow::Cow;

use kirana_ir::{
    IMPORTANT, OpaqueKind, Place, STYLE_END_REASON, collapse_whitespace, condition_help, find_outside, holds_important,
    opaque, parse_condition_key, query_form, refusal, value_text, without_comments,
};

/// The opaque part at the start of `text`: its kind, its text and whether something closes it.
fn first(text: &str) -> (OpaqueKind, &str, bool) {
    let part = opaque(text, 0).unwrap();
    (part.kind, &text[..part.end], part.closed)
}

#[test]
fn an_opaque_part_ends_where_css_ends_it() {
    use OpaqueKind::{Comment, Escape, String};
    assert_eq!(first(r#""a \" b" c"#), (String, r#""a \" b""#, true));
    assert_eq!(first(r"'it\'s' c"), (String, r"'it\'s'", true));
    assert_eq!(first(r#""a\\" b""#), (String, r#""a\\""#, true));
    assert_eq!(first("'\"' b"), (String, "'\"'", true));
    assert_eq!(first("\"é\\é\" b"), (String, "\"é\\é\"", true));
    // A line break ends a string, unless a backslash carries the string over it.
    assert_eq!(first("\"a\nb\""), (String, "\"a", false));
    assert_eq!(first("\"a\\\nb\" c"), (String, "\"a\\\nb\"", true));
    assert_eq!(first("\"a\\\r\nb\" c"), (String, "\"a\\\r\nb\"", true));
    assert_eq!(first("\"a\\"), (String, "\"a\\", false));
    assert_eq!(first("/* don't */ a"), (Comment, "/* don't */", true));
    assert_eq!(first("/*/ a"), (Comment, "/*/ a", false));
    assert_eq!(first("\\\" a"), (Escape, "\\\"", true));
    assert_eq!(first("\\é a"), (Escape, "\\é", true));
    assert_eq!(first("\\"), (Escape, "\\", false));
    assert_eq!(opaque("/ 2", 0), None);

    let url = |text: &str| opaque(text, 3).map(|part| (part.kind, text[3..part.end].to_owned(), part.closed));
    assert_eq!(url("url(https://a.b/*/c.png) x"), Some((OpaqueKind::Url, "(https://a.b/*/c.png)".into(), true)));
    assert_eq!(url(r"url(a\)b) x"), Some((OpaqueKind::Url, r"(a\)b)".into(), true)));
    assert_eq!(url("url(a"), Some((OpaqueKind::Url, "(a".into(), false)));
    // CSS reads an address with a quote in it as no address at all.
    assert_eq!(url("url(it's) x"), Some((OpaqueKind::Url, "(it's)".into(), false)));
    assert_eq!(url("url(it's"), Some((OpaqueKind::Url, "(it's".into(), false)));
    // A quoted address is a string inside a function.
    assert_eq!(url("url('a')"), None);
}

#[test]
fn a_search_passes_what_css_does_not_read() {
    assert_eq!(find_outside(r#"":" '\':' \: /* : */ url(a:b) a:b"#, 0, b":"), Some(31));
    assert_eq!(find_outside("a:b", 2, b":"), None);
}

#[test]
fn whitespace_collapses_outside_quoted_text() {
    for (text, collapsed) in [
        ("  a \n b ", "a b"),
        ("a b", "a b"),
        ("a\u{a0}b\u{3000} c é", "a b c é"),
        ("\"a   b\"\n\t'c   d'", "\"a   b\" 'c   d'"),
        (r#""a \"   b"   c"#, r#""a \"   b" c"#),
        ("a  /* b   c */  d", "a /* b   c */ d"),
        (r".a\   .b", r".a\  .b"),
        (r" .a\   ", r".a\ "),
        ("url(\n  a.png\n)  b", "url( a.png ) b"),
    ] {
        assert_eq!(collapse_whitespace(text), collapsed, "{text}");
        assert_eq!(collapse_whitespace(collapsed), collapsed, "{text}");
    }
}

/// A value already in normal form is not copied: a project's tokens are, nearly all of them.
#[test]
fn a_value_in_normal_form_is_borrowed() {
    for text in ["", "red", "oklch(0.5 0.2 30 / 0.5)", "calc(1px * 2)", "hsl(1 2 3)", "curl(a)"] {
        assert!(matches!(value_text(text), Ok(Cow::Borrowed(same)) if same == text), "{text}");
    }
    for (text, normal) in [
        (" red", "red"),
        ("red ", "red"),
        ("a  b", "a b"),
        ("a\nb", "a b"),
        ("a/* b */c", "a c"),
        ("a\u{a0}b", "a b"),
        ("\"a  b\"  c", "\"a  b\" c"),
        ("url(a*/*b)", "url(a*/*b)"),
        ("a < b", "a < b"),
    ] {
        assert_eq!(value_text(text).unwrap(), normal, "{text}");
    }
    assert_eq!(value_text("\"a\nb\"").unwrap_err().reason, "unterminated string");
    assert_eq!(value_text("a</style").unwrap_err().reason, STYLE_END_REASON);
}

#[test]
fn a_comment_separates_as_a_space_does() {
    assert_eq!(without_comments("1px/**/2px /* don't */"), "1px 2px  ");
    assert_eq!(without_comments("\"/* a */\" url(a/*b*/c)"), "\"/* a */\" url(a/*b*/c)");
    assert_eq!(without_comments("a / b"), "a / b");
    assert_eq!(without_comments("é /* é */ é"), "é   é");
}

/// What ends a value is not what ends a rule's prelude: a block is a part of the first.
#[test]
fn what_ends_its_place_is_refused() {
    let reason = |text: &str, place: Place| refusal(text, place).map(|refusal| (refusal.reason, refusal.help));
    for (text, value, prelude) in [
        ("(a) [b] ({;!})", None, None),
        ("\";}\" \\; /* } */ url(;})", None, None),
        ("{ a: b; }", None, Some("a '{' outside brackets opens a block")),
        ("a;", Some("a value cannot contain ';'"), Some("a ';' outside brackets ends the rule")),
        ("a)", Some("unbalanced ')'"), Some("unbalanced ')'")),
        (")(", Some("unbalanced ')'"), Some("unbalanced ')'")),
        ("([)]", Some("unbalanced ')'"), Some("unbalanced ')'")),
        ("[a}", Some("unbalanced '}'"), Some("unbalanced '}'")),
        ("(a]", Some("unbalanced ']'"), Some("unbalanced ']'")),
        ("(a", Some("unclosed bracket"), Some("unclosed bracket")),
        ("[a", Some("unclosed bracket"), Some("unclosed bracket")),
    ] {
        assert_eq!(reason(text, Place::Value), value.map(|reason| (reason, None)), "{text}");
        assert_eq!(reason(text, Place::Prelude), prelude.map(|reason| (reason, None)), "{text}");
    }
}

#[test]
fn a_value_holds_important_only_in_brackets() {
    for value in ["a !important", "a!IMPORTANT", "(a) [b] {c} ! important"] {
        assert!(holds_important(value, false) && holds_important(value, true), "{value}");
        assert_eq!(value_text(value), Err(IMPORTANT), "{value}");
    }
    for value in ["{ a: b !important }", "([ !important ])"] {
        assert!(!holds_important(value, false) && holds_important(value, true), "{value}");
        assert_eq!(value_text(value).unwrap(), value, "{value}");
    }
    for value in ["\"!important\"", "a ! b", "a !", "\\!important", "url(!important)", "<!-- a"] {
        assert!(!holds_important(value, true), "{value}");
        assert_eq!(value_text(value).unwrap(), value, "{value}");
    }
}

/// A condition or a selector may not end the prelude it is written in, nor open its rule's block.
#[test]
fn a_condition_stays_in_its_prelude() {
    for key in [
        "@media (width > 1px) { b",
        "@media print; b",
        "@supports (display: grid",
        "@container style(--a: {)",
        "[title=a(b]",
        ":is(.a } b)",
        ":has([a)",
    ] {
        assert!(parse_condition_key(key).is_err(), "{key}");
        assert_eq!(condition_help(key), None, "{key}");
    }
    for key in ["@supports (--a: {b: c;})", "@container style(--a: [(1)])", ":is([a=\"}\"], [b])"] {
        assert!(parse_condition_key(key).is_ok(), "{key}");
    }
}

#[test]
fn text_left_open_is_refused() {
    let reason = |text: &str| refusal(text, Place::Value).map(|refusal| refusal.reason);
    assert_eq!(reason("\"a"), Some("unterminated string"));
    assert_eq!(reason("\"a\nb\""), Some("unterminated string"));
    assert_eq!(reason("a /* b"), Some("unterminated comment"));
    assert_eq!(reason("url(a"), Some("unterminated `url()`"));
    assert_eq!(reason("a\\"), Some("a backslash escapes nothing"));
    assert_eq!(reason("\"a </style"), Some("unterminated string"));
    assert_eq!(reason("</style>\""), Some(STYLE_END_REASON));
    for whole in ["a", "a/b", "\"a\\\"b\"", "url(a) 'b' /* c */ \\d", ""] {
        assert_eq!(reason(whole), None, "{whole}");
    }
}

/// A string in a condition is its own text: a selector that asks for three spaces matches nothing
/// written with one.
#[test]
fn a_condition_keeps_its_quoted_text() {
    for (key, canonical) in [
        ("[ title=\"a   b\" ]", "[title=\"a   b\"]"),
        (r#"[title="a\" b"]"#, r#"[title="a\" b"]"#),
        ("[title=']']", "[title=']']"),
        (r"[title=a\]b]", r"[title=a\]b]"),
        (":has( [title=\"a   )\"] )", ":has( [title=\"a   )\"] )"),
        ("@supports  (content:  \"a   b\")", "@supports (content: \"a   b\")"),
        ("@container style(--x:\"a )  b\")", "@container style(--x: \"a )  b\")"),
        ("@container card   style(--x: \"(min-width: 1px)\")", "@container card style(--x: \"(min-width: 1px)\")"),
        (":is(.a,\n  .b /* don't */)", ":is(.a, .b /* don't */)"),
    ] {
        let conditions = parse_condition_key(key).unwrap();
        assert_eq!(conditions.len(), 1, "{key}");
        assert_eq!(conditions[0].canonical(), canonical.replace("( [", "([").replace("] )", "])"), "{key}");
    }
    assert_eq!(query_form("(min-width:\n  40rem)\n  and (max-width:  60rem)"), "(width >= 40rem) and (width <= 60rem)");
}

#[test]
fn a_condition_with_text_left_open_names_its_fix() {
    for (key, reason, help) in [
        ("[title=\"a]", "unterminated string", "close it on its own line"),
        ("[title=\"a\nb\"]", "unterminated string", "a line break as `\\a `"),
        ("@media (width > 1px) /* x", "unterminated comment", "`*/`"),
    ] {
        assert_eq!(parse_condition_key(key).unwrap_err().reason, reason, "{key}");
        assert!(condition_help(key).unwrap().contains(help), "{key}");
    }
}
