//! Minimal calendar helpers on YYYYMMDD integers (no time zone handling needed:
//! the feed dates are local Italian dates and we only compare whole days).

use std::time::{SystemTime, UNIX_EPOCH};

fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let doy = (153 * (if m > 2 { m - 3 } else { m + 9 }) + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146097 + doe - 719468
}

fn civil_from_days(z: i64) -> (i64, i64, i64) {
    let z = z + 719468;
    let era = z.div_euclid(146097);
    let doe = z - era * 146097;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    (yoe + era * 400 + if m <= 2 { 1 } else { 0 }, m, d)
}

fn to_days(ymd: u32) -> i64 {
    days_from_civil((ymd / 10000) as i64, ((ymd / 100) % 100) as i64, (ymd % 100) as i64)
}

fn from_days(days: i64) -> u32 {
    let (y, m, d) = civil_from_days(days);
    (y * 10000 + m * 100 + d) as u32
}

pub fn add_days(ymd: u32, n: i64) -> u32 {
    from_days(to_days(ymd) + n)
}

/// 0 = Monday ... 6 = Sunday.
pub fn weekday(ymd: u32) -> u8 {
    // 1 January 1970 was a Thursday.
    (to_days(ymd) + 3).rem_euclid(7) as u8
}

fn unix_seconds() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

/// Today's date in UTC as YYYYMMDD.
pub fn today() -> u32 {
    from_days((unix_seconds() / 86_400) as i64)
}

/// Current UTC time as an RFC 3339 string.
pub fn now_rfc3339() -> String {
    let secs = unix_seconds();
    let (y, m, d) = civil_from_days((secs / 86_400) as i64);
    let s = secs % 86_400;
    format!("{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}Z", s / 3600, (s / 60) % 60, s % 60)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn roundtrip() {
        assert_eq!(add_days(20261231, 1), 20270101);
        assert_eq!(add_days(20240228, 1), 20240229);
        assert_eq!(add_days(20261207, -7), 20261130);
        assert_eq!(from_days(0), 19700101);
        assert_eq!(weekday(20261228), 0);
        assert_eq!(weekday(20270103), 6);
    }
}
