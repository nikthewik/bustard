//! Adapts the Rome feed (Atac and the other city operators, metro included) to the app.
//!
//! - Ids get a prefix, because route ids clash with the ones used by Cotral.
//! - The platforms of a metro station become one stop, and the lines get their usual names.
//! - The feed has a separate service for each day, so the same trip is repeated on every date.
//!   Equal trips are merged and past days dropped, which makes the output several times smaller.
//! - The metro timetable is published a month at a time, sometimes late. The missing days are
//!   estimated from the usual timetable of the same weekday (see `estimate_metro`).

use std::collections::hash_map::DefaultHasher;
use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::hash::{Hash, Hasher};

use anyhow::{ensure, Result};

use crate::date;
use crate::gtfs::{CalendarDate, Feed, Stop, StopTime};

pub const ID_PREFIX: &str = "rm:";

const METRO: u16 = 1;

/// Metro line name from the feed's route name ("MEB1" -> "B1").
fn line_name(short_name: &str) -> &str {
    short_name.strip_prefix("ME").filter(|s| !s.is_empty()).unwrap_or(short_name)
}

/// The feed spells the same station differently from line to line, and badly at times.
fn station_name(raw: &str) -> String {
    match raw {
        "S. Giovanni" => return "San Giovanni".into(),
        "Colosseo/Fori Imperiali" => return "Colosseo".into(),
        "Metronia" => return "Porta Metronia".into(),
        "S.agnese/Annibaliano" => return "Sant'Agnese/Annibaliano".into(),
        "S.m. Del Soccorso" => return "Santa Maria del Soccorso".into(),
        "Tiburtina F.s." => return "Tiburtina".into(),
        "Cinecitta'" => return "Cinecittà".into(),
        _ => {}
    }
    raw.replace(" Di ", " di ").replace(" Del ", " del ").replace(" Degli ", " degli ").replace("Eur ", "EUR ")
}

fn slug(name: &str) -> String {
    let mut out = String::new();
    for c in name.chars() {
        let c = if c == 'à' { 'a' } else { c.to_ascii_lowercase() };
        if c.is_ascii_alphanumeric() {
            out.push(c);
        } else if !out.ends_with('-') {
            out.push('-');
        }
    }
    out.trim_matches('-').to_owned()
}

/// `today` is the first day that must stay complete: yesterday is kept too, for the trips
/// that run after midnight.
pub fn adapt(feed: &mut Feed, today: u32) -> Result<()> {
    let first = date::add_days(today, -1);
    let dates = service_dates(feed);
    let estimates = estimate_metro(feed, &dates, first);
    for (route, days) in &estimates {
        eprintln!("{route}: estimated from {} to {}", days[0].0, days[days.len() - 1].0);
    }
    merge_trips(feed, &dates, &estimates, first);
    // Without the metro it is better to keep the files already published, which have it.
    ensure!(feed.routes.iter().any(|r| r.route_type == METRO), "the feed has no metro trips");
    feed.estimated = estimates.iter().map(|(route, days)| (format!("{ID_PREFIX}{route}"), days[0].0)).collect();
    merge_stations(feed);

    for s in &mut feed.stops {
        s.id.insert_str(0, ID_PREFIX);
        if !s.parent.is_empty() {
            s.parent.insert_str(0, ID_PREFIX);
        }
        // The feed repeats the id as code; stations have none.
        if !s.metro.is_empty() {
            s.code.clear();
        }
    }
    for r in &mut feed.routes {
        r.id.insert_str(0, ID_PREFIX);
        if r.route_type == METRO {
            r.short_name = line_name(&r.short_name).to_owned();
        }
    }
    for t in &mut feed.trips {
        t.route_id.insert_str(0, ID_PREFIX);
        t.service_id.insert_str(0, ID_PREFIX);
    }
    for d in &mut feed.calendar_dates {
        d.service_id.insert_str(0, ID_PREFIX);
    }
    Ok(())
}

type ServiceDates = HashMap<String, BTreeSet<u32>>;

/// The dates each service runs on.
fn service_dates(feed: &Feed) -> ServiceDates {
    let mut dates = ServiceDates::new();
    for c in &feed.calendars {
        let set = dates.entry(c.service_id.clone()).or_default();
        let mut day = c.start;
        while day <= c.end {
            if c.days & (1 << date::weekday(day)) != 0 {
                set.insert(day);
            }
            day = date::add_days(day, 1);
        }
    }
    for d in &feed.calendar_dates {
        let set = dates.entry(d.service_id.clone()).or_default();
        if d.exception == 1 {
            set.insert(d.date);
        } else {
            set.remove(&d.date);
        }
    }
    dates
}

