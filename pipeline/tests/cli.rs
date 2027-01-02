//! End-to-end test: zips the fixture feed, runs the binary on it and checks the output.

use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::Command;

use serde_json::Value;

fn tmp(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("bustard-gtfs-{}-{name}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    dir
}

fn zip_fixture(dir: &Path) -> PathBuf {
    zip_feed(dir, "mini")
}

fn zip_feed(dir: &Path, name: &str) -> PathBuf {
    zip_feed_with(dir, name, &[])
}

/// The fixture feed with some rows added at the end of its files.
fn zip_feed_with(dir: &Path, name: &str, extra: &[(&str, &str)]) -> PathBuf {
    let src = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures").join(name);
    let path = dir.join("feed.zip");
    let mut zip = zip::ZipWriter::new(fs::File::create(&path).unwrap());
    let mut entries: Vec<_> = fs::read_dir(src).unwrap().map(|e| e.unwrap().path()).collect();
    entries.sort();
    for p in entries {
        zip.start_file(p.file_name().unwrap().to_str().unwrap(), zip::write::SimpleFileOptions::default())
            .unwrap();
        zip.write_all(&fs::read(&p).unwrap()).unwrap();
        for (_, rows) in extra.iter().filter(|(file, _)| p.ends_with(file)) {
            zip.write_all(format!("\n{rows}\n").as_bytes()).unwrap();
        }
    }
    zip.finish().unwrap();
    path
}

fn run(args: &[&str]) -> std::process::Output {
    Command::new(env!("CARGO_BIN_EXE_bustard-gtfs")).args(args).output().unwrap()
}

fn read(path: PathBuf) -> Value {
    serde_json::from_slice(&fs::read(&path).unwrap_or_else(|_| panic!("missing {}", path.display()))).unwrap()
}

#[test]
fn converts_fixture_feed() {
    let dir = tmp("ok");
    let zip = zip_fixture(&dir);
    let out = dir.join("out");
    let res = run(&[
        "--input", zip.to_str().unwrap(),
        "--out", out.to_str().unwrap(),
        "--today", "20261207",
        "--max-error-ratio", "0.5",
    ]);
    assert!(res.status.success(), "{}", String::from_utf8_lossy(&res.stderr));

    let meta = read(out.join("meta.json"));
    assert_eq!(meta["counts"]["routes"], 2, "the route without trips is left out");
    assert_eq!(meta["counts"]["trips"], 5, "the trip with an unknown service is dropped");
    assert_eq!(meta["coverage"]["start"], 20261201);
    assert_eq!(meta["coverage"]["end"], 20261231);

    let stops = read(out.join("stops.json"));
    let s1 = &stops["rows"][0];
    assert_eq!(s1[0], "S1");
    assert_eq!(s1[2], "ROMA (Anagnina) Metro A");
    assert!(stops["rows"][4][3].is_null(), "a stop without coordinates has a null position");

    let routes = read(out.join("routes.json"));
    assert_eq!(routes["rows"][0][2], "2", "routes are sorted by short name, numerically");
    assert_eq!(routes["rows"][0][7], "R2_A", "the file name is made safe");
    assert_eq!(routes["rows"][1][9], true, "route 10 has a shape");

    let r2 = read(out.join("routes/R2_A.json"));
    assert_eq!(r2["patterns"].as_array().unwrap().len(), 2);
    let t4 = &r2["trips"]["rows"][0];
    assert_eq!(t4[0], "T4");
    assert_eq!(t4[7], serde_json::json!([28800, 30000, 31200]), "the missing time is interpolated");
    let t5 = &r2["trips"]["rows"][1];
    assert_eq!(r2["patterns"][t5[5].as_u64().unwrap() as usize], serde_json::json!(["S1", "S3", "S4", "S5"]),
        "stops follow stop_sequence, not file order");

    let r10 = read(out.join("routes/R10.json"));
    assert_eq!(r10["trips"]["rows"][0][8], serde_json::json!([0, 60]), "dwell at Frascati is 60 s");
    assert_eq!(r10["trips"]["fields"][9], "motorways");
    assert_eq!(r10["trips"]["rows"][0][9], serde_json::json!([]), "a shape away from motorways");
    assert!(t4[9].is_null(), "unknown without a shape");
    assert_eq!(r10["trips"]["rows"][2][7][0], 87000, "times after midnight stay above 24h");

    let shapes = read(out.join("shapes/R10.json"));
    assert!(shapes["SH1"].is_string());

    let services = read(out.join("services.json"));
    let fer = services["rows"].as_array().unwrap().iter().find(|r| r[0] == "FER").unwrap();
    assert_eq!(fer[1], 31, "Monday to Friday");
    assert_eq!(fer[5], serde_json::json!([20261208]));

    let sr = read(out.join("stop_routes.json"));
    assert_eq!(sr["S1"], serde_json::json!(["R10", "R2/A"]));

    // The bundle holds the same data as the separate files.
    let gz = fs::read(out.join(meta["bundle"]["file"].as_str().unwrap())).unwrap();
    assert_eq!(meta["bundle"]["bytes"], gz.len());
    let mut text = String::new();
    flate2::read::GzDecoder::new(&gz[..]).read_to_string(&mut text).unwrap();
    let lines: Vec<Value> = text.lines().map(|l| serde_json::from_str(l).unwrap()).collect();
    assert_eq!(lines.len(), 3, "a header and two routes");
    assert_eq!(lines[0]["data_version"], meta["data_version"]);
    assert_eq!(lines[0]["stops"], stops);
    assert_eq!(lines[0]["routes"], routes);
    assert_eq!(lines[0]["services"], services);
    assert_eq!(lines[0]["stop_routes"], sr);
    assert!(lines[1..].contains(&r2) && lines[1..].contains(&r10));

    // The data version only depends on the data, not on the run time.
    let res = run(&[
        "--input", zip.to_str().unwrap(), "--out", out.to_str().unwrap(),
        "--today", "20261207", "--max-error-ratio", "0.5",
    ]);
    assert!(res.status.success());
    assert_eq!(read(out.join("meta.json"))["data_version"], meta["data_version"]);
}

#[test]
fn fails_when_too_many_rows_are_bad() {
    let dir = tmp("strict");
    let zip = zip_fixture(&dir);
    let out = dir.join("out");
    let res = run(&["--input", zip.to_str().unwrap(), "--out", out.to_str().unwrap(), "--today", "20261207"]);
    assert_eq!(res.status.code(), Some(2));
    assert!(String::from_utf8_lossy(&res.stderr).contains("unknown service_id"));
    assert!(!out.join("meta.json").exists(), "nothing is written on failure");
}

#[test]
fn fails_on_expired_feed() {
    let dir = tmp("expired");
    let zip = zip_fixture(&dir);
    let out = dir.join("out");
    let res = run(&[
        "--input", zip.to_str().unwrap(), "--out", out.to_str().unwrap(),
        "--today", "20270115", "--max-error-ratio", "0.5",
    ]);
    assert_eq!(res.status.code(), Some(2));
    assert!(String::from_utf8_lossy(&res.stderr).contains("expired"));
}

#[test]
fn converts_rome_feed() {
    let dir = tmp("rome");
    let zip = zip_feed(&dir, "rome");
    let out = dir.join("out");
    let res = run(&[
        "--network", "rome", "--input", zip.to_str().unwrap(), "--out", out.to_str().unwrap(), "--today", "20261228",
    ]);
    assert!(res.status.success(), "{}", String::from_utf8_lossy(&res.stderr));

    let meta = read(out.join("meta.json"));
    assert_eq!(meta["schema_version"], 2);
    assert_eq!(meta["counts"]["trips"], 5, "equal trips are merged, past ones dropped");
    assert_eq!(meta["coverage"]["start"], 20261228);

    let stops = read(out.join("stops.json"));
    let stop = |id: &str| stops["rows"].as_array().unwrap().iter().find(|r| r[0] == id).cloned();
    let san_giovanni = stop("rm:M-san-giovanni").expect("platforms become one station");
    assert_eq!(san_giovanni[1], Value::Null);
    assert_eq!(san_giovanni[2], "San Giovanni");
    assert_eq!(san_giovanni[3], 41.8856, "in the middle of its platforms");
    assert_eq!(san_giovanni[5], serde_json::json!(["A", "C"]));
    assert!(stop("rm:M-porta-metronia").is_some(), "station names are cleaned");
    assert!(stop("rm:70001").unwrap()[5].is_null(), "a bus stop near a station stays separate");
    assert!(stop("rm:70003").is_none(), "stops without trips are left out");

    let routes = read(out.join("routes.json"));
    let a = routes["rows"].as_array().unwrap().iter().find(|r| r[0] == "rm:MEA").unwrap();
    assert_eq!(a[2], "A");

    let a = read(out.join(format!("routes/{}.json", a[7].as_str().unwrap())));
    let first = &a["trips"]["rows"][0];
    assert!(first[1].is_null(), "metro trips use the name of the last station");
    assert_eq!(a["patterns"][first[3].as_u64().unwrap() as usize], serde_json::json!(["rm:M-san-giovanni", "rm:M-anagnina"]));
    assert_eq!(a["profiles"][first[4].as_u64().unwrap() as usize], serde_json::json!([0, 1200]));
    assert_eq!(first[5], 21600);
    let services = read(out.join("services.json"));
    let service = services["rows"].as_array().unwrap().iter().find(|r| r[0] == first[0]).unwrap();
    assert_eq!(service[4], serde_json::json!([20261228, 20261229]));

    let bus = read(out.join("routes/rm_551.json"));
    assert_eq!(bus["profiles"].as_array().unwrap().len(), 1, "running times are shared");
}

#[test]
fn estimates_the_missing_metro_days() {
    let dir = tmp("estimates");
    // The metro ends on 29 December, a bus goes on until Sunday 10 January.
    let zip = zip_feed_with(&dir, "rome", &[
        ("calendar_dates.txt", "JAN,20270110,1"),
        ("trips.txt", "551,JAN,B3,CINECITTA',0"),
        ("stop_times.txt", "B3,10:00:00,10:00:00,70001,1\nB3,10:10:00,10:10:00,70002,2"),
    ]);
    let out = dir.join("out");
    let res = run(&[
        "--network", "rome", "--input", zip.to_str().unwrap(), "--out", out.to_str().unwrap(), "--today", "20261228",
    ]);
    assert!(res.status.success(), "{}", String::from_utf8_lossy(&res.stderr));

    let meta = read(out.join("meta.json"));
    assert_eq!(meta["estimated"]["rm:MEA"], 20270101, "no Wednesday or Thursday to copy before");
    assert!(meta["estimated"]["rm:551"].is_null(), "buses are never estimated");

    let services = read(out.join("services.json"));
    let a = read(out.join("routes/rm_MEA.json"));
    let days = |start: u64| {
        let trip = a["trips"]["rows"].as_array().unwrap().iter().find(|t| t[5] == start).unwrap();
        services["rows"].as_array().unwrap().iter().find(|s| s[0] == trip[0]).unwrap()[4].clone()
    };
    assert_eq!(days(18000), serde_json::json!([20270101, 20270103, 20270106, 20270110]), "Sundays and holidays");
    assert_eq!(days(21600), serde_json::json!([20261228, 20261229, 20270104, 20270105]), "Mondays and Tuesdays");
    assert_eq!(days(23400), serde_json::json!([20261228, 20270104]), "only on Mondays");
}
