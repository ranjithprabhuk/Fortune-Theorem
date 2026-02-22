import { log } from '../../utils/logger'

/**
 * Call Claude CLI (--print mode) with a system prompt and user prompt.
 * Returns raw text response, stripped of any markdown code fences.
 */
export async function callClaude(systemPrompt: string, userPrompt: string): Promise<string> {
  const cliPath = process.env.CLAUDE_CLI_PATH || `${process.env.HOME}/.local/bin/claude`

  const file = Bun.file(cliPath)
  if (!(await file.exists())) {
    log.error(`[AI] Claude CLI not found at: ${cliPath}`)
    throw new Error(`Claude CLI not found at "${cliPath}". Set CLAUDE_CLI_PATH in .env to the correct path.`)
  }

  log.info(`[AI] Spawning Claude CLI: ${cliPath}`)

  // Strip CLAUDECODE env vars to avoid "nested session" error when running inside Claude Code
  const cleanEnv: Record<string, string | undefined> = { ...process.env, TERM: 'dumb' }
  for (const key of Object.keys(cleanEnv)) {
    if (key.startsWith('CLAUDECODE')) delete cleanEnv[key]
  }

  const proc = Bun.spawn([cliPath, '--print', '--system-prompt', systemPrompt], {
    stdout: 'pipe',
    stderr: 'pipe',
    stdin: new Blob([userPrompt]),
    env: cleanEnv,
  })

  const [stdout, stderr] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
  ])

  const exitCode = await proc.exited

  if (exitCode !== 0) {
    const errDetail = stderr.trim() || stdout.trim()
    log.error(`[AI] Claude CLI exited with ${exitCode}: ${errDetail.slice(0, 500)}`)
    throw new Error(`Claude CLI failed (exit ${exitCode}): ${errDetail.slice(0, 200)}`)
  }

  // Strip markdown code fences if present
  let result = stdout.trim()
  if (result.startsWith('```')) {
    result = result.replace(/^```(?:javascript|js|json|markdown|md)?\n?/, '').replace(/\n?```$/, '')
  }

  return result
}

/**
 * Call Claude CLI in streaming mode — returns an async iterator of text chunks.
 * Used for real-time streaming of analysis results to the frontend via SSE.
 */
export async function callClaudeStream(systemPrompt: string, userPrompt: string): Promise<ReadableStream<string>> {
  const cliPath = process.env.CLAUDE_CLI_PATH || `${process.env.HOME}/.local/bin/claude`

  const file = Bun.file(cliPath)
  if (!(await file.exists())) {
    throw new Error(`Claude CLI not found at "${cliPath}". Set CLAUDE_CLI_PATH in .env.`)
  }

  const cleanEnv: Record<string, string | undefined> = { ...process.env, TERM: 'dumb' }
  for (const key of Object.keys(cleanEnv)) {
    if (key.startsWith('CLAUDECODE')) delete cleanEnv[key]
  }

  const proc = Bun.spawn([cliPath, '--print', '--system-prompt', systemPrompt], {
    stdout: 'pipe',
    stderr: 'pipe',
    stdin: new Blob([userPrompt]),
    env: cleanEnv,
  })

  const decoder = new TextDecoder()

  return new ReadableStream<string>({
    async start(controller) {
      const reader = proc.stdout.getReader()
      try {
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          controller.enqueue(decoder.decode(value, { stream: true }))
        }
        controller.close()
      } catch (err) {
        controller.error(err)
      }
    },
  })
}
