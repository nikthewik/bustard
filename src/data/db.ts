import Dexie, { type EntityTable } from 'dexie'
import type { Favorite, MetaRow, RecentSearch, Route, RouteData, Service, Stop, StopRoutes } from './types'

class BustardDB extends Dexie {
  stops!: EntityTable<Stop, 'id'>
  routes!: EntityTable<Route, 'id'>
  services!: EntityTable<Service, 'id'>
  stop_routes!: EntityTable<StopRoutes, 'stop_id'>
  route_data!: EntityTable<RouteData, 'route_id'>
  /** Orari in arrivo: diventano route_data solo a scaricamento completato */
  route_data_next!: EntityTable<RouteData, 'route_id'>
  meta!: EntityTable<MetaRow, 'key'>
  favorites!: EntityTable<Favorite, 'id'>
  recent_searches!: EntityTable<RecentSearch, 'id'>

  constructor() {
    super('bustard')
    this.version(1).stores({
      stops: 'id, name, code',
      routes: 'id, short_name',
      services: 'id',
      stop_routes: 'stop_id',
      route_data: 'route_id',
      meta: 'key',
      favorites: 'id, kind, created_at',
    })
    this.version(2).stores({ route_data_next: 'route_id' })
    this.version(3).stores({ recent_searches: 'id, used_at' })
  }
}

export const db = new BustardDB()

/** Tabelle con gli orari di tutte le reti (preferiti e ricerche recenti non vengono toccati dagli aggiornamenti) */
export const datasetTables = () => [db.stops, db.routes, db.services, db.stop_routes, db.route_data]