/// Public holidays on a fixed date, Rome's patron saint included. Easter Monday is not worth the
/// calculation: it would matter only if the metro timetable were late at that time of the year.
const HOLIDAYS: [u32; 12] = [101, 106, 425, 501, 602, 629, 815, 1004, 1101, 1208, 1225, 1226];

fn is_holiday(ymd: u32) -> bool {
    HOLIDAYS.contains(&(ymd % 10000))
}

/// Days with a timetable of their own, which says nothing about the others.
fn is_special(ymd: u32) -> bool {
    matches!(ymd % 10000, 1224..=1226 | 1231 | 101 | 501)
}

/// For each metro line whose timetable ends before the others, the missing days and, for each,
/// the past day to copy.
type Estimates = BTreeMap<String, Vec<(u32, u32)>>;

/// A working day gets the most common timetable of that weekday, a holiday the one of the last
/// holiday, or else of a Sunday. The most common is safer than the last one, which at the end of
/// December is reduced.
fn estimate_metro(feed: &Feed, dates: &ServiceDates, first: u32) -> Estimates {
    let Some(&end) = dates.values().flatten().max() else {
        return Estimates::new();
    };
    let metro: BTreeSet<&str> =
        feed.routes.iter().filter(|r| r.route_type == METRO).map(|r| r.id.as_str()).collect();
    // Line -> day -> the trips of that day, as sortable hashes.
    let mut days: BTreeMap<&str, BTreeMap<u32, Vec<u64>>> = BTreeMap::new();
    for (t, st) in feed.trips.iter().zip(&feed.stop_times).filter(|(t, _)| metro.contains(t.route_id.as_str())) {
        let mut hash = DefaultHasher::new();
        for s in st {
            (s.stop, s.arr, s.dep).hash(&mut hash);
        }
        let hash = hash.finish();
        for &day in dates.get(&t.service_id).into_iter().flatten() {
            days.entry(&t.route_id).or_default().entry(day).or_default().push(hash);
        }
    }

    let mut out = Estimates::new();
    for (route, mut known) in days {
        known.values_mut().for_each(|trips| trips.sort_unstable());
        let usual = |weekday: u8| {
            let same = || known.iter().filter(move |(&d, _)| date::weekday(d) == weekday && !is_holiday(d));
            same()
                .max_by_key(|(&day, trips)| (!is_special(day), same().filter(|(_, other)| other == trips).count(), day))
                .map(|(&day, _)| day)
        };
        let last_holiday = known.keys().rev().copied().find(|&d| is_holiday(d) && !is_special(d));
        let mut day = date::add_days(known.keys().last().copied().unwrap_or(end), 1).max(first);
        let mut missing = Vec::new();
        while day <= end {
            let model = if is_holiday(day) { last_holiday.or_else(|| usual(6)) } else { usual(date::weekday(day)) };
            missing.extend(model.map(|model| (day, model)));
            day = date::add_days(day, 1);
        }
        if !missing.is_empty() {
            out.insert(route.to_owned(), missing);
        }
    }
    out
}

/// Keeps one copy of the trips that are equal except for the day, and rewrites the services
/// as plain lists of dates.
fn merge_trips(feed: &mut Feed, dates: &ServiceDates, estimates: &Estimates, first: u32) {
    type Key<'a> = (&'a str, &'a str, Option<u8>, Vec<(u32, Option<u32>, Option<u32>)>);
    let mut merged: HashMap<Key, (usize, BTreeSet<u32>)> = HashMap::new();
    for (i, (t, st)) in feed.trips.iter().zip(&feed.stop_times).enumerate() {
        let Some(known) = dates.get(&t.service_id) else {
            continue;
        };
        let estimated = estimates.get(&t.route_id).into_iter().flatten();
        let estimated = estimated.filter(|(_, model)| known.contains(model)).map(|&(day, _)| day);
        let days: BTreeSet<u32> = known.range(first..).copied().chain(estimated).collect();
        if days.is_empty() {
            continue;
        }
        let times = st.iter().map(|s| (s.stop, s.arr, s.dep)).collect();
        let key = (t.route_id.as_str(), t.headsign.as_str(), t.direction, times);
        merged.entry(key).or_insert_with(|| (i, BTreeSet::new())).1.extend(days);
    }

    let mut services: BTreeMap<BTreeSet<u32>, String> = BTreeMap::new();
    let mut kept: Vec<(usize, BTreeSet<u32>)> = merged.into_values().collect();
    kept.sort_by_key(|k| k.0);
    for (_, days) in &kept {
        services.entry(days.clone()).or_default();
    }
    for (n, id) in services.values_mut().enumerate() {
        *id = n.to_string();
    }

    let mut trips: Vec<_> = std::mem::take(&mut feed.trips).into_iter().map(Some).collect();
    let mut stop_times: Vec<Vec<StopTime>> = std::mem::take(&mut feed.stop_times);
    for (i, days) in kept {
        let mut trip = trips[i].take().expect("each trip is kept once");
        trip.service_id.clone_from(&services[&days]);
        feed.trips.push(trip);
        feed.stop_times.push(std::mem::take(&mut stop_times[i]));
    }
    feed.calendars.clear();
    feed.calendar_dates = services
        .iter()
        .flat_map(|(days, id)| days.iter().map(|&date| CalendarDate { service_id: id.clone(), date, exception: 1 }))
        .collect();
    let used: BTreeSet<&str> = feed.trips.iter().map(|t| t.route_id.as_str()).collect();
    feed.routes.retain(|r| used.contains(r.id.as_str()));
}

