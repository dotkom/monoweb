import { format } from "date-fns"
import { nb } from "date-fns/locale"

export const OSLO_TIME_ZONE = "Europe/Oslo"

export function formatNorwegianDate(date: Date, pattern: string) {
  return format(date, pattern, { locale: nb })
}
