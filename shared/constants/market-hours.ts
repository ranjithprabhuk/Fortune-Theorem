/** IST market hours */
export const MARKET_HOURS = {
  preOpen: { start: '09:00', end: '09:08' },
  open: { start: '09:15', end: '15:30' },
  postClose: { start: '15:40', end: '16:00' },
} as const

/** NSE holidays for 2026 (update annually) */
export const NSE_HOLIDAYS_2026 = [
  '2026-01-26', // Republic Day
  '2026-02-17', // Maha Shivaratri
  '2026-03-10', // Holi
  '2026-03-17', // Id-Ul-Fitr
  '2026-03-30', // Ram Navami
  '2026-04-02', // Mahavir Jayanti
  '2026-04-03', // Good Friday
  '2026-04-14', // Dr. Ambedkar Jayanti
  '2026-05-01', // Maharashtra Day
  '2026-05-24', // Id-Ul-Adha
  '2026-06-23', // Muharram
  '2026-08-15', // Independence Day
  '2026-08-22', // Milad-Un-Nabi
  '2026-10-02', // Mahatma Gandhi Jayanti
  '2026-10-20', // Dussehra
  '2026-10-21', // Dussehra (2nd day)
  '2026-11-09', // Diwali
  '2026-11-10', // Diwali Balipratipada
  '2026-11-30', // Guru Nanak Jayanti
  '2026-12-25', // Christmas
]