struct Station<'a> {
    stop: Stop,
    lines: BTreeSet<&'a str>,
    platforms: Vec<(f64, f64)>,
}

/// Turns the platforms of each metro station into a single stop and drops the stops without trips.
fn merge_stations(feed: &mut Feed) {
    let lines: HashMap<&str, &str> = feed
        .routes
        .iter()
        .filter(|r| r.route_type == METRO)
        .map(|r| (r.id.as_str(), line_name(&r.short_name)))
        .collect();
    // For each stop with trips, the metro lines that use it.
    let mut served: BTreeMap<u32, BTreeSet<&str>> = BTreeMap::new();
    for (t, st) in feed.trips.iter().zip(&feed.stop_times) {
        let line = lines.get(t.route_id.as_str());
        for s in st {
            served.entry(s.stop).or_default().extend(line);
        }
    }

    let mut stops: Vec<Stop> = Vec::new();
    let mut stations: BTreeMap<String, Station> = BTreeMap::new();
    let mut new_ids: HashMap<u32, String> = HashMap::new();
    for (&i, lines) in &served {
        let old = &feed.stops[i as usize];
        if lines.is_empty() {
            stops.push(old.clone());
            new_ids.insert(i, old.id.clone());
            continue;
        }
        let name = station_name(&old.name);
        let id = format!("M-{}", slug(&name));
        new_ids.insert(i, id.clone());
        let station = stations.entry(id.clone()).or_insert_with(|| Station {
            stop: Stop { id, name, parent: String::new(), ..old.clone() },
            lines: BTreeSet::new(),
            platforms: Vec::new(),
        });
        station.lines.extend(lines);
        if old.lat.is_finite() {
            station.platforms.push((old.lat, old.lon));
        }
    }
    for Station { mut stop, lines, platforms } in stations.into_values() {
        // The station is in the middle of its platforms.
        let n = platforms.len() as f64;
        stop.lat = platforms.iter().map(|p| p.0).sum::<f64>() / n;
        stop.lon = platforms.iter().map(|p| p.1).sum::<f64>() / n;
        stop.metro = lines.into_iter().map(str::to_owned).collect();
        stops.push(stop);
    }

    let index: HashMap<&str, u32> = stops.iter().enumerate().map(|(i, s)| (s.id.as_str(), i as u32)).collect();
    let remap: HashMap<u32, u32> = new_ids.iter().map(|(&old, id)| (old, index[id.as_str()])).collect();
    for s in feed.stop_times.iter_mut().flatten() {
        s.stop = remap[&s.stop];
    }
    // The app shows the last station, which is written better than the headsign.
    let metro: BTreeSet<String> = lines.keys().map(|&id| id.to_owned()).collect();
    for t in feed.trips.iter_mut().filter(|t| metro.contains(&t.route_id)) {
        t.headsign.clear();
    }
    feed.stops = stops;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn holidays() {
        assert!(is_holiday(20270106) && !is_special(20270106));
        assert!(is_special(20261231) && !is_holiday(20261231));
        assert!(!is_holiday(20270107));
    }

    #[test]
    fn metro_names() {
        assert_eq!(line_name("MEB1"), "B1");
        assert_eq!(line_name("64"), "64");
        assert_eq!(station_name("Arco Di Travertino"), "Arco di Travertino");
        assert_eq!(slug(&station_name("Cinecitta'")), "cinecitta");
        assert_eq!(slug("Sant'Agnese/Annibaliano"), "sant-agnese-annibaliano");
    }
}
