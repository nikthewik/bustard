//! Reading a GTFS zip into memory.
//!
//! Columns are looked up by header name, so extra or reordered columns are fine.
//! Files that are not valid UTF-8 are decoded as Windows-1252, which is what
//! Italian operators most often use when they are not UTF-8.

use std::collections::{BTreeMap, HashMap};
use std::io::{Cursor, Read};

use anyhow::{bail, Context, Result};

use crate::report::Report;

pub struct Agency {
    pub id: String,
    pub name: String,
    pub url: String,
    pub timezone: String,
    pub lang: String,
    pub phone: String,
}

#[derive(Clone)]
pub struct Stop {
    pub id: String,
    pub code: String,
    pub name: String,
    pub lat: f64,
    pub lon: f64,
    pub location_type: u8,
    pub parent: String,
    /// Metro lines of a station. Not in GTFS: only filled in by `rome::adapt`.
    pub metro: Vec<String>,
}

pub struct Route {
    pub id: String,
    pub agency_id: String,
    pub short_name: String,
    pub long_name: String,
    pub route_type: u16,
    pub color: String,
    pub text_color: String,
}

pub struct Trip {
    pub id: String,
    pub route_id: String,
    pub service_id: String,
    pub headsign: String,
    pub short_name: String,
    pub direction: Option<u8>,
    pub shape_id: String,
}

pub struct Calendar {
    pub service_id: String,
    /// Bit 0 = Monday ... bit 6 = Sunday.
    pub days: u8,
    pub start: u32,
    pub end: u32,
}

pub struct CalendarDate {
    pub service_id: String,
    pub date: u32,
    /// 1 = service added, 2 = service removed.
    pub exception: u8,
}

/// One row of stop_times.txt, already resolved to indexes.
#[derive(Clone, Copy)]
pub struct StopTime {
    pub seq: u32,
    pub stop: u32,
    pub arr: Option<u32>,
    pub dep: Option<u32>,
}

#[derive(Default)]
pub struct FeedInfo {
    pub publisher_name: String,
    pub publisher_url: String,
    pub lang: String,
    pub start_date: Option<u32>,
    pub end_date: Option<u32>,
    pub version: String,
}

pub struct Feed {
    pub agencies: Vec<Agency>,
    pub stops: Vec<Stop>,
    pub routes: Vec<Route>,
    pub trips: Vec<Trip>,
    pub calendars: Vec<Calendar>,
    pub calendar_dates: Vec<CalendarDate>,
    /// Indexed like `trips`, sorted by stop_sequence.
    pub stop_times: Vec<Vec<StopTime>>,
    /// shape_id -> points (lat, lon), sorted by sequence.
    pub shapes: HashMap<String, Vec<(f64, f64)>>,
    pub feed_info: FeedInfo,
    /// route_id -> first day whose trips are estimated, not published (see rome.rs).
    pub estimated: BTreeMap<String, u32>,
}

/// A parsed CSV table with header lookup.
struct Table {
    name: &'static str,
    cols: HashMap<String, usize>,
    rows: Vec<csv::StringRecord>,
}

impl Table {
    fn col(&self, name: &str) -> Option<usize> {
        self.cols.get(name).copied()
    }

    fn require(&self, name: &str) -> Result<usize> {
        self.col(name)
            .with_context(|| format!("{}: required column `{}` is missing", self.name, name))
    }
}

fn get(rec: &csv::StringRecord, col: Option<usize>) -> &str {
    col.and_then(|c| rec.get(c)).unwrap_or("").trim()
}

/// The id in row `i`, or an error in the report when it is empty.
fn required_id<'a>(t: &'a Table, i: usize, col: Option<usize>, field: &str, report: &mut Report) -> Option<&'a str> {
    let id = get(&t.rows[i], col);
    if id.is_empty() {
        report.error(format!("{} line {}: empty {field}", t.name, i + 2));
        return None;
    }
    Some(id)
}

struct Archive {
    files: HashMap<String, Vec<u8>>,
}

impl Archive {
    fn open(bytes: &[u8]) -> Result<Self> {
        let mut zip = zip::ZipArchive::new(Cursor::new(bytes)).context("not a valid zip file")?;
        let mut files = HashMap::new();
        for i in 0..zip.len() {
            let mut f = zip.by_index(i)?;
            if f.is_dir() {
                continue;
            }
            // Some feeds wrap everything in a folder; keep only the file name.
            let name = f.name().rsplit('/').next().unwrap_or("").to_ascii_lowercase();
            if !name.ends_with(".txt") {
                continue;
            }
            let mut buf = Vec::with_capacity(f.size() as usize);
            f.read_to_end(&mut buf)
                .with_context(|| format!("cannot extract {name}"))?;
            files.insert(name, buf);
        }
        Ok(Self { files })
    }

