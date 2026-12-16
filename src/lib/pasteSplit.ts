// Paste-and-split: turns notes copied from OneNote (or any text) into minute
// items per agenda topic. Ported from PSA-MoM, with a keyword map for the
// installation company's agenda topics.
//
// - A short line that matches a topic (numbered, bold, ending in ':' or with
//   indented lines below it) starts a block for that topic.
// - Top-level lines in a block become items; indented lines are added to the
//   item above as its body.
// - "Actie:", "Beslissing:", "Risico:" or "Info:" at the start sets the item type.

import type { ItemType } from './meetings'

export type PasteTopic = { topic_no: number; name: string }
export type PasteBlock = { topicNo: number | null; head: string; lines: string[] }
export type PasteItem = { type: ItemType; title: string; body: string }

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

// Extra words per kind of topic, on top of the words in the topic's own name.
const TOPIC_KEYWORDS: [RegExp, string][] = [
  [/veiligheid/, 'veiligheid|safety|incident|ongeval|lmra|vca|werforganisatie'],
  [/planning|mijlpal|werkverdeling|bezetting/, 'planning|mijlpal|timing|bezetting|werkverdeling|voortgang'],
  [/levering|materiaal|aankoop/, 'levering|materiaal|bestelling|aankoop|leverancier|kabel|bord'],
  [/uitvoering|techni/, 'uitvoering|technisch|techniek|installatie|schema'],
  [/meerwerk|wijziging/, 'meerwerk|wijziging|bijkomend|extra werk'],
  [/keuring|oplevering|arei/, 'keuring|oplevering|arei|keurder|proces-verbaal'],
  [/budget|marge|cijfers/, 'budget|marge|kosten|omzet|orderboek|cijfers'],
  [/facturatie|betaling/, 'factur|betaling|vorderingsstaat|aanmaning'],
  [/risico/, 'risico|risk|knelpunt|probleem'],
  [/scope|contract/, 'scope|contract|bestek|lastenboek'],
  [/contact|communicatie/, 'contactperso|communicatie|telefoon|aanspreekpunt'],
  [/document|plannen|as-built/, 'document|plannen|as-built|schema|handleiding'],
  [/rondgang|opmerking/, 'rondgang|opmerking|werfbezoek'],
  [/openstaand|termijn/, 'openstaand|termijn|restpunt'],
  [/mededeling/, 'mededeling|nieuws|aankondiging'],
  [/personeel|verlof/, 'personeel|verlof|ziekte|afwezig|aanwerving'],
  [/voertuig|gereedschap/, 'voertuig|bestelwagen|gereedschap|materieel'],
  [/opleiding|attest/, 'opleiding|attest|ba4|ba5|vca|cursus'],
  [/offerte|aanvraag/, 'offerte|aanvraag|prijsvraag'],
  [/investering/, 'investering|aankoop'],
  [/project/, 'project|werf'],
  [/onderhoud|periodiek/, 'onderhoud|periodiek|contract'],
  [/service|klacht/, 'service|klacht|storing|interventie'],
  [/varia/, 'varia|diversen|rondvraag|overige|aob'],
]

