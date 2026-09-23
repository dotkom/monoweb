const MAZEMAP_ORIGIN = "https://use.mazemap.com"

export const getMapLocation = (url: string | null) => {
  if (url === null || !URL.canParse(url)) {
    return null
  }

  const location = new URL(url)

  if (location.protocol !== "https:" && location.protocol !== "http:") {
    return null
  }

  const isMazeMap = location.origin === MAZEMAP_ORIGIN && location.pathname === "/"

  if (!isMazeMap) {
    return { directionsUrl: location.href, isMazeMap, room: null }
  }

  const parameters = new URLSearchParams(location.search)
  const hashParameters = new URLSearchParams(location.hash.slice(1))

  for (const [key, value] of hashParameters) {
    parameters.set(key, value)
  }

  const poiId = parameters.get("sharepoi") ?? parameters.get("dest")
  const poiType = parameters.get("sharepoitype") ?? parameters.get("desttype")

  if (poiType !== "poi" || poiId === null || !/^\d+$/.test(poiId)) {
    return { directionsUrl: location.href, isMazeMap, room: null }
  }

  const campus = parameters.get("campusid")
  const campusId = campus !== null && /^\d+$/.test(campus) ? Number(campus) : null

  return {
    directionsUrl: `${MAZEMAP_ORIGIN}/?desttype=poi&dest=${poiId}`,
    isMazeMap,
    room: {
      poiId,
      campusId,
    },
  }
}
