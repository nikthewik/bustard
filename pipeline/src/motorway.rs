//! Finds which motorways a trip uses, by matching its shape with motorway geometry
//! from OpenStreetMap (data/motorways.json, see pipeline/README.md).

use std::collections::{BTreeMap, HashMap};

use anyhow::{Context, Result};

type Point = (f64, f64);

const DATA: &str = include_str!("../data/motorways.json");

/// Metres per degree of latitude, and of longitude at 42° N. Accurate enough inside Lazio.
const M_LAT: f64 = 111_070.0;
const M_LON: f64 = 82_850.0;
/// Grid cell side, in metres.
const CELL: f64 = 250.0;
/// Distance between the points sampled along a shape, in metres.
const STEP: f64 = 50.0;
/// How far a sample can be from the motorway, in metres.
const MAX_DISTANCE: f64 = 25.0;
/// Cosine of the largest angle (20°) between shape and motorway, to ignore crossings.
const MIN_COS: f64 = 0.94;
/// Shorter stretches are more likely a parallel road than a real motorway leg.
const MIN_LENGTH: f64 = 2_000.0;

struct Segment {
    a: Point,
    b: Point,
    road: usize,
}

pub struct Motorways {
    names: Vec<String>,
    segments: Vec<Segment>,
    grid: HashMap<(i64, i64), Vec<usize>>,
}

fn project((lat, lon): Point) -> Point {
    (lon * M_LON, lat * M_LAT)
}

fn cell(v: f64) -> i64 {
    (v / CELL).floor() as i64
}

impl Motorways {
    pub fn load() -> Result<Self> {
        Self::parse(DATA)
    }

    fn parse(text: &str) -> Result<Self> {
        let roads: BTreeMap<String, Vec<Vec<Point>>> =
            serde_json::from_str(text).context("invalid motorways.json")?;
        let mut m = Motorways { names: Vec::new(), segments: Vec::new(), grid: HashMap::new() };
        for (name, lines) in roads {
            let road = m.names.len();
            m.names.push(name);
            for line in lines {
                for w in line.windows(2) {
                    m.add(project(w[0]), project(w[1]), road);
                }
            }
        }
        Ok(m)
    }

    fn add(&mut self, a: Point, b: Point, road: usize) {
        let id = self.segments.len();
        self.segments.push(Segment { a, b, road });
        for x in cell(a.0.min(b.0) - MAX_DISTANCE)..=cell(a.0.max(b.0) + MAX_DISTANCE) {
            for y in cell(a.1.min(b.1) - MAX_DISTANCE)..=cell(a.1.max(b.1) + MAX_DISTANCE) {
                self.grid.entry((x, y)).or_default().push(id);
            }
        }
    }

    /// The motorway under a point, for someone moving in direction `dir` (a unit vector).
    fn at(&self, p: Point, dir: Point) -> Option<usize> {
        let ids = self.grid.get(&(cell(p.0), cell(p.1)))?;
        ids.iter().map(|&i| &self.segments[i]).find_map(|s| {
            let (dx, dy) = (s.b.0 - s.a.0, s.b.1 - s.a.1);
            let len = dx.hypot(dy);
            if len == 0.0 || ((dx * dir.0 + dy * dir.1) / len).abs() < MIN_COS {
                return None;
            }
            let t = (((p.0 - s.a.0) * dx + (p.1 - s.a.1) * dy) / (len * len)).clamp(0.0, 1.0);
            let near = (p.0 - s.a.0 - t * dx).hypot(p.1 - s.a.1 - t * dy) <= MAX_DISTANCE;
            near.then_some(s.road)
        })
    }

    /// Names of the motorways used by a shape, longest stretch first.
    pub fn used_by(&self, shape: &[Point]) -> Vec<&str> {
        let mut length = vec![0.0; self.names.len()];
        for w in shape.windows(2) {
            let (a, b) = (project(w[0]), project(w[1]));
            let (dx, dy) = (b.0 - a.0, b.1 - a.1);
            let len = dx.hypot(dy);
            if len == 0.0 {
                continue;
            }
            let n = (len / STEP).ceil() as usize;
            for i in 0..n {
                let t = (i as f64 + 0.5) / n as f64;
                if let Some(road) = self.at((a.0 + t * dx, a.1 + t * dy), (dx / len, dy / len)) {
                    length[road] += len / n as f64;
                }
            }
        }
        let mut used: Vec<usize> = (0..length.len()).filter(|&i| length[i] >= MIN_LENGTH).collect();
        used.sort_by(|&a, &b| length[b].total_cmp(&length[a]));
        used.into_iter().map(|i| self.names[i].as_str()).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A motorway going east for about 8 km.
    fn roads() -> Motorways {
        Motorways::parse(r#"{"A1": [[[42.0, 12.0], [42.0, 12.1]]]}"#).unwrap()
    }

    #[test]
    fn bundled_data_is_valid() {
        assert!(Motorways::load().unwrap().names.iter().any(|n| n == "A24"));
    }

    #[test]
    fn finds_shape_on_the_motorway() {
        assert_eq!(roads().used_by(&[(42.0001, 12.02), (42.0001, 12.06)]), vec!["A1"]);
    }

    #[test]
    fn ignores_parallel_crossing_and_short_shapes() {
        let m = roads();
        assert!(m.used_by(&[(42.001, 12.02), (42.001, 12.06)]).is_empty(), "110 m away");
        assert!(m.used_by(&[(41.95, 12.05), (42.05, 12.05)]).is_empty(), "crossing");
        assert!(m.used_by(&[(42.0, 12.02), (42.0, 12.03)]).is_empty(), "under 2 km");
    }
}
