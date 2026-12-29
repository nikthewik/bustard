/** Una tratta è salvata come "da>a", sia nei preferiti sia nelle ricerche recenti */
export const journeyId = (fromId: string, toId: string) => `${fromId}>${toId}`

export const journeyEnds = (journey: string) => journey.split('>')
