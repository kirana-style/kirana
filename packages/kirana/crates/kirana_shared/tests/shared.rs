use std::path::Path;

use kirana_shared::{
    Fs, MemoryFs, OsFs, base62, base62_bytes, base62_compact, did_you_mean, hash_parts, hash64, kebab_case, nearest,
    parse_base62, push_base62, push_base62_compact,
};

#[test]
fn hashing_is_stable_and_separated() {
    assert_eq!(hash64(b"kirana"), hash64(b"kirana"));
    assert_ne!(hash_parts(&["ab", "c"]), hash_parts(&["a", "bc"]));
    assert_eq!(hash_parts(&["a"]), hash64(b"a\0"));
    // Parts too long for the stack buffer hash the same bytes from the heap.
    let long = "x".repeat(300);
    assert_eq!(hash_parts(&[&long, "y"]), hash64(format!("{long}\0y\0").as_bytes()));
}

#[test]
fn base62_is_fixed_width_and_compact() {
    assert_eq!(base62(0, 3), "000");
    assert_eq!(base62(61, 2), "0Z");
    assert_eq!(base62(62, 2), "10");
    assert_eq!(base62(62 * 62 + 1, 2), "01");
    assert_eq!(base62_compact(0), "0");
    assert_eq!(base62_compact(61), "Z");
    assert_eq!(base62_compact(62), "10");
    // A `u64` has eleven base-62 digits; wider is padded with zeros.
    assert_eq!(base62_compact(u64::MAX), "lYGhA16ahyf");
    assert_eq!(base62(u64::MAX, 13), "00lYGhA16ahyf");
    for (value, width) in [(0, 3), (62 * 62 + 1, 2), (u64::MAX, 13)] {
        let text = base62(value, width);
        match width {
            2 => assert_eq!(base62_bytes::<2>(value), text.as_bytes()),
            3 => assert_eq!(base62_bytes::<3>(value), text.as_bytes()),
            _ => assert_eq!(base62_bytes::<13>(value), text.as_bytes()),
        }
    }
    let mut name = String::from("k");
    push_base62(&mut name, 62, 3);
    push_base62_compact(&mut name, 0);
    assert_eq!(name, "k0100");
}

#[test]
fn kebab_case_handles_vendor_prefixes() {
    assert_eq!(kebab_case("backgroundColor"), "background-color");
    assert_eq!(kebab_case("WebkitLineClamp"), "-webkit-line-clamp");
    assert_eq!(kebab_case("msFlex"), "-ms-flex");
    assert_eq!(kebab_case("msg"), "msg");
    assert_eq!(kebab_case("--my-var"), "--my-var");
    assert_eq!(kebab_case("color"), "color");
    // A capital at either end, and letters outside ASCII, which are copied whole.
    assert_eq!(kebab_case("colorX"), "color-x");
    assert_eq!(kebab_case("naïveGrößeÉ"), "naïve-größeÉ");
    assert_eq!(kebab_case("msÉ"), "-msÉ");
    assert_eq!(kebab_case(""), "");
}

#[test]
fn memory_and_os_file_systems_read_files() {
    let memory = MemoryFs::new();
    memory.write("/a.ts", "export {}");
    assert_eq!(memory.read_to_string(Path::new("/a.ts")).unwrap(), "export {}");
    assert!(memory.read_to_string(Path::new("/missing.ts")).is_err());

    let own = OsFs.read_to_string(Path::new(env!("CARGO_MANIFEST_DIR")).join("Cargo.toml").as_path());
    assert!(own.unwrap().contains("kirana_shared"));
}

#[test]
fn base62_reads_back_what_it_wrote() {
    for value in [0u64, 1, 61, 62, 3843, 3844, 1 << 40, u64::MAX] {
        assert_eq!(parse_base62(&base62_compact(value)), Some(value));
        assert_eq!(parse_base62(&base62(value, 13)), Some(value));
    }
    // Nothing, a character outside the alphabet, and a value a `u64` cannot hold.
    assert_eq!(parse_base62(""), None);
    assert_eq!(parse_base62("k5-0"), None);
    assert_eq!(parse_base62("ZZZZZZZZZZZZZZ"), None);
}

/// A misspelt name finds what was meant within one edit up to five characters and two from six, a
/// swap of neighbours is one edit, ties go to the first name alphabetically, and a short name or a
/// far one finds nothing.
#[test]
fn nearest_finds_the_name_meant() {
    let names = ["color", "colour-x", "display", "justify-content", "center", "flex", "gap", "top"];
    assert_eq!(nearest("colr", names), Some("color"));
    assert_eq!(nearest("flx", names), Some("flex"));
    assert_eq!(nearest("centre", names), Some("center"));
    assert_eq!(nearest("justify-contnet", names), Some("justify-content"));
    assert_eq!(nearest("dsplya", names), Some("display"));
    // Two edits are too many for a short name; a name of two characters suggests nothing.
    assert_eq!(nearest("flox", ["float-x", "flexes"]), None);
    assert_eq!(nearest("fx", names), None);
    assert_eq!(nearest("gpa", names), Some("gap"));
    assert_eq!(nearest("zzzzzzz", names), None);
    // A name is not its own suggestion; equally near ones go to the first alphabetically.
    assert_eq!(nearest("color", ["color"]), None);
    assert_eq!(nearest("tap", ["top", "gap"]), Some("gap"));
    assert_eq!(did_you_mean("justifyContent"), "did you mean `justifyContent`?");
}