    fn table(&self, name: &'static str, report: &mut Report) -> Result<Option<Table>> {
        let Some(raw) = self.files.get(name) else {
            return Ok(None);
        };
        let text = decode(raw, name, report);
        let mut rdr = csv::ReaderBuilder::new()
            .flexible(true)
            .trim(csv::Trim::All)
            .from_reader(text.as_bytes());
        let cols = rdr
            .headers()
            .with_context(|| format!("{name}: cannot read header"))?
            .iter()
            .enumerate()
            .map(|(i, h)| (h.trim_start_matches('\u{feff}').trim().to_ascii_lowercase(), i))
            .collect();
        let mut rows = Vec::new();
        for (i, rec) in rdr.records().enumerate() {
            match rec {
                Ok(r) if r.iter().all(|f| f.is_empty()) => {}
                Ok(r) => rows.push(r),
                Err(e) => report.warn(format!("{name}: skipped malformed line {}: {e}", i + 2)),
            }
        }
        Ok(Some(Table { name, cols, rows }))
    }
}

fn decode(raw: &[u8], name: &str, report: &mut Report) -> String {
    let raw = raw.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(raw);
    match std::str::from_utf8(raw) {
        Ok(s) => s.to_owned(),
        Err(_) => {
            report.warn(format!("{name}: not valid UTF-8, decoded as Windows-1252"));
            encoding_rs::WINDOWS_1252.decode(raw).0.into_owned()
        }
    }
}

/// Parses `HH:MM:SS` (hours may exceed 24) into seconds after midnight.
pub fn parse_time(s: &str) -> Option<u32> {
    let mut parts = s.split(':');
    let h: u32 = parts.next()?.trim().parse().ok()?;
    let m: u32 = parts.next()?.parse().ok()?;
    let sec: u32 = match parts.next() {
        Some(p) => p.parse().ok()?,
        None => 0,
    };
    if parts.next().is_some() || m > 59 || sec > 59 || h > 72 {
        return None;
    }
    Some(h * 3600 + m * 60 + sec)
}

/// Parses `YYYYMMDD` into the integer YYYYMMDD after a basic range check.
pub fn parse_date(s: &str) -> Option<u32> {
    if s.len() != 8 || !s.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    let v: u32 = s.parse().ok()?;
    let (m, d) = ((v / 100) % 100, v % 100);
    ((1..=12).contains(&m) && (1..=31).contains(&d)).then_some(v)
}

fn required_table(ar: &Archive, name: &'static str, report: &mut Report) -> Result<Table> {
    match ar.table(name, report)? {
        Some(t) => Ok(t),
        None => bail!("required file {name} is missing from the feed"),
    }
}

