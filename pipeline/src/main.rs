//! bustard-gtfs: downloads the Cotral GTFS feed, validates it and writes compact
//! static JSON files for the Bustard PWA.

mod date;
mod export;
mod gtfs;
mod motorway;
mod report;
mod validate;

use std::path::PathBuf;
use std::process::ExitCode;
use std::time::Duration;

use anyhow::{bail, Context, Result};
use clap::Parser;
use sha2::{Digest, Sha256};

/// Official Cotral feed, as listed in the Transitland atlas (plain HTTP only:
/// the HTTPS endpoint on port 4443 serves a certificate for another host).
const OFFICIAL_URL: &str = "http://travel.mob.cotralspa.it:7777/GTFS/GTFS_COTRAL.zip";

const MAX_DOWNLOAD: u64 = 512 * 1024 * 1024;

#[derive(Parser)]
#[command(version, about)]
struct Cli {
    /// Feed URL to download. Repeat to add fallbacks, tried in order.
    #[arg(long = "url", default_values_t = [OFFICIAL_URL.to_string()])]
    urls: Vec<String>,

    /// Use a local GTFS zip instead of downloading.
    #[arg(long, conflicts_with = "urls")]
    input: Option<PathBuf>,

    /// Output directory. It is replaced on every run.
    #[arg(long, default_value = "dist")]
    out: PathBuf,

    /// Also save the downloaded zip here.
    #[arg(long)]
    save_zip: Option<PathBuf>,

    /// Share of bad rows per check that is tolerated before the run fails.
    #[arg(long, default_value_t = 0.01)]
    max_error_ratio: f64,

    #[arg(long, default_value_t = 1)]
    min_stops: usize,
    #[arg(long, default_value_t = 1)]
    min_routes: usize,
    #[arg(long, default_value_t = 1)]
    min_trips: usize,

    /// Publish even if every service date is in the past.
    #[arg(long)]
    allow_expired: bool,

    /// Date to validate against, as YYYYMMDD (defaults to today in UTC).
    #[arg(long)]
    today: Option<u32>,

    /// Skip shape (route geometry) files.
    #[arg(long)]
    no_shapes: bool,

    /// Download timeout in seconds.
    #[arg(long, default_value_t = 300)]
    timeout: u64,
}

fn download(urls: &[String], timeout: u64) -> Result<(String, Vec<u8>)> {
    let agent = ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(timeout)))
        .user_agent(concat!("bustard-gtfs/", env!("CARGO_PKG_VERSION")))
        .build()
        .new_agent();
    let mut failures = Vec::new();
    for url in urls {
        for attempt in 1..=3 {
            eprintln!("downloading {url} (attempt {attempt})");
            let result = agent
                .get(url)
                .call()
                .and_then(|mut r| r.body_mut().with_config().limit(MAX_DOWNLOAD).read_to_vec());
            match result {
                Ok(bytes) if bytes.starts_with(b"PK") => return Ok((url.clone(), bytes)),
                Ok(bytes) => {
                    failures.push(format!("{url}: response is not a zip file ({} bytes)", bytes.len()));
                    break;
                }
                Err(e) => {
                    failures.push(format!("{url}: {e}"));
                    std::thread::sleep(Duration::from_secs(5 * attempt));
                }
            }
        }
    }
    bail!("could not download the feed:\n  {}", failures.join("\n  "))
}

fn run(cli: Cli) -> Result<bool> {
    let (url, bytes) = match &cli.input {
        Some(p) => (
            format!("file:{}", p.display()),
            std::fs::read(p).with_context(|| format!("cannot read {}", p.display()))?,
        ),
        None => download(&cli.urls, cli.timeout)?,
    };
    let sha256 = export::hex(&Sha256::digest(&bytes));
    eprintln!("feed: {} bytes, sha256 {sha256}", bytes.len());
    if let Some(p) = &cli.save_zip {
        std::fs::write(p, &bytes).with_context(|| format!("cannot write {}", p.display()))?;
    }

    let mut report = report::Report::new(cli.max_error_ratio);
    let mut feed = gtfs::load(&bytes, &mut report)?;
    eprintln!(
        "parsed: {} stops, {} routes, {} trips",
        feed.stops.len(),
        feed.routes.len(),
        feed.trips.len()
    );
    let limits = validate::Limits {
        min_stops: cli.min_stops,
        min_routes: cli.min_routes,
        min_trips: cli.min_trips,
        today: cli.today.unwrap_or_else(date::today),
        allow_expired: cli.allow_expired,
    };
    let coverage = validate::validate(&mut feed, &limits, &mut report);
    report.print();
    if !report.errors.is_empty() {
        eprintln!("validation failed with {} errors; nothing was written", report.errors.len());
        return Ok(false);
    }

    export::prepare_out_dir(&cli.out)?;
    let source = export::Source { url, sha256, bytes: bytes.len() };
    let meta = export::write(&feed, &coverage, &source, &export::Options { shapes: !cli.no_shapes }, &cli.out)?;
    std::fs::write(cli.out.join("report.json"), serde_json::to_vec_pretty(&report)?)?;
    println!("{}", serde_json::to_string_pretty(&meta)?);
    Ok(true)
}

fn main() -> ExitCode {
    match run(Cli::parse()) {
        Ok(true) => ExitCode::SUCCESS,
        Ok(false) => ExitCode::from(2),
        Err(e) => {
            eprintln!("error: {e:#}");
            ExitCode::FAILURE
        }
    }
}
