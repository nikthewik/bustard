//! Collects validation warnings and errors.

use serde::Serialize;

const MAX_KEPT: usize = 500;

#[derive(Serialize, Default)]
pub struct Report {
    pub errors: Vec<String>,
    pub warnings: Vec<String>,
    #[serde(skip)]
    pub max_error_ratio: f64,
    #[serde(skip)]
    dropped_warnings: usize,
}

impl Report {
    pub fn new(max_error_ratio: f64) -> Self {
        Self { max_error_ratio, ..Default::default() }
    }

    pub fn warn(&mut self, msg: impl Into<String>) {
        if self.warnings.len() < MAX_KEPT {
            self.warnings.push(msg.into());
        } else {
            self.dropped_warnings += 1;
        }
    }

    pub fn error(&mut self, msg: impl Into<String>) {
        self.errors.push(msg.into());
    }

    /// Records `count` bad items out of `total`. Bad items are always skipped;
    /// they only become an error when they exceed the allowed share.
    pub fn ratio(&mut self, what: &str, count: usize, total: usize) {
        if count == 0 {
            return;
        }
        let share = count as f64 / total.max(1) as f64;
        let msg = format!("{what}: {count} of {total} ({:.2}%)", share * 100.0);
        if share > self.max_error_ratio {
            self.error(format!("{msg}, above the allowed {:.2}%", self.max_error_ratio * 100.0));
        } else {
            self.warn(format!("{msg}, skipped"));
        }
    }

    pub fn print(&self) {
        for w in &self.warnings {
            eprintln!("warning: {w}");
        }
        if self.dropped_warnings > 0 {
            eprintln!("warning: ... and {} more warnings", self.dropped_warnings);
        }
        for e in &self.errors {
            eprintln!("error: {e}");
        }
    }
}
