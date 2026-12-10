// Cloudflare Worker: sorts a voice capture with Claude Haiku 5.5.
//
// POST /sort  { prompt }   Authorization: Bearer <Google access token>
//   → 200 { answer: { items, unplaced } }
//
// Only one person can use it: the Google token is checked with Google, and its
// account must match the ALLOWED_EMAIL secret. Without that check, anyone who
// found the URL could spend your Anthropic credit.
//
// Secrets (set with `npx wrangler secret put`): ANTHROPIC_API_KEY, ALLOWED_EMAIL.
// Plain setting (wrangler.toml): ALLOWED_ORIGINS.

import Anthropic from '@anthropic-ai/sdk'

const MODEL = 'claude-haiku-5-5'
// A dictated note plus your people and metrics lists is a few thousand characters;
// this cap just stops the worker being used for anything much bigger.
const MAX_PROMPT_CHARS = 40000

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || ''
    const allowed = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean)
    const cors = {
      'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : allowed[0] || '',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Vary': 'Origin',
    }
    const reply = (body, status = 200) => new Response(JSON.stringify(body), {
      status, headers: { ...cors, 'Content-Type': 'application/json' },
    })

    if (request.method === 'OPTIONS') return new Response(null, { headers: cors })
    if (new URL(request.url).pathname !== '/sort' || request.method !== 'POST') return reply({ error: 'Not found' }, 404)
    if (!allowed.includes(origin)) return reply({ error: 'This site is not allowed to use the worker.' }, 403)
    if (!env.ANTHROPIC_API_KEY || !env.ALLOWED_EMAIL) {
      return reply({ error: 'The worker is missing its ANTHROPIC_API_KEY or ALLOWED_EMAIL secret.' }, 500)
    }

    // Who is asking?
    const token = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
    if (!token) return reply({ error: 'Not signed in.' }, 401)
    const email = await googleEmail(token)
    if (!email) return reply({ error: 'Google sign-in could not be checked. Reconnect and try again.' }, 401)
    if (email.toLowerCase() !== env.ALLOWED_EMAIL.trim().toLowerCase()) {
      return reply({ error: 'This Google account is not allowed to use the worker.' }, 403)
    }

    let prompt
    try {
      ({ prompt } = await request.json())
    } catch {
      return reply({ error: 'Invalid request.' }, 400)
    }
    if (typeof prompt !== 'string' || !prompt.trim()) return reply({ error: 'Nothing to sort.' }, 400)
    if (prompt.length > MAX_PROMPT_CHARS) return reply({ error: 'This capture is too long to sort.' }, 413)

    const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY })
    try {
      const response = await client.messages.create({
        model: MODEL,
        max_tokens: 16000,
        // Sorting a note is a simple job: low effort keeps it quick and cheap.
        // No strict JSON schema: with eleven item shapes it grew too large for
        // the API ("compiled grammar is too large"). The prompt asks for plain
        // JSON instead, and the app checks every item before anything is saved.
        output_config: { effort: 'low' },
        messages: [{ role: 'user', content: prompt }],
      })

      if (response.stop_reason === 'refusal') {
        return reply({ error: 'Claude declined to sort this note.' }, 502)
      }
      if (response.stop_reason === 'max_tokens') {
        return reply({ error: "Claude's answer was cut off. Try a shorter capture." }, 502)
      }
      const text = response.content.filter(b => b.type === 'text').map(b => b.text).join('')
      const answer = parseAnswer(text)
      if (!answer) return reply({ error: "Claude's answer couldn't be read. Tap Retry." }, 502)
      return reply({ answer, usage: response.usage })
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError) {
        return reply({ error: "The worker's Anthropic API key was rejected. Check the ANTHROPIC_API_KEY secret." }, 500)
      }
      if (e instanceof Anthropic.PermissionDeniedError) {
        return reply({ error: 'Your Anthropic account cannot use this model. Check billing in the Anthropic Console.' }, 500)
      }
      if (e instanceof Anthropic.RateLimitError) {
        return reply({ error: 'Too many requests to Claude. Wait a minute and retry.' }, 429)
      }
      if (e instanceof Anthropic.APIError) {
        return reply({ error: `Claude error ${e.status ?? ''}: ${e.message}` }, 502)
      }
      return reply({ error: 'Could not reach Claude. Try again.' }, 502)
    }
  },
}

// Pulls the JSON object out of Claude's reply, allowing for ```json fences or a
// stray sentence around it. Returns { items, unplaced } or null.
function parseAnswer(text) {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start === -1 || end <= start) return null
  try {
    const raw = JSON.parse(text.slice(start, end + 1))
    return {
      items: Array.isArray(raw.items) ? raw.items.filter(i => i && typeof i === 'object') : [],
      unplaced: Array.isArray(raw.unplaced) ? raw.unplaced.map(String) : [],
    }
  } catch {
    return null
  }
}

// The email address of the Google account a token belongs to, or null.
// The app's token only has Sheets and Drive (app files) access, so this asks
// Drive's "about" endpoint, which works with that access.
async function googleEmail(token) {
  try {
    const res = await fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)', {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!res.ok) return null
    const data = await res.json()
    return data?.user?.emailAddress || null
  } catch {
    return null
  }
}