function matchersFor(topics: PasteTopic[]) {
  return topics.map((t) => {
    const name = fold(t.name)
    const parts: string[] = []
    for (const [re, kw] of TOPIC_KEYWORDS) if (re.test(name)) parts.push(kw)
    for (const w of name.split(/[^a-z0-9]+/)) if (w.length >= 4) parts.push(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    return { topicNo: t.topic_no, kw: new RegExp(parts.join('|') || '^$', 'i') }
  })
}

const BULLET = /^([•◦▪▫●○■□‣·*\-–—])\s+(.*)$/
const indentOf = (l: string) => (l.match(/^\s*/)?.[0] ?? '').replace(/\t/g, '  ').length

function detectHeading(raw: string, next: string | undefined, matchers: ReturnType<typeof matchersFor>) {
  let s = raw.trim()
  if (!s) return null
  const indent = indentOf(raw)
  const bold = /^\*\*.+\*\*:?$/.test(s) || /^#{1,6}\s/.test(s)
  const numbered = /^\d{1,2}[.)]\s+\S/.test(s)
  const nextIsChild = !!next && (indentOf(next) > indent || BULLET.test(next.trim()))
  let bulleted = false
  const bm = s.match(BULLET)
  if (bm && !bold) {
    if (!(next && indentOf(next) > indent)) return null
    bulleted = true
    s = bm[2]
  }
  s = s.replace(/^#{1,6}\s*/, '').replace(/\*\*/g, '').replace(/^\d{1,2}[.)]?\s+/, '')
  let head = s
  let rest = ''
  const colon = s.indexOf(':')
  if (colon > 0) {
    head = s.slice(0, colon)
    rest = s.slice(colon + 1).trim()
  }
  head = head.trim()
  if (!head || head.length > 60) return null
  if (/^(actie|action|ap|todo|beslissing|besluit|decision|risico|risk|info|nb)$/i.test(head)) return null
  const words = head.split(/\s+/).length
  if (words > (bulleted ? 5 : 8)) return null
  let best: number | null = null
  let pos = Infinity
  for (const m of matchers) {
    const hit = fold(head).match(m.kw)
    if (hit && hit.index! < pos) {
      pos = hit.index!
      best = m.topicNo
    }
  }
  if (best === null) return null
  const strong = bold || numbered || colon > 0 || bulleted
  if (!strong && !(nextIsChild || (/^[A-ZÀ-Ý]/.test(head) && words <= 6))) return null
  return { topicNo: best, rest }
}

function normaliseBody(raw: string) {
  const l = raw.replace(/\t/g, '  ').replace(/\s+$/, '')
  const m = l.match(/^(\s*)([•◦▪▫●○■□‣·*–—-])\s+(.*)$/)
  if (m) return '  '.repeat(Math.min(3, Math.floor(m[1].length / 2))) + '- ' + m[3]
  if (/^\s{2,}\S/.test(l) && !/^\s*(-|\d+[.)])\s/.test(l)) return '- ' + l.trim()
  return l
}

export function splitBlocks(text: string, topics: PasteTopic[]): PasteBlock[] {
  const matchers = matchersFor(topics)
  const blocks: PasteBlock[] = []
  let cur: PasteBlock | null = null
  const lines = text.replace(/\r/g, '').split('\n').filter((x) => x.trim())
  lines.forEach((raw, i) => {
    const hd = detectHeading(raw, lines[i + 1], matchers)
    if (hd) {
      cur = { topicNo: hd.topicNo, head: raw.trim(), lines: [] }
      blocks.push(cur)
      if (hd.rest) cur.lines.push('- ' + hd.rest)
      return
    }
    if (!cur) {
      cur = { topicNo: null, head: '', lines: [] }
      blocks.push(cur)
    }
    cur.lines.push(normaliseBody(raw))
  })
  return blocks.filter((b) => b.lines.length)
}

const TYPE_PREFIX: [RegExp, ItemType][] = [
  [/^(actie|action|ap|todo|to do)\s*[:\-–]\s*/i, 'action'],
  [/^(beslissing|besluit|beslist|decision)\s*[:\-–]\s*/i, 'decision'],
  [/^(risico|risk)\s*[:\-–]\s*/i, 'risk'],
  [/^(info|nb|ter info)\s*[:\-–]\s*/i, 'info'],
]

export function blockItems(lines: string[]): PasteItem[] {
  const items: PasteItem[] = []
  for (const l of lines) {
    const top = !/^\s/.test(l)
    const text = l.replace(/^\s*-\s+/, '').trim()
    if (top || !items.length) {
      let type: ItemType = 'info'
      let title = text
      for (const [re, t] of TYPE_PREFIX) {
        if (re.test(title)) {
          type = t
          title = title.replace(re, '')
          break
        }
      }
      items.push({ type, title, body: '' })
    } else {
      const last = items[items.length - 1]
      last.body = (last.body ? last.body + '\n' : '') + l.replace(/^\s{2}/, '')
    }
  }
  return items.filter((x) => x.title.trim())
}
