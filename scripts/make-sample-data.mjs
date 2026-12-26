// Genera dati di esempio nello stesso formato della GitHub Action
// (vedi pipeline/README.md). Fermate e linee sono plausibili ma INVENTATE.
// Uso: node scripts/make-sample-data.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const out = join(import.meta.dirname, '..', 'public', 'sample-data')
mkdirSync(join(out, 'routes'), { recursive: true })
const write = (file, data) => writeFileSync(join(out, file), JSON.stringify(data))

const stops = [
  ['S001', '10001', 'Roma - Anagnina (Metro A)', 41.8423, 12.5859],
  ['S002', '10002', 'Grottaferrata - Piazza De Gasperi', 41.7877, 12.6705],
  ['S003', '10003', 'Frascati - Piazza Marconi', 41.8069, 12.6806],
  ['S004', '10004', 'Marino - Piazza Matteotti', 41.7697, 12.6597],
  ['S005', '10005', 'Albano Laziale - Piazza Mazzini', 41.729, 12.6593],
  ['S006', '10006', 'Velletri - Piazza Garibaldi', 41.6871, 12.7775],
  ['S010', '20001', 'Roma - Ponte Mammolo (Metro B)', 41.9216, 12.564],
  ['S011', '20002', 'Guidonia - Piazza Matteotti', 41.999, 12.7238],
  ['S012', '20003', 'Tivoli - Largo Saragat', 41.9632, 12.7985],
  ['S013', '20004', 'Subiaco - Piazza della Resistenza', 41.925, 13.095],
  ['S020', '30001', 'Roma - Saxa Rubra', 41.958, 12.495],
  ['S021', '30002', 'Monterosi - Via Cassia', 42.1966, 12.3086],
  ['S022', '30003', 'Sutri - Piazza del Comune', 42.247, 12.216],
  ['S023', '30004', 'Viterbo - Riello', 42.4207, 12.1077],
  ['S030', '40001', 'Roma - EUR Fermi (Metro B)', 41.8288, 12.4675],
  ['S031', '40002', 'Pomezia - Piazza Indipendenza', 41.6694, 12.502],
  ['S032', '40003', 'Aprilia - Piazza Roma', 41.595, 12.653],
  ['S033', '40004', 'Latina - Autolinee', 41.4676, 12.9037],
]

// [id, short_name, long_name, color, pattern andata, minuti tra fermate, prima partenza, ultima, frequenza (min)]
const lines = [
  // ultimo valore: autostrade percorse
  ['R01', '501', 'Roma Anagnina - Frascati - Velletri', '0B4F9C', ['S001', 'S003', 'S002', 'S004', 'S005', 'S006'], 12, '05:30', '22:00', 30, []],
  ['R02', '502', 'Roma Anagnina - Marino - Albano', '0B4F9C', ['S001', 'S004', 'S005'], 15, '06:00', '21:30', 45, []],
  ['R03', '610', 'Roma Ponte Mammolo - Tivoli - Subiaco', '1E7D32', ['S010', 'S011', 'S012', 'S013'], 22, '05:45', '21:00', 60, ['A24']],
  ['R04', '701', 'Roma Saxa Rubra - Sutri - Viterbo', 'B71C1C', ['S020', 'S021', 'S022', 'S023'], 25, '06:15', '20:15', 60, ['A90']],
  ['R05', '801', 'Roma EUR Fermi - Aprilia - Latina', '6A1B9A', ['S030', 'S031', 'S032', 'S033'], 20, '05:50', '21:50', 40, []],
]

const hm = (s) => s.split(':').reduce((h, m) => h * 60 + Number(m)) * 60

const routes = { fields: ['id', 'agency', 'short_name', 'long_name', 'type', 'color', 'text_color', 'file', 'trips', 'has_shape'], rows: [] }
const stopRoutes = {}
let totalTrips = 0

for (const [id, short, long, color, pattern, hop, first, last, freq, motorways] of lines) {
  const patterns = [pattern, [...pattern].reverse()]
  const rows = []
  for (const service of ['FER', 'FES']) {
    const step = (service === 'FER' ? freq : freq * 2) * 60
    for (let dir = 0; dir < 2; dir++) {
      let n = 0
      for (let t = hm(first); t <= hm(last); t += step) {
        const departures = patterns[dir].map((_, i) => t + i * hop * 60)
        const dwell = patterns[dir].map((_, i) => (i === 0 || i === patterns[dir].length - 1 ? 0 : 60))
        rows.push([`${id}-${service}-${dir}-${++n}`, service, null, null, dir, dir, null, departures, dwell, motorways])
      }
    }
  }
  rows.sort((a, b) => a[7][0] - b[7][0])
  totalTrips += rows.length
  routes.rows.push([id, 'COTRAL', short, long, 3, color, 'FFFFFF', id, rows.length, false])
  write(`routes/${id}.json`, {
    route: id,
    patterns,
    trips: { fields: ['id', 'service', 'headsign', 'short_name', 'direction', 'pattern', 'shape', 'departures', 'dwell', 'motorways'], rows },
  })
  for (const s of pattern) (stopRoutes[s] ??= []).push(id)
}

write('stops.json', {
  fields: ['id', 'code', 'name', 'lat', 'lon', 'location_type', 'parent'],
  rows: stops.map(([id, code, name, lat, lon]) => [id, code, name, lat, lon, 0, null]),
})
write('routes.json', routes)
write('services.json', {
  fields: ['id', 'days', 'start', 'end', 'added', 'removed'],
  rows: [
    ['FER', 63, 20261201, 20271231, null, [20261208, 20261225, 20261226, 20270101, 20270106]],
    ['FES', 64, 20261201, 20271231, [20261208, 20261225, 20261226, 20270101, 20270106], null],
  ],
})
write('stop_routes.json', stopRoutes)
write('meta.json', {
  schema_version: 1,
  data_version: 'sample-2',
  generated_at: '2026-12-07T00:00:00Z',
  source: { url: 'sample', sha256: '', bytes: 0 },
  feed_info: { publisher_name: 'Dati di esempio Bustard' },
  coverage: { start: 20261201, end: 20271231 },
  counts: { stops: stops.length, routes: lines.length, trips: totalTrips },
})
console.log(`sample-data: ${stops.length} fermate, ${lines.length} linee, ${totalTrips} corse`)
