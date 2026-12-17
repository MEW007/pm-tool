// Phase 6 UI test: follow-up of open actions in a meeting, a decision that closes an action,
// status "as of" issued minutes, the project Acties page and Mijn acties for an owner
// without editor rights.
const { chromium } = require('playwright')
const { Pool, types } = require('pg')
types.setTypeParser(1082, (v) => v) // DATE as 'YYYY-MM-DD'
const APP = 'http://localhost:5199/pm-tool/'
const SHOTS = __dirname + '/output/actions'
const DEMO = '00000000-0000-0000-0000-000000000001'
const WPM2 = '00000000-0000-0000-0000-000000000032'
const pool = new Pool({ host: (process.env.PMTOOL_E2E_DIR || '/tmp/pmtool-e2e') + '/sock', port: 54330, user: 'postgres', database: 'e2e' })
const USERS = {
  ward: { id: 'aaaaaaaa-0000-0000-0000-000000000001', email: 'ward@example.com' },
  nina: { id: 'aaaaaaaa-0000-0000-0000-000000000004', email: 'nina@example.com' },
}
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
function session(u) {
  const exp = Math.floor(Date.now() / 1000) + 86400
  const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: u.id, email: u.email, role: 'authenticated', exp })}.sig`
  return { access_token: token, refresh_token: 'r', token_type: 'bearer', expires_in: 86400, expires_at: exp,
    user: { id: u.id, email: u.email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} } }
}
let n = 0
const results = []
const check = (cond, label) => { results.push(`${cond ? 'OK  ' : 'FAIL'} ${label}`); if (!cond) process.exitCode = 1 }
const q = async (sql, v) => (await pool.query(sql, v)).rows
async function as(browser, who) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const page = await ctx.newPage()
  page.errors = []
  page.on('pageerror', (e) => page.errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && !m.text().includes('status of 400') && page.errors.push(m.text()))
  page.on('dialog', (d) => d.accept())
  await ctx.addInitScript((s) => localStorage.setItem('sb-localhost-auth-token', JSON.stringify(s)), session(USERS[who]))
  return page
}
const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${String(++n).padStart(2, '0')}-${name}.png`, fullPage: true })
const settle = (p) => p.waitForLoadState('networkidle')
async function dbEventually(sql, params, pred, ms = 5000) {
  const end = Date.now() + ms
  let rows
  do {
    rows = await q(sql, params)
    if (pred(rows)) return true
    await new Promise((r) => setTimeout(r, 200))
  } while (Date.now() < end)
  return false
}
const iso = (d) => {
  const x = new Date()
  x.setDate(x.getDate() + d)
  return x.toISOString().slice(0, 10)
}
const cabin = "select a.* from actions a where a.title = 'Order site cabin'"

