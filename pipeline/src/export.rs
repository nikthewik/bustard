//! Writes the cleaned feed as compact JSON files for the PWA.
//! The format is documented in pipeline/README.md.

use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

use anyhow::{bail, Context, Result};
use flate2::{write::GzEncoder, Compression};
use serde::Serialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

use crate::gtfs::Feed;
use crate::motorway::Motorways;
use crate::validate::Coverage;

pub const SCHEMA_VERSION: u32 = 1;
/// Trips without ids, with running times stored once per profile.
pub const COMPACT_SCHEMA_VERSION: u32 = 2;

/// All the timetable data in one gzip file, so the app needs one download instead of thousands.
const BUNDLE_FILE: &str = "bundle.ndjson.gz";
/// Part of `data_version`: change it when the bundle layout changes, so that the new
/// layout is published even if the timetables are the same.
const BUNDLE_FORMAT: &str = "bundle-1";

pub struct Source {
    pub url: String,
    pub sha256: String,
    pub bytes: usize,
}

pub struct Options {
    pub shapes: bool,
    pub compact: bool,
}

/// A table stored as a list of field names plus rows of values, which is
/// much smaller than an array of objects that repeats every key.
#[derive(Serialize)]
struct Columns<R: Serialize> {
    fields: &'static [&'static str],
    rows: Vec<R>,
}

struct Writer {
    root: PathBuf,
    files: BTreeMap<String, Vec<u8>>,
}

impl Writer {
    fn put<T: Serialize>(&mut self, rel: impl Into<String>, value: &T) -> Result<()> {
        let rel = rel.into();
        let bytes = serde_json::to_vec(value)?;
        self.files.insert(rel, bytes);
        Ok(())
    }

    /// Hash of every data file (not meta.json or the bundle, which repeats them) and of the
    /// bundle format; changes only when one of these changes.
    fn data_version(&self) -> String {
        let mut h = Sha256::new();
        h.update(BUNDLE_FORMAT.as_bytes());
        for (name, bytes) in &self.files {
            h.update(name.as_bytes());
            h.update([0]);
            h.update(bytes);
        }
        hex(&h.finalize())[..16].to_owned()
    }

    /// Gzipped NDJSON. The first line has the version and the common tables, then there is
    /// one line for each file in routes/, so the app can read it without parsing it all at once.
    fn bundle(&self, data_version: &str) -> Result<Vec<u8>> {
        let mut gz = GzEncoder::new(Vec::new(), Compression::best());
        write!(gz, "{{\"data_version\":{}", serde_json::to_string(data_version)?)?;
        for table in ["stops", "routes", "services", "stop_routes"] {
            write!(gz, ",\"{table}\":")?;
            gz.write_all(&self.files[&format!("{table}.json")])?;
        }
        gz.write_all(b"}\n")?;
        for (_, bytes) in self.files.iter().filter(|(name, _)| name.starts_with("routes/")) {
            gz.write_all(bytes)?;
            gz.write_all(b"\n")?;
        }
        Ok(gz.finish()?)
    }

    fn flush(&self) -> Result<u64> {
        let mut total = 0;
        for (rel, bytes) in &self.files {
            let path = self.root.join(rel);
            if let Some(dir) = path.parent() {
                fs::create_dir_all(dir)?;
            }
            fs::write(&path, bytes).with_context(|| format!("cannot write {}", path.display()))?;
            total += bytes.len() as u64;
        }
        Ok(total)
    }
}

pub fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn round6(v: f64) -> Option<f64> {
    v.is_finite().then(|| (v * 1e6).round() / 1e6)
}

fn opt_str(s: &str) -> Option<&str> {
    (!s.is_empty()).then_some(s)
}

/// Makes a route id safe as a file name, keeping it unique.
fn file_names<'a>(ids: impl Iterator<Item = &'a str>) -> Vec<String> {
    let mut used = BTreeSet::new();
    ids.map(|id| {
        let mut base: String = id
            .chars()
            .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' })
            .collect();
        if base.is_empty() {
            base.push('_');
        }
        let mut name = base.clone();
        let mut n = 1;
        while !used.insert(name.to_ascii_lowercase()) {
            n += 1;
            name = format!("{base}~{n}");
        }
        name
    })
    .collect()
}

