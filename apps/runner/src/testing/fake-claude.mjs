// Dublê do binário `claude` para os specs. Roda com `node fake-claude.mjs ...`.
// `--auth=<modo>` simula `claude auth status --json`; fora isso o prompt (`-p`)
// escolhe o cenário do stream.
const args = process.argv.slice(2)
const out = (value) => process.stdout.write(`${JSON.stringify(value)}\n`)

const init = { type: 'system', subtype: 'init', session_id: 's1', model: 'm1' }
const delta = (text) => ({
  type: 'stream_event',
  event: { type: 'content_block_delta', delta: { type: 'text_delta', text } },
})
const result = {
  type: 'result',
  subtype: 'success',
  is_error: false,
  result: 'olá',
  session_id: 's1',
  total_cost_usd: 0.01,
  usage: { input_tokens: 1, output_tokens: 2 },
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

if (args[0]?.startsWith('--auth=')) {
  const mode = args[0].slice('--auth='.length)
  if (args.slice(1).join(' ') !== 'auth status --json') process.exit(2)
  if (mode === 'in') out({ loggedIn: true })
  else if (mode === 'env-clean')
    out({
      loggedIn: !(
        'ANTHROPIC_API_KEY' in process.env ||
        'ANTHROPIC_AUTH_TOKEN' in process.env ||
        'CLAUDE_CODE_OAUTH_TOKEN' in process.env ||
        'DATABASE_URL' in process.env
      ),
    })
  else if (mode === 'out') out({ loggedIn: false })
  else if (mode === 'out-exit1') {
    out({ loggedIn: false })
    process.exit(1)
  } else if (mode === 'missing-field') out({ authMethod: 'none' })
  else process.stdout.write('isto não é json')
  process.exit(0)
}

const scenario = args[args.indexOf('-p') + 1]

if (scenario === 'text') {
  out(init)
  out(delta('Olá, '))
  await sleep(20)
  out(delta('mundo'))
  await sleep(20)
  out(result)
} else if (scenario === 'echo-args') {
  out(delta(JSON.stringify(args)))
  out(result)
} else if (scenario === 'echo-mcp-timeout') {
  out(delta(process.env.MCP_TOOL_TIMEOUT ?? 'none'))
  out(result)
} else if (scenario === 'split-utf8') {
  const bytes = Buffer.from(`${JSON.stringify(delta('á😀'))}\n`)
  // corta no meio dos caracteres multibyte (á = 2 bytes, 😀 = 4 bytes)
  const at = bytes.indexOf(0xc3) + 1
  process.stdout.write(bytes.subarray(0, at))
  await sleep(30)
  const emoji = bytes.indexOf(0xf0) + 2
  process.stdout.write(bytes.subarray(at, emoji))
  await sleep(30)
  process.stdout.write(bytes.subarray(emoji))
  out(result)
} else if (scenario === 'echo-env') {
  out(
    delta(
      JSON.stringify({
        key: 'ANTHROPIC_API_KEY' in process.env,
        token: 'ANTHROPIC_AUTH_TOKEN' in process.env,
        oauth: 'CLAUDE_CODE_OAUTH_TOKEN' in process.env,
        baseUrl: 'ANTHROPIC_BASE_URL' in process.env,
        headers: 'ANTHROPIC_CUSTOM_HEADERS' in process.env,
        bedrock: 'CLAUDE_CODE_USE_BEDROCK' in process.env,
        vertex: 'CLAUDE_CODE_USE_VERTEX' in process.env,
        database: 'DATABASE_URL' in process.env,
        path: 'PATH' in process.env,
        home: 'HOME' in process.env,
      }),
    ),
  )
  out(result)
} else if (scenario === 'fail') {
  // sem `process.exit`: no macOS o pipe é assíncrono e o exit descarta o que está na fila
  process.stderr.write('  boom: sem rede \n')
  process.exitCode = 3
} else if (scenario === 'fail-huge-stderr') {
  // 200 KB de stderr em vários pedaços; só o fim importa. O Node sai sozinho depois de esvaziar
  // o pipe (um `process.exit` descartaria o que ainda está na fila)
  for (let i = 0; i < 50; i++) process.stderr.write('x'.repeat(4096))
  process.stderr.write('FIM')
  process.exitCode = 3
} else if (scenario === 'fail-silent') {
  process.exit(4)
} else if (scenario === 'fail-after-result') {
  out(result)
  process.exit(1)
} else if (scenario === 'hang' || scenario === 'hang-ignore-term') {
  if (scenario === 'hang-ignore-term') process.on('SIGTERM', () => {})
  // o session_id do init carrega o pid para os specs conferirem se o filho morreu
  out({ ...init, session_id: String(process.pid) })
  setInterval(() => {}, 1000)
}