;(async () => {
  require('fs').mkdirSync(SHOTS, { recursive: true })

  // Scenario: Chris owns the cabin action from WPM-01 (followed up in WPM-02 by the seed);
  // Nina joins the project without editor rights and owns a new action from WPM-02;
  // a second series OTH holds an open action of its own.
  await q("update actions set owner_member_id = '00000000-0000-0000-0000-000000000013' where title = 'Order site cabin'")
  await q("insert into project_members (id, project_id, profile_id, name, company) values ('00000000-0000-0000-0000-000000000014', $1, $2, 'Nina Nieuw', 'Delaport')", [DEMO, USERS.nina.id])
  await q("insert into minute_items (project_id, meeting_id, type, title) values ($1, $2, 'action', 'Keuringsattest opvragen')", [DEMO, WPM2])
  await q("update actions set owner_member_id = '00000000-0000-0000-0000-000000000014', due_date = current_date + 10 where title = 'Keuringsattest opvragen'")
  await q("insert into meeting_series (id, project_id, code, subject) values ('00000000-0000-0000-0000-000000000022', $1, 'OTH', 'Ander overleg')", [DEMO])
  await q("insert into meetings (id, project_id, series_id, meeting_date) values ('00000000-0000-0000-0000-000000000033', $1, '00000000-0000-0000-0000-000000000022', current_date - 3)", [DEMO])
  await q("insert into minute_items (project_id, meeting_id, type, title) values ($1, '00000000-0000-0000-0000-000000000033', 'action', 'Offerte verlichting nakijken')", [DEMO])

  const browser = await chromium.launch()
  const p = await as(browser, 'ward')
  global.cur = p

  // 1. Opvolging open acties in WPM-02
  await p.goto(`${APP}#/projects/${DEMO}/meetings/${WPM2}`)
  await p.waitForSelector('h1:has-text("WPM-02")')
  await p.click('button:has-text("Notulen")')
  const fu = p.locator('[data-section="followup"]')
  await fu.waitFor()
  await settle(p)
  const cab = fu.locator('[data-action="WPM-01-02"]')
  check(await cab.isVisible(), 'Open action from WPM-01 is listed for follow-up')
  check((await cab.textContent()).includes('Ordered, awaiting delivery date'), 'Follow-up already recorded in this meeting is shown')
  check(!(await fu.locator('[data-action="WPM-02-01"]').count()), 'Action raised in this meeting is not in the follow-up list')
  check(!(await fu.locator('[data-action="OTH-01-01"]').count()), 'Action of another series hidden by default')
  await fu.locator('label:has-text("andere vergaderreeksen") input').check()
  check((await fu.locator('[data-action="OTH-01-01"]').textContent()).includes('(andere reeks)'), 'Toggle shows the open action of another series')
  await shot(p, 'opvolging')

  // 2. Moving the deadline needs a reason
  const before = (await q(cabin))[0]
  await cab.locator('button:has-text("Opvolgen")').click()
  await cab.locator('input[aria-label="Nieuwe deadline"]').fill(iso(21))
  await cab.locator('button:has-text("Opvolging opslaan")').click()
  check(await cab.locator('text=Geef een reden om de deadline te verschuiven').isVisible(), 'New deadline without a reason is refused in the form')
  await cab.locator('textarea[aria-label="Opmerking"]').fill('Leverancier levert pas over drie weken')
  await cab.locator('button:has-text("Opvolging opslaan")').click()
  check(await dbEventually(cabin, [], (r) => r[0].due_date === iso(21)), 'Action deadline moved')
  const upd = await q("select * from action_updates where comment = 'Leverancier levert pas over drie weken'")
  check(upd.length === 1 && upd[0].meeting_id === WPM2, 'Follow-up stored in this meeting')
  check(upd.length === 1 && upd[0].due_before === before.due_date && upd[0].due_after === iso(21), 'Previous and new deadline recorded by the database')
  await cab.locator('text=Leverancier levert pas over drie weken').waitFor()
  check((await cab.textContent()).includes('deadline'), 'New follow-up line shows the deadline change')

  // 3. A decision closes the action
  const input = p.locator('input[data-new-item]').first()
  await input.fill('Werfkeet geplaatst, actie afgerond')
  await input.press('Control+2')
  await input.press('Enter')
  await p.locator('text=WPM-02-02').waitFor()
  const dec = p.locator('[data-item="WPM-02-02"]')
  await dec.locator('select[aria-label="Actie bij WPM-02-02"]').selectOption({ label: 'WPM-01-02 Order site cabin' })
  check(await dbEventually("select related_action_id from minute_items where ref = 'WPM-02-02'", [], (r) => !!r[0].related_action_id), 'Decision linked to the action')
  await dec.locator('button:has-text("Actie afsluiten met deze beslissing")').click()
  check(await dbEventually(cabin, [], (r) => r[0].status === 'done'), 'Decision closed the action')
  const closing = await q("select * from action_updates where status_after = 'done'")
  check(closing.length === 1 && closing[0].comment === 'Beslissing WPM-02-02: Werfkeet geplaatst, actie afgerond' && closing[0].meeting_id === WPM2, 'Closing update refers to the decision and the meeting')
  await dec.locator('text=✓ Afgerond').waitFor()
  check(await dec.locator('text=✓ Afgerond').isVisible(), 'Decision shows the action as closed')
  await shot(p, 'beslissing')

  // 4. Issue the minutes; the follow-up stays visible, read-only
  await p.click('button:has-text("Notulen uitgeven")')
  await p.locator('text=De notulen zijn uitgegeven').waitFor()
  check((await q('select status from meetings where id = $1', [WPM2]))[0].status === 'issued', 'Minutes issued')
  check(await fu.locator('[data-action="WPM-01-02"]').isVisible() && !(await fu.locator('button:has-text("Opvolgen")').count()), 'Issued minutes: follow-up shown without edit buttons')
  check(!(await fu.locator('[data-action="OTH-01-01"]').count()), 'Issued minutes only show actions followed up in this meeting')
  check((await p.locator('[data-item="WPM-02-01"] [data-status-at-issue]').getAttribute('data-status-at-issue')) === 'open', 'Action raised here: status at issue is Open')

  // 5. Project Acties page with filters and timeline
  await p.goto(`${APP}#/projects/${DEMO}/actions`)
  await p.waitForSelector('h1:has-text("Acties")')
  await p.locator('table[aria-label="Acties"] tr[data-action]').first().waitFor()
  const rowsShown = async () => (await p.locator('table[aria-label="Acties"] tbody tr[data-action]').evaluateAll((r) => r.map((x) => x.getAttribute('data-action')))).sort().join(',')
  check((await rowsShown()) === 'OTH-01-01,WPM-02-01', 'Default filter Open shows the two open actions')
  await p.selectOption('select[aria-label="Filter status"]', 'all')
  check((await rowsShown()) === 'OTH-01-01,WPM-01-02,WPM-02-01', 'Filter Alle shows the closed action too')
  await p.selectOption('select[aria-label="Filter eigenaar"]', { label: 'Nina Nieuw' })
  check((await rowsShown()) === 'WPM-02-01', 'Filter on owner')
  await p.selectOption('select[aria-label="Filter eigenaar"]', '')
  await p.selectOption('select[aria-label="Filter reeks"]', { label: 'OTH – Ander overleg' })
  check((await rowsShown()) === 'OTH-01-01', 'Filter on series')
  await p.selectOption('select[aria-label="Filter reeks"]', '')
  await p.fill('input[aria-label="Zoeken"]', 'cabin')
  check((await rowsShown()) === 'WPM-01-02', 'Search on title')
  await p.locator('tr[data-action="WPM-01-02"] button:has-text("Verloop")').click()
  const tl = p.locator('ol[aria-label="Verloop"]')
  await tl.locator('li').nth(3).waitFor()
  const tlText = await tl.locator('li').allTextContents()
  check(tlText.length === 4 && tlText[0].startsWith('Aangemaakt in WPM-01') && tlText.slice(1).every((t) => t.startsWith('Opvolging in WPM-02')), 'Timeline: raised in WPM-01, three follow-ups in WPM-02')
  check(tlText[3].includes('In uitvoering → Afgerond'), 'Timeline shows the closing status change')
  await shot(p, 'acties')
  // follow-up outside a meeting
  await p.fill('input[aria-label="Zoeken"]', '')
  await p.selectOption('select[aria-label="Filter status"]', 'open')
  await p.locator('tr[data-action="OTH-01-01"] button:has-text("Opvolgen")').click()
  await p.locator('textarea[aria-label="Opmerking"]').fill('Offerte opgevraagd bij twee leveranciers')
  await p.click('button:has-text("Opvolging opslaan")')
  check(await dbEventually("select meeting_id from action_updates where comment = 'Offerte opgevraagd bij twee leveranciers'", [], (r) => r.length === 1 && r[0].meeting_id === null), 'Follow-up on the Acties page stored outside a meeting')
  check(p.errors.length === 0, `No browser errors for Ward (${p.errors.join(' | ')})`)

  // 6. Nina: no editor rights, owns WPM-02-01
  const nina = await as(browser, 'nina')
  await nina.goto(`${APP}#/projects/${DEMO}/actions`)
  await nina.waitForSelector('h1:has-text("Acties")')
  await nina.locator('tr[data-action]').first().waitFor()
  check(await nina.locator('tr[data-action="WPM-02-01"] button:has-text("Opvolgen")').isVisible(), 'Owner sees Opvolgen on her own action')
  check(!(await nina.locator('tr[data-action="OTH-01-01"] button:has-text("Opvolgen")').count()), 'No Opvolgen on actions of others without editor rights')
  await nina.goto(`${APP}#/my-actions`)
  await nina.waitForSelector('h1:has-text("Mijn acties")')
  await nina.locator('tr[data-action]').first().waitFor()
  check(await nina.locator('h2:has-text("Demo Project")').isVisible() && (await nina.locator('tr[data-action]').count()) === 1, 'Mijn acties: one action, grouped under its project')
  const mine = nina.locator('tr[data-action="WPM-02-01"]')
  await mine.locator('button:has-text("Opvolgen")').click()
  await nina.selectOption('select[aria-label="Nieuwe status"]', 'done')
  await nina.click('button:has-text("Afsluiten")')
  check(await nina.locator('text=Geef de afsluitende actie of beslissing op').isVisible(), 'Closing without a comment is refused')
  await nina.fill('textarea[aria-label="Opmerking"]', 'Attest ontvangen en doorgestuurd')
  await nina.click('button:has-text("Afsluiten")')
  check(await dbEventually("select status from actions where title = 'Keuringsattest opvragen'", [], (r) => r[0].status === 'done'), 'Owner closed her action from Mijn acties')
  await nina.locator('text=Geen acties op jouw naam met deze status').waitFor()
  check(await nina.locator('text=Geen acties op jouw naam met deze status').isVisible(), 'Filter Open is empty afterwards')
  await shot(nina, 'mijn-acties')
  check(nina.errors.length === 0, `No browser errors for Nina (${nina.errors.join(' | ')})`)

  // 7. Issued WPM-02 keeps the status at issue and shows today's status next to it
  await p.goto(`${APP}#/projects/${DEMO}/meetings/${WPM2}`)
  await p.waitForSelector('h1:has-text("WPM-02")')
  await p.click('button:has-text("Notulen")')
  const st = p.locator('[data-item="WPM-02-01"] [data-status-at-issue]')
  await st.waitFor()
  check((await st.textContent()) === 'Open (nu: Afgerond)', 'Issued minutes: status at issue with the current status next to it')
  await shot(p, 'uitgegeven')

  await browser.close()
  await pool.end()
  console.log(results.join('\n'))
  console.log(`${results.filter((r) => r.startsWith('OK')).length} OK, ${results.filter((r) => r.startsWith('FAIL')).length} FAIL`)
})().catch(async (e) => {
  console.log(results.join('\n'))
  console.error(e)
  process.exitCode = 1
  try {
    await shot(global.cur ?? (await chromium.launch()).newPage(), 'error')
  } catch {}
  process.exit(1)
})