/// Google encoded polyline, precision 5.
fn encode_polyline(points: &[(f64, f64)]) -> String {
    fn push(out: &mut String, v: i64) {
        let mut v = if v < 0 { !(v << 1) } else { v << 1 };
        while v >= 0x20 {
            out.push(char::from((((v & 0x1f) | 0x20) + 63) as u8));
            v >>= 5;
        }
        out.push(char::from((v + 63) as u8));
    }
    let mut out = String::new();
    let (mut plat, mut plon) = (0i64, 0i64);
    for &(lat, lon) in points {
        let (la, lo) = ((lat * 1e5).round() as i64, (lon * 1e5).round() as i64);
        push(&mut out, la - plat);
        push(&mut out, lo - plon);
        plat = la;
        plon = lo;
    }
    out
}

pub fn prepare_out_dir(out: &Path) -> Result<()> {
    if out.exists() {
        let non_empty = fs::read_dir(out)?.next().is_some();
        if non_empty && !out.join("meta.json").exists() {
            bail!(
                "{} is not empty and does not look like a previous output; refusing to overwrite it",
                out.display()
            );
        }
        fs::remove_dir_all(out)?;
    }
    fs::create_dir_all(out)?;
    Ok(())
}

fn put_agencies(w: &mut Writer, feed: &Feed) -> Result<()> {
    let agencies: Vec<_> = feed
        .agencies
        .iter()
        .map(|a| (opt_str(&a.id), &a.name, opt_str(&a.url), opt_str(&a.timezone), opt_str(&a.lang), opt_str(&a.phone)))
        .collect();
    w.put(
        "agencies.json",
        &Columns { fields: &["id", "name", "url", "timezone", "lang", "phone"], rows: agencies },
    )
}

fn put_stops(w: &mut Writer, feed: &Feed, opts: &Options) -> Result<()> {
    if opts.compact {
        let stops: Vec<_> = feed
            .stops
            .iter()
            .map(|s| {
                let metro = (!s.metro.is_empty()).then_some(&s.metro);
                (&s.id, opt_str(&s.code), &s.name, round6(s.lat), round6(s.lon), metro)
            })
            .collect();
        return w.put("stops.json", &Columns { fields: &["id", "code", "name", "lat", "lon", "metro"], rows: stops });
    }
    let stops: Vec<_> = feed
        .stops
        .iter()
        .map(|s| {
            (
                &s.id,
                opt_str(&s.code),
                &s.name,
                round6(s.lat),
                round6(s.lon),
                s.location_type,
                opt_str(&s.parent),
            )
        })
        .collect();
    w.put(
        "stops.json",
        &Columns { fields: &["id", "code", "name", "lat", "lon", "location_type", "parent"], rows: stops },
    )
}

/// The days a service runs: calendar.txt and calendar_dates.txt merged.
#[derive(Default)]
struct ServiceDays {
    days: u8,
    start: Option<u32>,
    end: Option<u32>,
    added: Vec<u32>,
    removed: Vec<u32>,
}

/// Writes services.json and returns the number of services.
fn put_services(w: &mut Writer, feed: &Feed) -> Result<usize> {
    let mut services: BTreeMap<&str, ServiceDays> = BTreeMap::new();
    for c in &feed.calendars {
        let s = services.entry(&c.service_id).or_default();
        s.days = c.days;
        s.start = Some(c.start);
        s.end = Some(c.end);
    }
    for d in &feed.calendar_dates {
        let s = services.entry(&d.service_id).or_default();
        if d.exception == 1 { s.added.push(d.date) } else { s.removed.push(d.date) }
    }
    let services: Vec<_> = services
        .into_iter()
        .map(|(id, mut s)| {
            s.added.sort_unstable();
            s.removed.sort_unstable();
            (id, s.days, s.start, s.end, s.added, s.removed)
        })
        .collect();
    let count = services.len();
    w.put(
        "services.json",
        &Columns { fields: &["id", "days", "start", "end", "added", "removed"], rows: services },
    )?;
    Ok(count)
}

struct RouteCounts {
    patterns: usize,
    shape_files: usize,
}

