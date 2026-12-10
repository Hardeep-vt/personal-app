// The two ways a transcript gets sorted.
//
// Claude: the app posts the prompt to the capture-sort Cloudflare Worker with your
// Google access token. The worker checks the token belongs to you, then asks
// Claude Haiku 5.5 and returns its answer. The Anthropic key never reaches the phone.
//
// Apple: web apps can't use Apple's on-device model directly, so the app opens an
// iPhone Shortcut with the prompt as its input. The Shortcut runs the model and
// copies the answer; you come back and paste it in.

import { CAPTURE_WORKER_URL, APPLE_SHORTCUT_NAME } from '../config'
import { getStoredToken, notifyAuthLost } from './googleAuth'

export const claudeConfigured = () => !!CAPTURE_WORKER_URL

// Returns the raw answer object ({ items, unplaced }).
export async function sortWithClaude(prompt) {
  if (!CAPTURE_WORKER_URL) throw new Error("Claude isn't set up yet. See the setup guide.")
  const token = getStoredToken()
  if (!token) {
    notifyAuthLost()
    throw new Error('Your session expired. Tap reconnect to continue.')
  }
  const res = await fetch(`${CAPTURE_WORKER_URL.replace(/\/$/, '')}/sort`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ prompt }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `Claude request failed (HTTP ${res.status})`)
  return data.answer
}

// Leaves the app for the Shortcuts app. The page may be suspended or reloaded
// while you're away, so callers must have saved their state first.
export function openAppleShortcut(prompt) {
  const url = `shortcuts://run-shortcut?name=${encodeURIComponent(APPLE_SHORTCUT_NAME)}`
    + `&input=text&text=${encodeURIComponent(prompt)}`
  window.location.href = url
}

// Reads the Shortcut's answer from the clipboard. Must run inside a tap: iOS then
// shows its small "Paste" button to confirm.
export async function readAppleAnswerFromClipboard() {
  if (!navigator.clipboard?.readText) throw new Error("This browser can't read the clipboard. Paste the answer into the box instead.")
  return navigator.clipboard.readText()
}
