// Dutch labels for values that are stored in English in the database.
export type ProjectKind = 'job' | 'team' | 'client'
export type CompanyRole = 'admin' | 'staff' | null

export const KIND_LABEL: Record<ProjectKind, string> = {
  job: 'Werf / project',
  team: 'Team (intern)',
  client: 'Klant',
}

export const ROLE_LABEL: Record<'admin' | 'staff' | 'none', string> = {
  admin: 'Beheerder',
  staff: 'Medewerker',
  none: 'Geen toegang',
}

// Turns common Postgres/RLS errors into a Dutch message a user can act on.
export function dutchError(message: string): string {
  if (message.includes('projects_client_kind_check')) return 'Een klantproject moet aan een klant gekoppeld zijn.'
  if (message.includes('row-level security')) return 'Je hebt geen rechten voor deze actie.'
  if (message.includes('Only a company admin can change company roles'))
    return 'Alleen een beheerder kan bedrijfsrollen wijzigen.'
  if (message.includes('duplicate key') && message.includes('projects_code_key')) return 'Deze projectcode bestaat al.'
  if (message.includes('company_role') && message.includes('does not exist'))
    return 'De database is nog niet bijgewerkt (migratie 006 ontbreekt).'
  if (message.includes('You can only change your own name')) return 'Je kan enkel je eigen naam wijzigen.'
  if (message.includes('A name is required')) return 'Vul een naam in.'
  return message
}
