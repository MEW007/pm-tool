import { Fragment, useState } from 'react'
import { ACTION_STATUS_LABEL, fmtDate, isOverdue, PRIORITY_LABEL, type ActionRow } from '../lib/meetings'
import { ActionTimeline, FollowUpForm } from './FollowUp'

export type ActionListRow = ActionRow & {
  owner_name: string
  /** e.g. "WV-03" or a project name: where the action comes from */
  origin: string
}

const cell = { padding: '0.3rem 0.5rem', borderTop: '1px solid #eee', verticalAlign: 'top' } as const

/**
 * Table of actions with follow-up outside a meeting and the timeline per action.
 * Used by the project Acties page and by Mijn acties.
 */
export default function ActionTable({
  rows,
  originLabel,
  canFollowUp,
  onChanged,
}: {
  rows: ActionListRow[]
  originLabel: string
  canFollowUp: (a: ActionListRow) => boolean
  onChanged: () => void
}) {
  const [open, setOpen] = useState<string | null>(null)
  const [history, setHistory] = useState<string | null>(null)
  const [refresh, setRefresh] = useState(0)

  if (rows.length === 0) return <p className="muted">Geen acties gevonden.</p>
  return (
    <div className="table-wrap">
      <table aria-label="Acties">
        <thead>
          <tr>
            {['Ref', 'Actie', 'Eigenaar', 'Deadline', 'Prioriteit', 'Status', originLabel, ''].map((h) => (
              <th key={h} style={{ ...cell, borderTop: 'none', fontSize: '0.85em', color: '#555' }}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((a) => (
            <Fragment key={a.id}>
              <tr data-action={a.ref}>
                <td style={{ ...cell, whiteSpace: 'nowrap' }}>{a.ref}</td>
                <td style={cell}>{a.title}</td>
                <td style={cell}>{a.owner_name}</td>
                <td style={{ ...cell, whiteSpace: 'nowrap', color: isOverdue(a) ? 'crimson' : undefined }}>
                  {fmtDate(a.due_date) || '—'}
                  {isOverdue(a) && ' (te laat)'}
                </td>
                <td style={cell}>{PRIORITY_LABEL[a.priority]}</td>
                <td style={cell}>{ACTION_STATUS_LABEL[a.status] ?? a.status}</td>
                <td style={cell}>{a.origin}</td>
                <td style={cell} className="row-actions">
                  {canFollowUp(a) && open !== a.id && <button onClick={() => setOpen(a.id)}>Opvolgen</button>}{' '}
                  <button onClick={() => setHistory(history === a.id ? null : a.id)}>
                    {history === a.id ? 'Verberg verloop' : 'Verloop'}
                  </button>
                </td>
              </tr>
              {(open === a.id || history === a.id) && (
                <tr>
                  <td colSpan={8} style={{ padding: '0 0.5rem 0.5rem' }}>
                    {open === a.id && (
                      <FollowUpForm
                        action={a}
                        meetingId={null}
                        onCancel={() => setOpen(null)}
                        onDone={() => {
                          setOpen(null)
                          setRefresh((r) => r + 1)
                          onChanged()
                        }}
                      />
                    )}
                    {history === a.id && <ActionTimeline actionId={a.id} refreshKey={refresh} />}
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export type StatusFilter = 'open' | 'overdue' | 'closed' | 'all'
export const STATUS_FILTER_LABEL: Record<StatusFilter, string> = {
  open: 'Open',
  overdue: 'Te laat',
  closed: 'Afgesloten',
  all: 'Alle',
}

export function matchesStatus(a: { status: string; due_date: string | null }, f: StatusFilter): boolean {
  const open = a.status === 'open' || a.status === 'in_progress'
  if (f === 'open') return open
  if (f === 'overdue') return isOverdue(a)
  if (f === 'closed') return !open
  return true
}
