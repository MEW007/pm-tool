// Shared types, Dutch labels and small helpers for series, meetings and minutes.

export type ItemType = 'info' | 'action' | 'decision' | 'risk'
export type Attendance = 'present' | 'excused' | 'absent' | 'distribution'
export type MeetingStatus = 'draft' | 'issued'

export const ITEM_LABEL: Record<ItemType, string> = {
  info: 'Info',
  action: 'Actie',
  decision: 'Beslissing',
  risk: 'Risico',
}

// Keyboard shortcuts in the minutes editor (same order as PSA-MoM: Actie, Beslissing, Info; then Risico).
export const ITEM_SHORTCUT: Record<string, ItemType> = { '1': 'action', '2': 'decision', '3': 'info', '4': 'risk' }

export const ATTENDANCE_LABEL: Record<Attendance, string> = {
  present: 'Aanwezig',
  excused: 'Verontschuldigd',
  absent: 'Afwezig',
  distribution: 'Enkel verdeling',
}

export const STATUS_LABEL: Record<MeetingStatus, string> = {
  draft: 'Concept',
  issued: 'Uitgegeven',
}

export const ACTION_STATUS_LABEL: Record<string, string> = {
  open: 'Open',
  in_progress: 'In uitvoering',
  done: 'Afgerond',
  cancelled: 'Geannuleerd',
}

export const PRIORITY_LABEL: Record<string, string> = { high: 'Hoog', medium: 'Midden', low: 'Laag' }

export type Series = {
  id: string
  project_id: string
  code: string
  subject: string
  default_location: string | null
  is_active: boolean
  meeting_type_id: string | null
}

export type Meeting = {
  id: string
  series_id: string
  number: number
  meeting_date: string
  start_time: string | null
  end_time: string | null
  location: string | null
  status: MeetingStatus
  issued_at: string | null
}

export type Topic = { series_id: string; topic_no: number; name: string; sort: number; is_active: boolean }

export type Item = {
  id: string
  meeting_id: string
  item_no: number
  ref: string
  type: ItemType
  title: string
  body: string | null
  topic_no: number | null
  related_action_id: string | null
}

export type Member = {
  id: string
  name: string
  company: string | null
  role: string | null
  is_active: boolean
  profile_id: string | null
}

export type ActionRow = {
  id: string
  origin_item_id: string
  ref: string
  title: string
  owner_member_id: string | null
  due_date: string | null
  priority: 'high' | 'medium' | 'low'
  status: string
}

/** 2026-12-16 -> 16/12/2026 */
export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return ''
  const [y, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}

export const today = () => new Date().toISOString().slice(0, 10)

/** "WV-03" */
export const meetingLabel = (code: string, number: number) => `${code}-${String(number).padStart(2, '0')}`

/** Maps database messages of migration 008 (and RLS) to Dutch. */
export function minutesError(message: string): string {
  if (message.includes('no attendee is marked present')) return 'Duid minstens één aanwezige aan voor je de notulen uitgeeft.'
  const m = message.match(/actions without owner or due date: (.*)$/)
  if (m) return `Elke actie heeft een eigenaar en een deadline nodig voor je uitgeeft. Nog aan te vullen: ${m[1]}.`
  if (message.includes('already has follow-up and cannot change type'))
    return 'Deze actie of dit risico heeft al opvolging; het type kan niet meer veranderen.'
  if (message.includes('already has follow-up and cannot be deleted'))
    return 'Dit punt heeft al opvolging (actie of risico) en kan niet meer verwijderd worden.'
  if (message.includes('risk register is switched off')) return 'Het risicoregister staat uit voor dit project (Instellingen).'
  if (message.includes('does not exist in this meeting')) return 'Dit agendapunt bestaat niet in deze reeks.'
  if (message.includes('row-level security')) return 'Je hebt geen rechten voor deze actie (of de notulen zijn al uitgegeven).'
  if (message.includes('meeting_series_project_id_code_key')) return 'Deze code bestaat al in dit project.'
  if (message.includes('Moving the due date requires a reason')) return 'Geef een reden om de deadline te verschuiven.'
  if (message.includes('Closing an action requires a comment')) return 'Geef de afsluitende actie of beslissing op.'
  if (message.includes('Reopening an action requires a comment')) return 'Geef een reden om de actie te heropenen.'
  if (message.includes('already closed; reopen it first')) return 'Deze actie is al afgesloten; heropen ze eerst.'
  if (message.includes('Follow-up can only be recorded in a draft meeting'))
    return 'Opvolging kan enkel in een vergadering die nog in concept staat.'
  if (message.includes('The meeting belongs to another project')) return 'Deze vergadering hoort bij een ander project.'
  if (message.includes('status through a follow-up update')) return 'Wijzig de status via "Opvolgen".'
  if (message.includes('agreed in issued minutes'))
    return 'Deze deadline werd afgesproken in uitgegeven notulen; verschuif ze via "Opvolgen" met een reden.'
  if (message.includes('related action belongs to another project')) return 'Die actie hoort bij een ander project.'
  return message
}

export type ActionUpdate = {
  id: string
  action_id: string
  meeting_id: string | null
  comment: string | null
  status_before: string | null
  status_after: string
  due_before: string | null
  due_after: string | null
  created_at: string
}

export const OPEN_STATUSES = ['open', 'in_progress']
export const isOpenStatus = (s: string) => OPEN_STATUSES.includes(s)
export const isOverdue = (a: { status: string; due_date: string | null }) =>
  isOpenStatus(a.status) && !!a.due_date && a.due_date < today()

/** One line describing what an update changed, e.g. "Open → In uitvoering · deadline 15/01/2027 → 29/01/2027". */
export function describeUpdate(u: Pick<ActionUpdate, 'status_before' | 'status_after' | 'due_before' | 'due_after'>): string {
  const parts: string[] = []
  if (u.status_before !== u.status_after)
    parts.push(`${ACTION_STATUS_LABEL[u.status_before ?? ''] ?? u.status_before ?? '?'} → ${ACTION_STATUS_LABEL[u.status_after] ?? u.status_after}`)
  if (u.due_after && u.due_after !== u.due_before) parts.push(`deadline ${fmtDate(u.due_before) || '—'} → ${fmtDate(u.due_after)}`)
  return parts.join(' · ') || 'opmerking'
}