/// Writes routes.json, stop_routes.json and one file per route with its trips and shapes.
fn put_routes(w: &mut Writer, feed: &Feed, opts: &Options) -> Result<RouteCounts> {
    // Group trips by route.
    let mut by_route: HashMap<&str, Vec<usize>> = HashMap::new();
    for (i, t) in feed.trips.iter().enumerate() {
        by_route.entry(&t.route_id).or_default().push(i);
    }

    let mut routes = feed.routes.iter().collect::<Vec<_>>();
    routes.sort_by(|a, b| natural_key(&a.short_name).cmp(&natural_key(&b.short_name)).then(a.id.cmp(&b.id)));
    let names = file_names(routes.iter().map(|r| r.id.as_str()));

    let mut route_rows = Vec::with_capacity(routes.len());
    let mut stop_routes: BTreeMap<&str, BTreeSet<&str>> = BTreeMap::new();
    let mut counts = RouteCounts { patterns: 0, shape_files: 0 };
    let motorways = Motorways::load()?;

    for (route, file) in routes.iter().zip(&names) {
        let mut trip_idx = by_route.remove(route.id.as_str()).unwrap_or_default();
        // Sort trips by first departure, so the app can show them in order without sorting.
        trip_idx.sort_by_key(|&i| (feed.stop_times[i][0].dep, feed.trips[i].id.clone()));

        let mut patterns: Vec<Vec<&str>> = Vec::new();
        let mut pattern_ids: HashMap<Vec<u32>, usize> = HashMap::new();
        let mut used_shapes: BTreeSet<&str> = BTreeSet::new();
        let mut by_shape: HashMap<&str, Vec<&str>> = HashMap::new();
        let mut rows = Vec::with_capacity(trip_idx.len());
        let mut compact_rows = Vec::new();
        let mut profiles: Vec<Vec<u32>> = Vec::new();
        let mut profile_ids: HashMap<Vec<u32>, usize> = HashMap::new();
        for &i in &trip_idx {
            let t = &feed.trips[i];
            let st = &feed.stop_times[i];
            let key: Vec<u32> = st.iter().map(|s| s.stop).collect();
            let p = *pattern_ids.entry(key).or_insert_with(|| {
                patterns.push(st.iter().map(|s| feed.stops[s.stop as usize].id.as_str()).collect());
                patterns.len() - 1
            });
            for s in st {
                stop_routes.entry(&feed.stops[s.stop as usize].id).or_default().insert(&route.id);
            }
            let deps: Vec<u32> = st.iter().map(|s| s.dep.unwrap()).collect();
            let dwell: Vec<u32> = st.iter().map(|s| s.dep.unwrap().saturating_sub(s.arr.unwrap())).collect();
            let dwell = dwell.iter().any(|&d| d > 0).then_some(dwell);
            if opts.compact {
                let start = deps[0];
                let profile: Vec<u32> = deps.iter().map(|d| d.saturating_sub(start)).collect();
                let n = *profile_ids.entry(profile).or_insert_with_key(|p| {
                    profiles.push(p.clone());
                    profiles.len() - 1
                });
                compact_rows.push((&t.service_id, opt_str(&t.headsign), t.direction, p, n, start, dwell));
                continue;
            }
            let shape = opt_str(&t.shape_id).filter(|s| feed.shapes.contains_key(*s));
            // Null when the trip has no shape, so the app can tell "no motorway" from "unknown".
            let used_motorways = shape
                .map(|s| by_shape.entry(s).or_insert_with(|| motorways.used_by(&feed.shapes[s])).clone());
            let shape = shape.filter(|_| opts.shapes);
            if let Some(s) = shape {
                used_shapes.insert(s);
            }
            rows.push((
                &t.id,
                &t.service_id,
                opt_str(&t.headsign),
                opt_str(&t.short_name),
                t.direction,
                p,
                shape,
                deps,
                dwell,
                used_motorways,
            ));
        }
        counts.patterns += patterns.len();

        let trip_count = trip_idx.len();
        let content = if opts.compact {
            json!({
                "route": route.id,
                "patterns": patterns,
                "profiles": profiles,
                "trips": Columns {
                    fields: &["service", "headsign", "direction", "pattern", "profile", "start", "dwell"],
                    rows: compact_rows,
                },
            })
        } else {
            json!({
                "route": route.id,
                "patterns": patterns,
                "trips": Columns {
                    fields: &["id", "service", "headsign", "short_name", "direction", "pattern", "shape", "departures", "dwell", "motorways"],
                    rows,
                },
            })
        };
        w.put(format!("routes/{file}.json"), &content)?;

        let has_shapes = !used_shapes.is_empty();
        if has_shapes {
            let shapes: BTreeMap<&str, String> =
                used_shapes.iter().map(|&id| (id, encode_polyline(&feed.shapes[id]))).collect();
            w.put(format!("shapes/{file}.json"), &shapes)?;
            counts.shape_files += 1;
        }

        route_rows.push((
            &route.id,
            opt_str(&route.agency_id),
            opt_str(&route.short_name),
            opt_str(&route.long_name),
            route.route_type,
            opt_str(&route.color),
            opt_str(&route.text_color),
            file,
            trip_count,
            has_shapes,
        ));
    }

    w.put(
        "routes.json",
        &Columns {
            fields: &["id", "agency", "short_name", "long_name", "type", "color", "text_color", "file", "trips", "has_shape"],
            rows: route_rows,
        },
    )?;
    w.put("stop_routes.json", &stop_routes)?;
    Ok(counts)
}

