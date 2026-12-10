// Journaling in a voice capture. Say a cue word ("Journal", "Journal entry" or
// "Dear diary") at the start of a sentence, and everything after it is saved as
// a journal entry in your own words. The AI still reads it, to pull out any
// to-dos or people details, but doesn't write the entry itself.

const CUE_RE = /(^|[.!?\n]\s*|,\s*(?:and\s+)?(?:now\s+)?)(journal entry|journal|dear diary)\b\s*[,.:;!-]*\s*/i

// Returns { cue, journal }: the words used as the cue and the text after it,
// or { cue: '', journal: '' } when there's no cue.
export function splitJournal(transcript) {
  const text = String(transcript || '')
  const m = CUE_RE.exec(text)
  if (!m) return { cue: '', journal: '' }
  const journal = cleanSpeech(text.slice(m.index + m[0].length))
  if (!journal) return { cue: '', journal: '' }
  return { cue: m[2], journal }
}

// Takes out "um", "uh" and similar fillers; changes nothing else.
export function cleanSpeech(text) {
  return String(text || '')
    .replace(/(^|[\s,])(?:u+m+|u+h+|uhm+|e+r+m+|h+m+|m{2,}h*)(?=[\s,.!?]|$)[,]?/gi, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([,.!?])/g, '$1')
    .replace(/^[\s,]+/, '')
    .replace(/,{2,}/g, ',')
    .trim()
    .replace(/^./, c => c.toUpperCase())
}
