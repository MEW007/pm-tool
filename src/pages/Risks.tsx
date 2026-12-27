import { Fragment, useCallback, useEffect, useState, type FormEvent } from 'react'
import { RiskFollowUpForm, RiskTimeline, ScoreBadge } from '../components/RiskFollowUp'
import {
  fmtDate,
  isOpenRisk,
  meetingLabel,
  minutesError,
  RISK_COLUMNS,
  RISK_STATUS_LABEL,
  type Member,
  type Risk,
} from '../lib/meetings'
import { useProject } from '../lib/ProjectContext'
import { supabase } from '../lib/supabase'

type Filter = 'open' | 'closed' | 'all'
const FILTER_LABEL: Record<Filter, string> = { open: 'Open en in beheersing', closed: 'Afgesloten / opgetreden', all: 'Alle' }
const cell = { padding: '0.3rem 0.5rem', borderTop: '1px solid #eee', verticalAlign: 'top' } as const
const LEVELS = [1, 2, 3, 4, 5]

/** Risk register of the project: add, assess, follow up, timeline. */
export default function Risks() {
  const { project, membership } = useProject()
  const [risks, setRisks] = useState<(Risk & { origin: string })[] | null>(null)
  const [members, setMembers] = useState<Member[]>([])
  const [error, setError] = useState('')
  const [filter, setFilter] = useState<Filter>('open')
  const [owner, setOwner] = useState('')
  const [search, setSearch] = useState('')
  const [adding, setAdding] = useState(false)
  const [open, setOpen] = useState<{ id: string; mode: 'details' | 'edit' | 'followup' | 'history' } | null>(null)
  const [refresh, setRefresh] = useState(0)

  const load = useCallback(async () => {
    if (!project) return
    const [rk, mem] = await Promise.all([
      supabase.from('risks').select(RISK_COLUMNS).eq('project_id', project.id).order('ref'),
      supabase.from('project_members').select('id, name, company, role, is_active, profile_id').eq('project_id', project.id).order('name'),
    ])
    if (rk.error) return setError(minutesError(rk.error.message))
    const list = (rk.data as Risk[]) ?? []
    // where each risk came from: the meeting of its minute item, or the register itself
    const itemIds = list.map((r) => r.origin_item_id).filter((x): x is string => !!x)
    const items = itemIds.length ? await supabase.from('minute_items').select('id, meeting_id').in('id', itemIds) : { data: [] }
    const meetingIds = [...new Set(((items.data as { meeting_id: string }[]) ?? []).map((i) => i.meeting_id))]
    const meetings = meetingIds.length ? await supabase.from('meetings').select('id, series_id, number').in('id', meetingIds) : { data: [] }
    const seriesIds = [...new Set(((meetings.data as { series_id: string }[]) ?? []).map((m) => m.series_id))]
    const series = seriesIds.length ? await supabase.from('meeting_series').select('id, code').in('id', seriesIds) : { data: [] }
    const label = (itemId: string | null) => {
      const it = ((items.data as { id: string; meeting_id: string }[]) ?? []).find((i) => i.id === itemId)
      const m = ((meetings.data as { id: string; series_id: string; number: number }[]) ?? []).find((x) => x.id === it?.meeting_id)
      const s = ((series.data as { id: string; code: string }[]) ?? []).find((x) => x.id === m?.series_id)
      return m && s ? meetingLabel(s.code, m.number) : 'Register'
    }
    setMembers((mem.data as Member[]) ?? [])
    setRisks(list.map((r) => ({ ...r, origin: label(r.origin_item_id) })))
    setRefresh((x) => x + 1)
  }, [project])

  useEffect(() => {
    load()
  }, [load])

  if (!project) return null
  if (!project.risks_enabled)
    return (
      <div>
        <h1 style={{ fontSize: '1.8em' }}>Risico's</h1>
        <p style={{ color: '#666' }}>Het risicoregister staat uit voor dit project. Een projectbeheerder kan het aanzetten onder Instellingen.</p>
      </div>
    )

  const canEdit = membership?.access_level === 'admin' || membership?.access_level === 'editor'
  const ownerName = (id: string | null) => members.find((m) => m.id === id)?.name ?? '—'
  const q = search.trim().toLowerCase()
  const shown = (risks ?? [])
    .filter(
      (r) =>
        (filter === 'all' || (filter === 'open') === isOpenRisk(r.status)) &&
        (!owner || r.owner_member_id === owner) &&
        (!q || `${r.ref} ${r.title} ${r.description ?? ''}`.toLowerCase().includes(q)),
    )
    .sort((a, b) => b.score - a.score || a.ref.localeCompare(b.ref))
  const toggle = (id: string, mode: 'details' | 'edit' | 'followup' | 'history') =>
    setOpen(open?.id === id && open.mode === mode ? null : { id, mode })

  return (
    <div>
      <h1 style={{ fontSize: '1.8em' }}>Risico's</h1>
      {error && <p style={{ color: 'crimson' }}>{error}</p>}
      <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '0.75rem', alignItems: 'center' }}>
        <label>
          Status{' '}
          <select value={filter} onChange={(e) => setFilter(e.target.value as Filter)} aria-label="Filter risicostatus">
            {Object.entries(FILTER_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          Eigenaar{' '}
          <select value={owner} onChange={(e) => setOwner(e.target.value)} aria-label="Filter eigenaar">
            <option value="">Iedereen</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Zoeken <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ref of tekst" aria-label="Zoeken" />
        </label>
        {canEdit && !adding && <button onClick={() => setAdding(true)}>+ Nieuw risico</button>}
      </div>
      {adding && (
        <RiskForm
          projectId={project.id}
          members={members}
          onCancel={() => setAdding(false)}
          onDone={() => {
            setAdding(false)
            load()
          }}
        />
      )}
      {risks === null ? (
        <p>Laden…</p>
      ) : shown.length === 0 ? (
        <p style={{ color: '#666' }}>Geen risico's gevonden.</p>
      ) : (
        <table style={{ borderCollapse: 'collapse', width: '100%', textAlign: 'left' }} aria-label="Risico's">
          <thead>
            <tr>
              {['Ref', 'Risico', 'Maatregel', 'Score', 'Eigenaar', 'Status', 'Deadline', 'Herkomst', ''].map((h) => (
                <th key={h} style={{ ...cell, borderTop: 'none', fontSize: '0.85em', color: '#555' }}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => {
              const mine = !!membership && r.owner_member_id === membership.id
              return (
                <Fragment key={r.id}>
                  <tr data-risk={r.ref}>
                    <td style={{ ...cell, whiteSpace: 'nowrap' }}>{r.ref}</td>
                    <td style={cell}>{r.title}</td>
                    <td style={{ ...cell, whiteSpace: 'pre-wrap' }} data-col="maatregel">
                      {r.mitigation || '—'}
                    </td>
                    <td style={cell}>
                      <ScoreBadge probability={r.probability} impact={r.impact} />
                    </td>
                    <td style={cell}>{ownerName(r.owner_member_id)}</td>
                    <td style={cell}>{RISK_STATUS_LABEL[r.status] ?? r.status}</td>
                    <td style={{ ...cell, whiteSpace: 'nowrap' }}>{fmtDate(r.due_date) || '—'}</td>
                    <td style={cell}>{r.origin}</td>
                    <td style={{ ...cell, whiteSpace: 'nowrap' }}>
                      <button onClick={() => toggle(r.id, 'details')}>Details</button>{' '}
                      {canEdit && <button onClick={() => toggle(r.id, 'edit')}>Bewerken</button>}{' '}
                      {(canEdit || mine) && <button onClick={() => toggle(r.id, 'followup')}>Opvolgen</button>}{' '}
                      <button onClick={() => toggle(r.id, 'history')}>Verloop</button>
                    </td>
                  </tr>
                  {open?.id === r.id && (
                    <tr>
                      <td colSpan={9} style={{ padding: '0 0.5rem 0.5rem' }}>
                        {open.mode === 'details' && <RiskDetails risk={r} />}
                        {open.mode === 'edit' && (
                          <RiskForm
                            projectId={project.id}
                            risk={r}
                            members={members}
                            onCancel={() => setOpen(null)}
                            onDone={() => {
                              setOpen(null)
                              load()
                            }}
                          />
                        )}
                        {open.mode === 'followup' && (
                          <RiskFollowUpForm
                            risk={r}
                            meetingId={null}
                            onCancel={() => setOpen(null)}
                            onDone={() => {
                              setOpen(null)
                              load()
                            }}
                          />
                        )}
                        {open.mode === 'history' && <RiskTimeline riskId={r.id} refreshKey={refresh} />}
                      </td>
                    </tr>
                  )}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      )}
      <p style={{ color: '#666', fontSize: '0.85em' }}>
        Score = kans × impact (1–5 elk): 1–4 laag, 5–9 midden, 10–14 hoog, 15–25 zeer hoog. De status verandert enkel via "Opvolgen", zodat
        altijd zichtbaar blijft wanneer en in welke vergadering dat gebeurde.
      </p>
    </div>
  )
}

function RiskDetails({ risk }: { risk: Risk }) {
  const rows: [string, string | null][] = [
    ['Omschrijving', risk.description],
    ['Oorzaak', risk.cause],
    ['Gevolg', risk.consequence],
    ['Maatregel', risk.mitigation],
  ]
  return (
    <dl style={{ margin: '0.3rem 0', display: 'grid', gridTemplateColumns: 'max-content 1fr', gap: '0.2rem 0.75rem' }}>
      {rows.map(([k, v]) => (
        <Fragment key={k}>
          <dt style={{ color: '#555' }}>{k}</dt>
          <dd style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{v || '—'}</dd>
        </Fragment>
      ))}
    </dl>
  )
}

/** New risk, or edit the assessment of an existing one (not its status: that goes through follow-up). */
function RiskForm({
  projectId,
  risk,
  members,
  onDone,
  onCancel,
}: {
  projectId: string
  risk?: Risk
  members: Member[]
  onDone: () => void
  onCancel: () => void
}) {
  const [f, setF] = useState({
    title: risk?.title ?? '',
    description: risk?.description ?? '',
    cause: risk?.cause ?? '',
    consequence: risk?.consequence ?? '',
    probability: risk?.probability ?? 3,
    impact: risk?.impact ?? 3,
    owner_member_id: risk?.owner_member_id ?? '',
    mitigation: risk?.mitigation ?? '',
    due_date: risk?.due_date ?? '',
  })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  // The title of a risk from the minutes follows its minute item.
  const titleFromMinutes = !!risk?.origin_item_id
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF({ ...f, [k]: k === 'probability' || k === 'impact' ? +e.target.value : e.target.value })

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!f.title.trim()) return setError('Geef het risico een titel.')
    setSaving(true)
    setError('')
    const values = {
      description: f.description.trim() || null,
      cause: f.cause.trim() || null,
      consequence: f.consequence.trim() || null,
      probability: f.probability,
      impact: f.impact,
      owner_member_id: f.owner_member_id || null,
      mitigation: f.mitigation.trim() || null,
      due_date: f.due_date || null,
      ...(titleFromMinutes ? {} : { title: f.title.trim() }),
    }
    const { error } = risk
      ? await supabase.from('risks').update(values).eq('id', risk.id)
      : await supabase.from('risks').insert({ id: crypto.randomUUID(), project_id: projectId, ...values })
    setSaving(false)
    if (error) setError(minutesError(error.message))
    else onDone()
  }

  const area = (k: keyof typeof f, label: string) => (
    <label style={{ display: 'block', marginTop: '0.3rem' }}>
      {label}
      <br />
      <textarea value={f[k] as string} onChange={set(k)} rows={2} style={{ width: '100%' }} aria-label={label} />
    </label>
  )

  return (
    <form onSubmit={handleSubmit} style={{ background: '#f8fafc', padding: '0.5rem 0.75rem', borderRadius: 6, margin: '0.5rem 0' }} aria-label="Risico">
      {error && <p style={{ color: 'crimson', margin: '0 0 0.3rem' }}>{error}</p>}
      <label style={{ display: 'block' }}>
        Titel{titleFromMinutes && <span style={{ color: '#666', fontSize: '0.85em' }}> (wijzig je in de notulen)</span>}
        <br />
        <input value={f.title} onChange={set('title')} disabled={titleFromMinutes} style={{ width: '100%' }} aria-label="Titel" />
      </label>
      <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center', marginTop: '0.3rem' }}>
        <label>
          Kans{' '}
          <select value={f.probability} onChange={set('probability')} aria-label="Kans">
            {LEVELS.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label>
          Impact{' '}
          <select value={f.impact} onChange={set('impact')} aria-label="Impact">
            {LEVELS.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <ScoreBadge probability={f.probability} impact={f.impact} />
        <label>
          Eigenaar{' '}
          <select value={f.owner_member_id} onChange={set('owner_member_id')} aria-label="Eigenaar">
            <option value="">— kies —</option>
            {members
              .filter((m) => m.is_active || m.id === f.owner_member_id)
              .map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
          </select>
        </label>
        <label>
          Deadline maatregel <input type="date" value={f.due_date} onChange={set('due_date')} aria-label="Deadline" />
        </label>
      </div>
      {area('description', 'Omschrijving')}
      {area('cause', 'Oorzaak')}
      {area('consequence', 'Gevolg')}
      {area('mitigation', 'Maatregel')}
      <button type="submit" disabled={saving}>
        {saving ? 'Opslaan…' : risk ? 'Opslaan' : 'Risico toevoegen'}
      </button>{' '}
      <button type="button" onClick={onCancel}>
        Annuleren
      </button>
    </form>
  )
}
