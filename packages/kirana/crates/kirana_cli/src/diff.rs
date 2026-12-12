//! The unified diff `kirana-style migrate` prints before `--write`, so a codemod's change is read
//! hunk by hunk: an import added on the first line leaves the rest of the file as context.

/// Unchanged lines shown on each side of a change, as `diff -u` shows them.
const CONTEXT: usize = 3;

/// A unified diff from `before` (the file `old`) to `after` (the file `new`): the shortest edit
/// between their lines, each run of changes with three lines of context, runs closer than that
/// sharing a hunk.
pub(crate) fn unified(old: &str, new: &str, before: &str, after: &str) -> String {
    let (before, after): (Vec<&str>, Vec<&str>) = (before.lines().collect(), after.lines().collect());
    let lines = edits(&before, &after);
    // Where each line stands in the old and the new file.
    let mut at = Vec::with_capacity(lines.len());
    let (mut old_line, mut new_line) = (0, 0);
    for (mark, _) in &lines {
        at.push((old_line, new_line));
        old_line += usize::from(*mark != '+');
        new_line += usize::from(*mark != '-');
    }
    let changed: Vec<usize> = (0..lines.len()).filter(|index| lines[*index].0 != ' ').collect();
    let mut out = format!("--- {old}\n+++ {new}\n");
    let mut next = 0;
    while next < changed.len() {
        let (first, mut last) = (changed[next], changed[next]);
        next += 1;
        while next < changed.len() && changed[next] - last <= 2 * CONTEXT + 1 {
            last = changed[next];
            next += 1;
        }
        let (start, end) = (first.saturating_sub(CONTEXT), (last + CONTEXT + 1).min(lines.len()));
        let hunk = &lines[start..end];
        let (old_length, new_length) = (
            hunk.iter().filter(|(mark, _)| *mark != '+').count(),
            hunk.iter().filter(|(mark, _)| *mark != '-').count(),
        );
        // An empty side is numbered by the line before it, as `diff -u` numbers it.
        let (old_start, new_start) = at[start];
        out.push_str(&format!(
            "@@ -{},{old_length} +{},{new_length} @@\n",
            old_start + usize::from(old_length > 0),
            new_start + usize::from(new_length > 0)
        ));
        for (mark, line) in hunk {
            out.push(*mark);
            out.push_str(line);
            out.push('\n');
        }
    }
    out
}

/// The lines of the shortest edit from `old` to `new`, each marked ` `, `-` or `+`: Myers' greedy
/// search, whose work and memory grow with the number of changed lines rather than with the file.
fn edits<'a>(old: &[&'a str], new: &[&'a str]) -> Vec<(char, &'a str)> {
    let (n, m) = (old.len() as isize, new.len() as isize);
    let offset = n + m + 1;
    let at = |k: isize| (k + offset) as usize;
    // `v[k]`: how far along `old` the furthest path on diagonal `k` reaches.
    let mut v = vec![0isize; at(offset) + 1];
    // `v` on diagonals -d..=d as each round `d` starts, to walk the path back.
    let mut rounds = Vec::new();
    'search: for d in 0..=n + m {
        rounds.push(v[at(-d)..=at(d)].to_vec());
        for k in (-d..=d).step_by(2) {
            let mut x =
                if k == -d || (k != d && v[at(k - 1)] < v[at(k + 1)]) { v[at(k + 1)] } else { v[at(k - 1)] + 1 };
            let mut y = x - k;
            while x < n && y < m && old[x as usize] == new[y as usize] {
                (x, y) = (x + 1, y + 1);
            }
            v[at(k)] = x;
            if x >= n && y >= m {
                break 'search;
            }
        }
    }
    // Back from the end: each round added one line, after a run of equal ones.
    let mut out = Vec::new();
    let (mut x, mut y) = (n, m);
    for (d, round) in rounds.iter().enumerate().skip(1).rev() {
        let d = d as isize;
        let reach = |k: isize| round[(k + d) as usize];
        let k = x - y;
        let previous = if k == -d || (k != d && reach(k - 1) < reach(k + 1)) { k + 1 } else { k - 1 };
        let (from_x, from_y) = (reach(previous), reach(previous) - previous);
        while x > from_x && y > from_y {
            (x, y) = (x - 1, y - 1);
            out.push((' ', old[x as usize]));
        }
        if x == from_x {
            y -= 1;
            out.push(('+', new[y as usize]));
        } else {
            x -= 1;
            out.push(('-', old[x as usize]));
        }
    }
    // What is left is the run of equal lines the file starts with.
    while x > 0 {
        x -= 1;
        out.push((' ', old[x as usize]));
    }
    out.reverse();
    out
}

#[cfg(test)]
mod tests {
    use super::unified;

    #[test]
    fn hunks_with_three_lines_of_context() {
        let before = "a\nb\nc\nd\ne\nf\ng\nh\ni\nj\nk\nl\nm\nn\no\np\n";
        // An import added at the top, a line changed seven lines below it (a hunk of its own), and
        // two changes six lines apart (one hunk, their context meeting).
        let after = "import\na\nb\nc\nd\ne\nf\ng\nH\ni\nj\nk\nl\nm\nn\nO\np\n";
        assert_eq!(
            unified("x.ts", "x.ts", before, after),
            "--- x.ts\n+++ x.ts\n@@ -1,3 +1,4 @@\n+import\n a\n b\n c\n\
             @@ -5,12 +6,12 @@\n e\n f\n g\n-h\n+H\n i\n j\n k\n l\n m\n n\n-o\n+O\n p\n"
        );
    }

    #[test]
    fn empty_sides_and_whole_files() {
        // A side with no line is numbered by the line before it.
        assert_eq!(unified("a", "b", "", "x\ny\n"), "--- a\n+++ b\n@@ -0,0 +1,2 @@\n+x\n+y\n");
        assert_eq!(unified("a", "a", "x\n", ""), "--- a\n+++ a\n@@ -1,1 +0,0 @@\n-x\n");
        // Every line replaced, and nothing changed but the end of the file.
        assert_eq!(unified("a", "a", "x\ny", "p\nq"), "--- a\n+++ a\n@@ -1,2 +1,2 @@\n-x\n-y\n+p\n+q\n");
        assert_eq!(unified("a", "a", "x", "x\n"), "--- a\n+++ a\n");
    }

    #[test]
    fn the_shortest_edit() {
        // Lines moved past each other: two deletions and two insertions, not the whole file.
        let diff = unified("a", "a", "a\nb\nc\na\nb\nb\na\n", "c\nb\na\nb\na\nc\n");
        let changes = diff.lines().skip(3).filter(|line| !line.starts_with(' ')).count();
        assert_eq!(changes, 5, "{diff}");
    }
}
