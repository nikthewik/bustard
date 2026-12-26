//! Checks the loaded feed and cleans it up so the export only sees consistent data.
//!
//! Bad rows are dropped with a warning; if too many are bad (see
//! `Report::ratio`) or the feed is unusable as a whole, an error is recorded and
//! nothing is published.

use std::collections::{HashMap, HashSet};

use crate::gtfs::Feed;
use crate::report::Report;

/// A rough box around Lazio with some margin, to catch swapped or zeroed coordinates.
const LAT_RANGE: (f64, f64) = (40.0, 43.5);
const LON_RANGE: (f64, f64) = (10.5, 15.0);

pub struct Limits {
    pub min_stops: usize,
    pub min_routes: usize,
    pub min_trips: usize,
    pub today: u32,
    pub allow_expired: bool,
}

pub struct Coverage {
    pub start: Option<u32>,
    pub end: Option<u32>,
}

pub fn validate(feed: &mut Feed, limits: &Limits, report: &mut Report) -> Coverage {
    dedupe_stops(feed, report);
    dedupe(&mut feed.routes, |r| r.id.clone(), "routes.txt", "route_id", report);

    // Stops: coordinates.
    let total = feed.stops.len();
    let mut invalid = 0;
    let mut outside = 0;
    for s in &mut feed.stops {
        let ok = s.lat.is_finite() && s.lon.is_finite() && s.lat.abs() <= 90.0 && s.lon.abs() <= 180.0
            && !(s.lat == 0.0 && s.lon == 0.0);
        if !ok {
            invalid += 1;
            s.lat = f64::NAN;
            s.lon = f64::NAN;
        } else if !(LAT_RANGE.0..=LAT_RANGE.1).contains(&s.lat) || !(LON_RANGE.0..=LON_RANGE.1).contains(&s.lon) {
            outside += 1;
        }
    }
    report.ratio("stops without valid coordinates (kept without position)", invalid, total);
    if outside > 0 {
        report.warn(format!("{outside} stops lie outside the expected Lazio area"));
    }

    // Trips: references to routes and services, and usable stop times.
    let route_ids: HashSet<&str> = feed.routes.iter().map(|r| r.id.as_str()).collect();
    let service_ids: HashSet<&str> = feed
        .calendars
        .iter()
        .map(|c| c.service_id.as_str())
        .chain(feed.calendar_dates.iter().map(|c| c.service_id.as_str()))
        .collect();
    let total = feed.trips.len();
    let mut seen = HashSet::new();
    let (mut dup, mut no_route, mut no_service, mut too_short, mut no_times, mut backwards) = (0, 0, 0, 0, 0, 0);
    let mut keep = vec![true; total];
    for (i, t) in feed.trips.iter().enumerate() {
        let st = &mut feed.stop_times[i];
        let reason = if !seen.insert(t.id.clone()) {
            &mut dup
        } else if !route_ids.contains(t.route_id.as_str()) {
            &mut no_route
        } else if !service_ids.contains(t.service_id.as_str()) {
            &mut no_service
        } else if st.len() < 2 {
            &mut too_short
        } else if !fill_times(st) {
            &mut no_times
        } else {
            if st.windows(2).any(|w| w[1].arr < w[0].dep) {
                backwards += 1;
            }
            continue;
        };
        *reason += 1;
        keep[i] = false;
    }
    report.ratio("trips with a duplicate trip_id", dup, total);
    report.ratio("trips referencing an unknown route_id", no_route, total);
    report.ratio("trips referencing an unknown service_id", no_service, total);
    report.ratio("trips with fewer than two stops", too_short, total);
    report.ratio("trips without a time at the first or last stop", no_times, total);
    if backwards > 0 {
        report.warn(format!("{backwards} trips have times that go backwards between stops (kept)"));
    }
    let mut k = keep.iter();
    feed.trips.retain(|_| *k.next().unwrap());
    let mut k = keep.iter();
    feed.stop_times.retain(|_| *k.next().unwrap());

    // Routes without trips are useless to the app.
    let used: HashSet<&str> = feed.trips.iter().map(|t| t.route_id.as_str()).collect();
    let before = feed.routes.len();
    let used_ids: HashSet<String> = used.iter().map(|s| s.to_string()).collect();
    feed.routes.retain(|r| used_ids.contains(&r.id));
    if before > feed.routes.len() {
        report.warn(format!("{} routes have no valid trips and were left out", before - feed.routes.len()));
    }

    // Size sanity checks, so a truncated or wrong download is never published.
    for (what, n, min) in [
        ("stops", feed.stops.len(), limits.min_stops),
        ("routes", feed.routes.len(), limits.min_routes),
        ("trips", feed.trips.len(), limits.min_trips),
    ] {
        if n < min.max(1) {
            report.error(format!("only {n} {what} after validation, expected at least {}", min.max(1)));
        }
    }

    // Service coverage.
    let coverage = coverage(feed);
    match coverage.end {
        Some(end) if end < limits.today => {
            let msg = format!("the feed expired: service ends on {end}, today is {}", limits.today);
            if limits.allow_expired {
                report.warn(msg);
            } else {
                report.error(msg);
            }
        }
        Some(end) if crate::date::add_days(limits.today, 7) > end => {
            report.warn(format!("the feed ends soon: service ends on {end}"));
        }
        None => report.error("the feed has no service dates"),
        _ => {}
    }
    coverage
}

