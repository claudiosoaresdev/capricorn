import { describe, expect, it } from 'vitest'

import { createClaudeStreamParser } from './claude-stream'

const line = (value: unknown) => `${JSON.stringify(value)}\n`

describe('createClaudeStreamParser', () => {
  it('parses a line split across two chunks', () => {
    const parser = createClaudeStreamParser()
    expect(
      parser.push(
        '{"type":"stream_event","event":{"type":"content_block_delta","delta":{"type":"text_delta","text":"Ol',
      ),
    ).toEqual([])
    expect(parser.push('á"}}}\n')).toEqual([
      { kind: 'text-delta', text: 'Olá' },
    ])
  })

  it('maps result success', () => {
    const parser = createClaudeStreamParser()
    expect(
      parser.push(
        '{"type":"result","subtype":"success","is_error":false,"result":"ok","session_id":"s1","total_cost_usd":0.012,"usage":{"input_tokens":10,"output_tokens":5}}\n',
      ),
    ).toEqual([
      {
        kind: 'result',
        ok: true,
        text: 'ok',
        sessionId: 's1',
        costUsd: 0.012,
        inputTokens: 10,
        outputTokens: 5,
      },
    ])
  })

  it('maps result failure and applies defaults for missing fields', () => {
    const parser = createClaudeStreamParser()
    expect(
      parser.push(line({ type: 'result', subtype: 'error_during_execution' })),
    ).toEqual([
      {
        kind: 'result',
        ok: false,
        text: '',
        sessionId: '',
        costUsd: 0,
        inputTokens: 0,
        outputTokens: 0,
      },
    ])
    expect(
      parser.push(
        line({
          type: 'result',
          subtype: 'success',
          is_error: true,
          result: 'x',
        }),
      ),
    ).toMatchObject([{ kind: 'result', ok: false, text: 'x' }])
  })

  it('maps init, tool_use and tool_result', () => {
    const parser = createClaudeStreamParser()
    const events = parser.push(
      line({ type: 'system', subtype: 'init', session_id: 's1', model: 'm1' }) +
        line({
          type: 'assistant',
          message: {
            content: [
              { type: 'text', text: 'ignorado' },
              {
                type: 'tool_use',
                id: 't1',
                name: 'Read',
                input: { file_path: 'a' },
              },
            ],
          },
        }) +
        line({
          type: 'user',
          message: {
            content: [
              { type: 'tool_result', tool_use_id: 't1', content: 'x' },
              { type: 'tool_result', tool_use_id: 't2', is_error: true },
            ],
          },
        }),
    )
    expect(events).toEqual([
      { kind: 'init', sessionId: 's1', model: 'm1' },
      { kind: 'tool-use', id: 't1', name: 'Read', input: { file_path: 'a' } },
      { kind: 'tool-result', toolUseId: 't1', isError: false },
      { kind: 'tool-result', toolUseId: 't2', isError: true },
    ])
  })

  it('ignores garbage and unknown types', () => {
    const parser = createClaudeStreamParser()
    const input =
      'não é json\n' +
      '\n' +
      '42\n' +
      'null\n' +
      line({ type: 'rate_limit_event' }) +
      line({ type: 'system', subtype: 'hook_started' }) +
      line({ type: 'system', subtype: 'init' }) +
      line({ type: 'stream_event', event: { type: 'message_start' } }) +
      line({ type: 'stream_event' }) +
      line({
        type: 'stream_event',
        event: {
          type: 'content_block_delta',
          delta: { type: 'input_json_delta' },
        },
      }) +
      line({
        type: 'stream_event',
        event: {
          type: 'content_block_delta',
          delta: { type: 'text_delta', text: 1 },
        },
      }) +
      line({ type: 'assistant', message: { content: 'texto' } }) +
      line({ type: 'assistant' }) +
      line({
        type: 'assistant',
        message: { content: [null, { type: 'text' }] },
      }) +
      line({
        type: 'assistant',
        message: { content: [{ type: 'tool_use', id: 1 }] },
      }) +
      line({ type: 'user', message: { content: 'texto' } }) +
      line({ type: 'user', message: { content: [{ type: 'tool_result' }] } })
    expect(parser.push(input)).toEqual([])
  })

  it('end() flushes a final line without newline', () => {
    const parser = createClaudeStreamParser()
    expect(
      parser.push(
        '{"type":"stream_event","event":{"type":"content_block_delta","delta":{"type":"text_delta","text":"fim"}}}',
      ),
    ).toEqual([])
    expect(parser.end()).toEqual([{ kind: 'text-delta', text: 'fim' }])
    expect(parser.end()).toEqual([])
  })

  it('handles CRLF line endings', () => {
    const parser = createClaudeStreamParser()
    expect(
      parser.push(
        '{"type":"system","subtype":"init","session_id":"s","model":"m"}\r\n',
      ),
    ).toEqual([{ kind: 'init', sessionId: 's', model: 'm' }])
  })
})