pub fn write(feed: &Feed, coverage: &Coverage, source: &Source, opts: &Options, out: &Path) -> Result<Value> {
    let mut w = Writer { root: out.to_path_buf(), files: BTreeMap::new() };
    put_agencies(&mut w, feed)?;
    put_stops(&mut w, feed, opts)?;
    let services = put_services(&mut w, feed)?;
    let routes = put_routes(&mut w, feed, opts)?;

    let fi = &feed.feed_info;
    let schema_version = if opts.compact { COMPACT_SCHEMA_VERSION } else { SCHEMA_VERSION };
    if !feed.estimated.is_empty() {
        // Part of data_version: the same trips may go from estimated to official.
        w.put("estimated.json", &feed.estimated)?;
    }
    let data_version = w.data_version();
    let bundle = w.bundle(&data_version)?;
    let mut meta = json!({
        "schema_version": schema_version,
        "data_version": data_version,
        "generated_at": crate::date::now_rfc3339(),
        "source": {
            "url": source.url,
            "sha256": source.sha256,
            "bytes": source.bytes,
        },
        "feed_info": {
            "publisher_name": opt_str(&fi.publisher_name),
            "publisher_url": opt_str(&fi.publisher_url),
            "lang": opt_str(&fi.lang),
            "start_date": fi.start_date,
            "end_date": fi.end_date,
            "version": opt_str(&fi.version),
        },
        "bundle": { "file": BUNDLE_FILE, "bytes": bundle.len() },
        "coverage": { "start": coverage.start, "end": coverage.end },
        "counts": {
            "agencies": feed.agencies.len(),
            "stops": feed.stops.len(),
            "routes": feed.routes.len(),
            "trips": feed.trips.len(),
            "stop_times": feed.stop_times.iter().map(Vec::len).sum::<usize>(),
            "patterns": routes.patterns,
            "services": services,
            "shape_files": routes.shape_files,
        },
    });
    if !feed.estimated.is_empty() {
        meta["estimated"] = json!(feed.estimated);
    }
    w.files.insert(BUNDLE_FILE.to_owned(), bundle);
    w.put("meta.json", &meta)?;
    let total = w.flush()?;
    eprintln!("wrote {} files, {:.1} MB, data version {data_version}", w.files.len(), total as f64 / 1e6);
    Ok(meta)
}

/// Sort key so that "2" comes before "10".
fn natural_key(s: &str) -> (u64, String) {
    let digits: String = s.chars().take_while(|c| c.is_ascii_digit()).collect();
    (digits.parse().unwrap_or(u64::MAX), s.to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn polyline_matches_reference() {
        // Example from Google's polyline algorithm documentation.
        let pts = [(38.5, -120.2), (40.7, -120.95), (43.252, -126.453)];
        assert_eq!(encode_polyline(&pts), "_p~iF~ps|U_ulLnnqC_mqNvxq`@");
    }

    #[test]
    fn safe_unique_file_names() {
        let ids = ["A/1", "A_1", "a_1", ""];
        assert_eq!(file_names(ids.into_iter()), vec!["A_1", "A_1~2", "a_1~3", "_"]);
    }
}
