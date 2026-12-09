//! The engine's commands as a binary of their own, for CI's determinism check and for development.
//! It reads no `kirana.config.*` (the `kirana-style` package loads it and passes `--config-json`),
//! so it is not published (KRN-INT-007).

use std::env;
use std::io::{self, IsTerminal};

fn main() {
    let args: Vec<String> = env::args().collect();
    let colour = kirana_diagnostics::colour(
        io::stdout().is_terminal(),
        env::var("FORCE_COLOR").ok().as_deref(),
        env::var("NO_COLOR").ok().as_deref(),
    );
    std::process::exit(kirana_cli::run_coloured(&args, &mut io::stdout(), colour));
}
