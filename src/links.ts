/** Indirizzi delle pagine: gli id possono contenere caratteri riservati */
const id = encodeURIComponent

export const stopUrl = (stopId: string) => `/fermata/${id(stopId)}`

export const mapUrl = (stopId: string) => `/mappa?fermata=${id(stopId)}`

export const searchUrl = (fromId: string, toId: string) => `/cerca?da=${id(fromId)}&a=${id(toId)}`

/** `alightId` è la fermata in cui scendere, se è nota */
export function tripUrl(routeId: string, tripId: string, boardId: string, alightId?: string) {
  const url = `/corsa/${id(routeId)}/${id(tripId)}?da=${id(boardId)}`
  return alightId ? `${url}&a=${id(alightId)}` : url
}
