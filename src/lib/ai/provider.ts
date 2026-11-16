import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import ZAI from 'z-ai-web-dev-sdk'
import type { ChatMessage } from 'z-ai-web-dev-sdk'

/**
 * Bridge between the Vercel AI SDK and the z-ai service.
 *
 * The AI SDK speaks the OpenAI wire format; `zaiFetch` intercepts requests
 * aimed at the local placeholder base URL, translates them into
 * `z-ai-web-dev-sdk` chat calls (server-side only), and returns a standard
 * OpenAI-shaped JSON response. Non-streaming only — triage and extraction
 * are short, structured generations and never need token streaming.
 *
 * Fallback behavior: any failure inside the bridge resolves to a JSON error
 * Response (HTTP 502), so callers see a clean error instead of a hanging
 * request. Higher layers (triage, extraction) degrade gracefully.
 */

type OpenAIMessage = { role: string; content: unknown }

/** Collapse OpenAI-style content (string or text parts) to a plain string. */
function contentToText(content: unknown): string {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content
      .map((part) =>
        part && typeof part === 'object' && 'text' in part && typeof part.text === 'string'
          ? part.text
          : ''
      )
      .filter(Boolean)
      .join('\n')
  }
  return ''
}

/** Map OpenAI wire messages to the SDK's ChatMessage shape. */
function toSdkMessages(messages: OpenAIMessage[]): ChatMessage[] {
  const mapped: ChatMessage[] = []
  for (const m of messages) {
    const text = contentToText(m.content)
    if (!text.trim()) continue
    // The z-ai chat endpoint in this deployment expects the leading
    // instruction as an 'assistant' message (see src/lib/extract.ts for the
    // proven convention). Map system/developer roles onto it.
    const role: ChatMessage['role'] = m.role === 'user' ? 'user' : 'assistant'
    mapped.push({ role, content: text })
  }
  if (mapped.length === 0) mapped.push({ role: 'user', content: '' })
  return mapped
}

function errorResponse(status: number, message: string): Response {
  return Response.json({ error: { message, type: 'zai_bridge_error' } }, { status })
}

/**
 * Custom fetch: parse the OpenAI-shaped request body, call the z-ai SDK,
 * return an OpenAI-shaped response. Never throws — always resolves.
 */
export async function zaiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  try {
    let raw = ''
    if (typeof init?.body === 'string') {
      raw = init.body
    } else {
      raw = await new Request(input, init).text()
    }
    const body = JSON.parse(raw) as {
      stream?: boolean
      model?: string
      messages?: OpenAIMessage[]
    }

    if (body.stream) {
      // Streaming is intentionally unsupported by this bridge.
      return errorResponse(400, 'z-ai bridge supports non-streaming requests only')
    }

    const zai = await ZAI.create()
    const completion = await zai.chat.completions.create({
      messages: toSdkMessages(body.messages ?? []),
      thinking: { type: 'disabled' },
    })
    const content: string = completion.choices[0]?.message?.content ?? ''

    return Response.json({
      id: `zai-${Date.now()}`,
      object: 'chat.completion',
      created: Math.floor(Date.now() / 1000),
      model: body.model ?? 'z-ai',
      choices: [
        {
          index: 0,
          message: { role: 'assistant', content },
          finish_reason: 'stop',
        },
      ],
    })
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    console.error('[nexora:ai-bridge]', message)
    return errorResponse(502, message)
  }
}

/** The one shared model handle every server-side AI helper talks through. */
export function zaiModel() {
  const provider = createOpenAICompatible({
    name: 'z-ai',
    baseURL: 'https://zai.local/v1', // placeholder — requests never leave zaiFetch
    apiKey: 'local',
    fetch: zaiFetch,
  })
  return provider.chatModel('nexora-agent')
}
