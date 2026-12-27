//! The session's paths: as the keys of its maps, hashed and compared byte by byte, and as reports name them.

use std::borrow::{Borrow, Cow};
use std::ffi::OsStr;
use std::hash::{Hash, Hasher};
use std::path::{Component, Path, PathBuf};

/// A module's or a directory's path as the session's maps key it. `Path` hashes and compares
/// component by component, a walk over every byte of a path with a check at each, and a transform
/// looks a path up in one map or another a hundred times and more; this hashes and compares the
/// bytes at once, ten times faster for a path of a hundred bytes. The session's paths are a host's
/// module ids and the resolver's answers, absolute and normalized, so the bytes are the path's
/// identity. On Windows every separator is made `/` first (`key`), since a host may spell a path
/// either way and `Path` holds the two spellings equal.
#[derive(Clone, Debug)]
pub(crate) struct ModulePath(PathBuf);

impl ModulePath {
    pub fn new(path: &Path) -> Self {
        Self(PathBuf::from(key(path).into_owned()))
    }

    pub fn as_path(&self) -> &Path {
        &self.0
    }
}

impl PartialEq for ModulePath {
    fn eq(&self, other: &Self) -> bool {
        self.0.as_os_str() == other.0.as_os_str()
    }
}

impl Eq for ModulePath {}

/// Ordered as `Path` orders, component by component, so what is written in path order keeps
/// `Path`'s order. (Two spellings `Path` holds equal compare equal here while being distinct keys; the
/// session's paths, normalized, have one spelling each.)
impl PartialOrd for ModulePath {
    fn partial_cmp(&self, other: &Self) -> Option<std::cmp::Ordering> {
        Some(self.cmp(other))
    }
}

impl Ord for ModulePath {
    fn cmp(&self, other: &Self) -> std::cmp::Ordering {
        self.0.cmp(&other.0)
    }
}

impl std::ops::Deref for ModulePath {
    type Target = Path;

    fn deref(&self) -> &Path {
        &self.0
    }
}

impl Hash for ModulePath {
    fn hash<H: Hasher>(&self, state: &mut H) {
        // The same hash as the `OsStr` a lookup borrows (`Borrow`).
        self.0.as_os_str().hash(state);
    }
}

impl Borrow<OsStr> for ModulePath {
    fn borrow(&self) -> &OsStr {
        self.0.as_os_str()
    }
}

/// `path` as the session's maps are looked up by: its own bytes, borrowed; on Windows with `/`
/// for every `\`, copied when it has one.
pub(crate) fn key(path: &Path) -> Cow<'_, OsStr> {
    #[cfg(windows)]
    if path.as_os_str().as_encoded_bytes().contains(&b'\\') {
        return Cow::Owned(std::ffi::OsString::from(path.to_string_lossy().replace('\\', "/")));
    }
    Cow::Borrowed(path.as_os_str())
}

/// `path` as a report names it, seen from the directory `root`: the rest of the path inside it
/// (`src/a.ts`), and outside it one `..` for each of `root`'s folders it is not in
/// (`../../packages/ui/a.ts`), so a log or a bug report never carries the folders above the project.
/// `None` when no relative path reaches it: `path` is relative itself, or the two start apart, as on
/// two Windows drives.
pub(crate) fn relative(root: &Path, path: &Path) -> Option<PathBuf> {
    let (mut from, mut to) = (root.components(), path.components());
    if !path.is_absolute() || from.next() != to.next() {
        return None;
    }
    // Room for a folder up beside the path: grown one component at a time, the text is moved for each.
    let mut out = PathBuf::with_capacity(path.as_os_str().len() + 16);
    loop {
        let rest = to.clone();
        let folder = from.next();
        if folder.is_none() || folder != to.next() {
            folder.into_iter().chain(from).for_each(|_| out.push(Component::ParentDir));
            out.extend(rest);
            return Some(out);
        }
    }
}

/// `name`, a path [`relative`] gave or one it kept, joined to `root` with each `..` taking off the
/// folder before it: the path the session keys the file by, which `root/../x` is not.
pub(crate) fn joined(root: &Path, name: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for component in root.join(name).components() {
        match component {
            Component::ParentDir if out.file_name().is_some() => {
                out.pop();
            }
            component => out.push(component),
        }
    }
    out
}

/// Whether `name`, as [`relative`] gives it, is inside the root: neither climbing out of it nor kept
/// absolute.
pub(crate) fn inside(name: &str) -> bool {
    matches!(Path::new(name).components().next(), Some(Component::Normal(_)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_path_is_named_from_the_root_inside_it_and_outside() {
        let root = Path::new("/work/apps/docs");
        let name = |path: &str| relative(root, Path::new(path)).map(|path| path.to_string_lossy().replace('\\', "/"));
        assert_eq!(name("/work/apps/docs/src/a.ts").as_deref(), Some("src/a.ts"));
        assert_eq!(name("/work/apps/docs").as_deref(), Some(""));
        assert_eq!(name("/work/packages/ui/src/a.ts").as_deref(), Some("../../packages/ui/src/a.ts"));
        assert_eq!(name("/elsewhere/a.ts").as_deref(), Some("../../../elsewhere/a.ts"));
        // A relative path has no place to be named from.
        assert_eq!(name("src/a.ts"), None);
        for path in ["/work/apps/docs/src/a.ts", "/work/packages/ui/src/a.ts", "/elsewhere/a.ts"] {
            let shown = relative(root, Path::new(path)).unwrap();
            assert_eq!(joined(root, &shown), Path::new(path));
        }
        assert!(inside("src/a.ts"));
        assert!(!inside("../../packages/ui/src/a.ts"));
        assert!(!inside("/elsewhere/a.ts"));
    }

    /// No relative path joins two drives: such a path keeps its absolute form.
    #[cfg(windows)]
    #[test]
    fn a_path_on_another_drive_has_no_relative_form() {
        let root = Path::new(r"C:\work\app");
        assert_eq!(relative(root, Path::new(r"C:\work\lib\a.ts")), Some(PathBuf::from(r"..\lib\a.ts")));
        assert_eq!(relative(root, Path::new(r"D:\lib\a.ts")), None);
        assert_eq!(joined(root, Path::new(r"D:\lib\a.ts")), PathBuf::from(r"D:\lib\a.ts"));
        assert!(!inside("D:/lib/a.ts"));
    }
}
