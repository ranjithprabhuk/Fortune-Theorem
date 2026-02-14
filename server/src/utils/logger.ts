const level = process.env.LOG_LEVEL ?? 'info'
const levels = { debug: 0, info: 1, warn: 2, error: 3 } as const
const currentLevel = levels[level as keyof typeof levels] ?? 1

function fmt(lvl: string, msg: string) {
  return `${new Date().toISOString()} [${lvl.toUpperCase()}] ${msg}`
}

export const log = {
  debug: (msg: string) => {
    if (currentLevel <= 0) console.debug(fmt('debug', msg))
  },
  info: (msg: string) => {
    if (currentLevel <= 1) console.log(fmt('info', msg))
  },
  warn: (msg: string) => {
    if (currentLevel <= 2) console.warn(fmt('warn', msg))
  },
  error: (msg: string) => {
    if (currentLevel <= 3) console.error(fmt('error', msg))
  },
}