fn coverage(feed: &Feed) -> Coverage {
    let starts = feed.calendars.iter().map(|c| c.start);
    let ends = feed.calendars.iter().map(|c| c.end);
    let added = feed.calendar_dates.iter().filter(|d| d.exception == 1).map(|d| d.date);
    Coverage {
        start: starts.chain(added.clone()).min(),
        end: ends.chain(added).max(),
    }
}

/// Fills missing times (non-timepoints) by interpolating between known ones,
/// and fills a missing arrival or departure from the other one.
/// Returns false if the first or last stop has no time at all.
fn fill_times(st: &mut [crate::gtfs::StopTime]) -> bool {
    for s in st.iter_mut() {
        s.arr = s.arr.or(s.dep);
        s.dep = s.dep.or(s.arr);
    }
    if st.first().unwrap().dep.is_none() || st.last().unwrap().arr.is_none() {
        return false;
    }
    let mut last_known = 0;
    for i in 1..st.len() {
        if st[i].arr.is_some() {
            let gap = i - last_known;
            if gap > 1 {
                let (a, b) = (st[last_known].dep.unwrap(), st[i].arr.unwrap());
                for j in 1..gap {
                    let t = a + (b.saturating_sub(a)) * j as u32 / gap as u32;
                    st[last_known + j].arr = Some(t);
                    st[last_known + j].dep = Some(t);
                }
            }
            last_known = i;
        }
    }
    true
}

fn dedupe_stops(feed: &mut Feed, report: &mut Report) {
    // Stop times hold indexes into `stops`, so duplicates are remapped instead of removed.
    let mut first: HashMap<String, u32> = HashMap::new();
    let mut remap: Vec<u32> = Vec::with_capacity(feed.stops.len());
    let mut dup = 0;
    let mut kept = Vec::with_capacity(feed.stops.len());
    for s in feed.stops.drain(..) {
        if let Some(&idx) = first.get(&s.id) {
            remap.push(idx);
            dup += 1;
        } else {
            let idx = kept.len() as u32;
            first.insert(s.id.clone(), idx);
            remap.push(idx);
            kept.push(s);
        }
    }
    feed.stops = kept;
    if dup > 0 {
        for st in feed.stop_times.iter_mut().flatten() {
            st.stop = remap[st.stop as usize];
        }
    }
    let total = feed.stops.len() + dup;
    report.ratio("stops with a duplicate stop_id", dup, total);
}

fn dedupe<T>(items: &mut Vec<T>, key: impl Fn(&T) -> String, file: &str, field: &str, report: &mut Report) {
    let total = items.len();
    let mut seen = HashSet::new();
    items.retain(|it| seen.insert(key(it)));
    report.ratio(&format!("{file} rows with a duplicate {field}"), total - items.len(), total);
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::gtfs::StopTime;

    fn st(arr: Option<u32>, dep: Option<u32>) -> StopTime {
        StopTime { seq: 0, stop: 0, arr, dep }
    }

    #[test]
    fn interpolates_missing_times() {
        let mut v = vec![st(Some(100), Some(100)), st(None, None), st(None, None), st(Some(400), None)];
        assert!(fill_times(&mut v));
        assert_eq!(v.iter().map(|s| s.dep.unwrap()).collect::<Vec<_>>(), vec![100, 200, 300, 400]);
    }

    #[test]
    fn rejects_trip_without_end_time() {
        let mut v = vec![st(Some(100), Some(100)), st(None, None)];
        assert!(!fill_times(&mut v));
    }
}
