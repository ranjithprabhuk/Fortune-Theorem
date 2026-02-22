/**
 * Python Bridge — subprocess management for ML scripts
 *
 * Spawns Python scripts via Bun.spawn(), passes JSON via stdin, reads JSON from stdout.
 * Same pattern as callClaude() in routes/ai.ts.
 */

import { log } from '../../utils/logger'
import path from 'path'

const ML_DIR = path.resolve(import.meta.dir, '../../../../ml')

export interface PythonResult<T = unknown> {
  success: boolean
  data?: T
  error?: string
}

/**
 * Run a Python script with JSON input and get JSON output.
 * @param script - Script filename (e.g., 'feature_engineer.py')
 * @param input  - Object to pass as JSON via stdin
 * @param timeoutMs - Max execution time (default 5 minutes)
 */
export async function runPython<T = unknown>(
  script: string,
  input: unknown,
  timeoutMs: number = 300_000
): Promise<PythonResult<T>> {
  const scriptPath = path.join(ML_DIR, script)
  const pythonPath = process.env.PYTHON_PATH || 'python3'

  log.info(`[ML] Running ${script} (timeout: ${timeoutMs / 1000}s)`)

  const inputJson = JSON.stringify(input)

  const proc = Bun.spawn([pythonPath, scriptPath], {
    stdout: 'pipe',
    stderr: 'pipe',
    stdin: new Blob([inputJson]),
  })

  // Timeout handling
  const timeoutPromise = new Promise<never>((_, reject) => {
    setTimeout(() => {
      try { proc.kill() } catch {}
      reject(new Error(`Python script ${script} timed out after ${timeoutMs / 1000}s`))
    }, timeoutMs)
  })

  try {
    const [stdout, stderr] = await Promise.race([
      Promise.all([
        new Response(proc.stdout).text(),
        new Response(proc.stderr).text(),
      ]),
      timeoutPromise.then(() => { throw new Error('timeout') }),
    ])

    const exitCode = await proc.exited

    if (exitCode !== 0) {
      const errDetail = stderr.trim() || stdout.trim()
      log.error(`[ML] ${script} exited with ${exitCode}: ${errDetail.slice(0, 500)}`)
      return { success: false, error: errDetail.slice(0, 500) }
    }

    // Parse JSON output
    const trimmed = stdout.trim()
    if (!trimmed) {
      return { success: false, error: 'Python script returned empty output' }
    }

    const data = JSON.parse(trimmed) as T
    log.info(`[ML] ${script} completed successfully`)
    return { success: true, data }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    log.error(`[ML] ${script} error: ${msg}`)
    return { success: false, error: msg }
  }
}

/**
 * Check if Python and required packages are available.
 */
export async function checkPythonEnvironment(): Promise<{
  available: boolean
  pythonVersion?: string
  missingPackages: string[]
}> {
  const pythonPath = process.env.PYTHON_PATH || 'python3'

  try {
    const versionProc = Bun.spawn([pythonPath, '--version'], { stdout: 'pipe', stderr: 'pipe' })
    const version = (await new Response(versionProc.stdout).text()).trim() ||
                    (await new Response(versionProc.stderr).text()).trim()
    await versionProc.exited

    // Check required packages
    const packages = ['pandas', 'numpy', 'sklearn', 'joblib']
    const missing: string[] = []

    for (const pkg of packages) {
      const checkProc = Bun.spawn([pythonPath, '-c', `import ${pkg}`], { stdout: 'pipe', stderr: 'pipe' })
      await new Response(checkProc.stderr).text()
      const code = await checkProc.exited
      if (code !== 0) missing.push(pkg === 'sklearn' ? 'scikit-learn' : pkg)
    }

    // Check xgboost (optional)
    const xgbProc = Bun.spawn([pythonPath, '-c', 'import xgboost'], { stdout: 'pipe', stderr: 'pipe' })
    await new Response(xgbProc.stderr).text()
    const xgbCode = await xgbProc.exited
    if (xgbCode !== 0) missing.push('xgboost (optional)')

    return { available: true, pythonVersion: version, missingPackages: missing }
  } catch {
    return { available: false, missingPackages: ['python3 not found'] }
  }
}