pub fn load(bytes: &[u8], report: &mut Report) -> Result<Feed> {
    let ar = Archive::open(bytes)?;

    // agency.txt
    let t = required_table(&ar, "agency.txt", report)?;
    let (c_id, c_name, c_url, c_tz, c_lang, c_phone) = (
        t.col("agency_id"),
        Some(t.require("agency_name")?),
        t.col("agency_url"),
        t.col("agency_timezone"),
        t.col("agency_lang"),
        t.col("agency_phone"),
    );
    let agencies = t
        .rows
        .iter()
        .map(|r| Agency {
            id: get(r, c_id).to_owned(),
            name: get(r, c_name).to_owned(),
            url: get(r, c_url).to_owned(),
            timezone: get(r, c_tz).to_owned(),
            lang: get(r, c_lang).to_owned(),
            phone: get(r, c_phone).to_owned(),
        })
        .collect();

    // stops.txt
    let t = required_table(&ar, "stops.txt", report)?;
    let c_id = Some(t.require("stop_id")?);
    let (c_code, c_name, c_lat, c_lon, c_lt, c_parent) = (
        t.col("stop_code"),
        t.col("stop_name"),
        t.col("stop_lat"),
        t.col("stop_lon"),
        t.col("location_type"),
        t.col("parent_station"),
    );
    let mut stops = Vec::with_capacity(t.rows.len());
    for (i, r) in t.rows.iter().enumerate() {
        let Some(id) = required_id(&t, i, c_id, "stop_id", report) else {
            continue;
        };
        let lat = get(r, c_lat).parse::<f64>().unwrap_or(f64::NAN);
        let lon = get(r, c_lon).parse::<f64>().unwrap_or(f64::NAN);
        stops.push(Stop {
            id: id.to_owned(),
            code: get(r, c_code).to_owned(),
            name: get(r, c_name).to_owned(),
            lat,
            lon,
            location_type: get(r, c_lt).parse().unwrap_or(0),
            parent: get(r, c_parent).to_owned(),
            metro: Vec::new(),
        });
    }

    // routes.txt
    let t = required_table(&ar, "routes.txt", report)?;
    let c_id = Some(t.require("route_id")?);
    let (c_ag, c_short, c_long, c_type, c_color, c_text) = (
        t.col("agency_id"),
        t.col("route_short_name"),
        t.col("route_long_name"),
        t.col("route_type"),
        t.col("route_color"),
        t.col("route_text_color"),
    );
    let mut routes = Vec::with_capacity(t.rows.len());
    for (i, r) in t.rows.iter().enumerate() {
        let Some(id) = required_id(&t, i, c_id, "route_id", report) else {
            continue;
        };
        let route_type = match get(r, c_type).parse() {
            Ok(v) => v,
            Err(_) => {
                report.warn(format!("routes.txt: route {id} has no valid route_type, assuming bus (3)"));
                3
            }
        };
        routes.push(Route {
            id: id.to_owned(),
            agency_id: get(r, c_ag).to_owned(),
            short_name: get(r, c_short).to_owned(),
            long_name: get(r, c_long).to_owned(),
            route_type,
            color: get(r, c_color).to_ascii_uppercase(),
            text_color: get(r, c_text).to_ascii_uppercase(),
        });
    }

    // trips.txt
    let t = required_table(&ar, "trips.txt", report)?;
    let (c_route, c_service, c_id) = (
        Some(t.require("route_id")?),
        Some(t.require("service_id")?),
        Some(t.require("trip_id")?),
    );
    let (c_head, c_short, c_dir, c_shape) = (
        t.col("trip_headsign"),
        t.col("trip_short_name"),
        t.col("direction_id"),
        t.col("shape_id"),
    );
    let mut trips = Vec::with_capacity(t.rows.len());
    for (i, r) in t.rows.iter().enumerate() {
        let Some(id) = required_id(&t, i, c_id, "trip_id", report) else {
            continue;
        };
        trips.push(Trip {
            id: id.to_owned(),
            route_id: get(r, c_route).to_owned(),
            service_id: get(r, c_service).to_owned(),
            headsign: get(r, c_head).to_owned(),
            short_name: get(r, c_short).to_owned(),
            direction: get(r, c_dir).parse().ok(),
            shape_id: get(r, c_shape).to_owned(),
        });
    }

    // calendar.txt / calendar_dates.txt (at least one is required)
    let cal = ar.table("calendar.txt", report)?;
    let cal_dates = ar.table("calendar_dates.txt", report)?;
    if cal.is_none() && cal_dates.is_none() {
        bail!("the feed has neither calendar.txt nor calendar_dates.txt");
    }
    let mut calendars = Vec::new();
    if let Some(t) = cal {
        let c_sid = Some(t.require("service_id")?);
        let day_cols: Vec<Option<usize>> = [
            "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
        ]
        .iter()
        .map(|d| t.col(d))
        .collect();
        let (c_start, c_end) = (Some(t.require("start_date")?), Some(t.require("end_date")?));
        for (i, r) in t.rows.iter().enumerate() {
            let (Some(start), Some(end)) = (parse_date(get(r, c_start)), parse_date(get(r, c_end)))
            else {
                report.error(format!("calendar.txt line {}: invalid start_date/end_date", i + 2));
                continue;
            };
            let days = day_cols
                .iter()
                .enumerate()
                .fold(0u8, |acc, (b, c)| if get(r, *c) == "1" { acc | (1 << b) } else { acc });
            calendars.push(Calendar { service_id: get(r, c_sid).to_owned(), days, start, end });
        }
    }
    let mut calendar_dates = Vec::new();
    if let Some(t) = cal_dates {
        let (c_sid, c_date, c_ex) = (
            Some(t.require("service_id")?),
            Some(t.require("date")?),
            Some(t.require("exception_type")?),
        );
        for (i, r) in t.rows.iter().enumerate() {
            let (Some(date), Ok(ex @ (1 | 2))) = (parse_date(get(r, c_date)), get(r, c_ex).parse::<u8>())
            else {
                report.error(format!("calendar_dates.txt line {}: invalid date or exception_type", i + 2));
                continue;
            };
            calendar_dates.push(CalendarDate { service_id: get(r, c_sid).to_owned(), date, exception: ex });
        }
    }

    // stop_times.txt, resolved against trips and stops while reading to keep memory low.
    let trip_idx: HashMap<&str, usize> = trips.iter().enumerate().map(|(i, t)| (t.id.as_str(), i)).collect();
    let stop_idx: HashMap<&str, u32> = stops.iter().enumerate().map(|(i, s)| (s.id.as_str(), i as u32)).collect();
    let t = required_table(&ar, "stop_times.txt", report)?;
    let (c_trip, c_stop, c_seq) = (
        Some(t.require("trip_id")?),
        Some(t.require("stop_id")?),
        Some(t.require("stop_sequence")?),
    );
    let (c_arr, c_dep) = (t.col("arrival_time"), t.col("departure_time"));
    let mut stop_times: Vec<Vec<StopTime>> = vec![Vec::new(); trips.len()];
    let (mut unknown_trip, mut unknown_stop, mut bad_time, mut bad_seq) = (0usize, 0usize, 0usize, 0usize);
    for r in &t.rows {
        let Some(&ti) = trip_idx.get(get(r, c_trip)) else {
            unknown_trip += 1;
            continue;
        };
        let Some(&si) = stop_idx.get(get(r, c_stop)) else {
            unknown_stop += 1;
            continue;
        };
        let Ok(seq) = get(r, c_seq).parse::<u32>() else {
            bad_seq += 1;
            continue;
        };
        let parse_opt = |s: &str, bad: &mut usize| {
            if s.is_empty() {
                None
            } else {
                let v = parse_time(s);
                if v.is_none() {
                    *bad += 1;
                }
                v
            }
        };
        let arr = parse_opt(get(r, c_arr), &mut bad_time);
        let dep = parse_opt(get(r, c_dep), &mut bad_time);
        stop_times[ti].push(StopTime { seq, stop: si, arr, dep });
    }
    let total_st = t.rows.len();
    report.ratio("stop_times.txt rows referencing an unknown trip_id", unknown_trip, total_st);
    report.ratio("stop_times.txt rows referencing an unknown stop_id", unknown_stop, total_st);
    report.ratio("stop_times.txt rows with an invalid stop_sequence", bad_seq, total_st);
    report.ratio("stop_times.txt rows with an unparsable time", bad_time, total_st);
    drop(t);
    for st in &mut stop_times {
        st.sort_by_key(|s| s.seq);
    }

    // shapes.txt (optional)
    let mut shapes: HashMap<String, Vec<(u32, f64, f64)>> = HashMap::new();
    if let Some(t) = ar.table("shapes.txt", report)? {
        let (c_id, c_lat, c_lon, c_seq) = (
            Some(t.require("shape_id")?),
            Some(t.require("shape_pt_lat")?),
            Some(t.require("shape_pt_lon")?),
            Some(t.require("shape_pt_sequence")?),
        );
        let mut bad = 0;
        for r in &t.rows {
            match (
                get(r, c_lat).parse::<f64>(),
                get(r, c_lon).parse::<f64>(),
                get(r, c_seq).parse::<u32>(),
            ) {
                (Ok(lat), Ok(lon), Ok(seq)) => shapes
                    .entry(get(r, c_id).to_owned())
                    .or_default()
                    .push((seq, lat, lon)),
                _ => bad += 1,
            }
        }
        report.ratio("shapes.txt rows with invalid values", bad, t.rows.len());
    }
    let shapes = shapes
        .into_iter()
        .map(|(id, mut pts)| {
            pts.sort_by_key(|p| p.0);
            (id, pts.into_iter().map(|(_, lat, lon)| (lat, lon)).collect())
        })
        .collect();

    // feed_info.txt (optional)
    let mut feed_info = FeedInfo::default();
    if let Some(t) = ar.table("feed_info.txt", report)? {
        if let Some(r) = t.rows.first() {
            feed_info = FeedInfo {
                publisher_name: get(r, t.col("feed_publisher_name")).to_owned(),
                publisher_url: get(r, t.col("feed_publisher_url")).to_owned(),
                lang: get(r, t.col("feed_lang")).to_owned(),
                start_date: parse_date(get(r, t.col("feed_start_date"))),
                end_date: parse_date(get(r, t.col("feed_end_date"))),
                version: get(r, t.col("feed_version")).to_owned(),
            };
        }
    }

    Ok(Feed {
        agencies,
        stops,
        routes,
        trips,
        calendars,
        calendar_dates,
        stop_times,
        shapes,
        feed_info,
        estimated: BTreeMap::new(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn times() {
        assert_eq!(parse_time("06:05:00"), Some(6 * 3600 + 300));
        assert_eq!(parse_time("6:05:30"), Some(6 * 3600 + 330));
        assert_eq!(parse_time("25:10:00"), Some(25 * 3600 + 600));
        assert_eq!(parse_time("12:60:00"), None);
        assert_eq!(parse_time("abc"), None);
    }

    #[test]
    fn dates() {
        assert_eq!(parse_date("20261207"), Some(20261207));
        assert_eq!(parse_date("20261307"), None);
        assert_eq!(parse_date("2026-12-07"), None);
    }
}
