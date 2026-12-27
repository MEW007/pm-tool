const { chromium } = require('playwright')
const { Pool, types } = require('pg')
types.setTypeParser(1082, (v) => v) // DATE as 'YYYY-MM-DD'
const APP = 'http://localhost:5199/pm-tool/'
const SHOTS = __dirname + '/output/risks'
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
const risk = (ref) => q('select * from risks where project_id = $1 and ref = $2', [DEMO, ref]).then((r) => r[0])

;(async () => {
  require('fs').mkdirSync(SHOTS, { recursive: true })
  await q("insert into project_members (id, project_id, profile_id, name) values ('00000000-0000-0000-0000-000000000014', $1, $2, 'Nina Nieuw')", [DEMO, USERS.nina.id])

  const browser = await chromium.launch()
  const p = await as(browser, 'ward')
  global.cur = p
  const rowsShown = async () => (await p.locator('table[aria-label="Risico\'s"] tbody tr[data-risk]').evaluateAll((r) => r.map((x) => x.getAttribute('data-risk')))).join(',')

  // 1. Register: the seed risk from WPM-01, then a new risk added directly
  await p.goto(`${APP}#/projects/${DEMO}/risks`)
  await p.waitForSelector('h1:has-text("Risico\'s")')
  await p.locator('tr[data-risk="R-001"]').waitFor()
  check((await p.locator('tr[data-risk="R-001"]').textContent()).includes('WPM-01'), 'Risk from the minutes shows its meeting as origin')
  await p.click('button:has-text("+ Nieuw risico")')
  const form = p.locator('form[aria-label="Risico"]')
  await form.locator('input[aria-label="Titel"]').fill('Netaansluiting later dan gepland')
  await form.locator('select[aria-label="Kans"]').selectOption('4')
  await form.locator('select[aria-label="Impact"]').selectOption('4')
  check((await form.locator('[data-score]').getAttribute('data-score')) === '16', 'Form shows the score while choosing')
  await form.locator('select[aria-label="Eigenaar"]').selectOption({ label: 'Eve Editor' })
  await form.locator('textarea[aria-label="Maatregel"]').fill('Werfaansluiting via generator voorzien')
  await form.locator('textarea[aria-label="Oorzaak"]').fill('Netbeheerder heeft lange doorlooptijd')
  await form.locator('button:has-text("Risico toevoegen")').click()
  await p.locator('tr[data-risk="R-002"]').waitFor()
  const r2 = await risk('R-002')
  check(r2 && r2.score === 16 && r2.origin_item_id === null && r2.owner_member_id === '00000000-0000-0000-0000-000000000012', 'New risk stored with ref R-002, score 16 and owner')
  check((await rowsShown()) === 'R-002,R-001', 'Register sorted by score, highest first')
  check((await p.locator('tr[data-risk="R-002"] td[data-col="maatregel"]').textContent()) === 'Werfaansluiting via generator voorzien', 'Maatregel shown in its own column')
  check((await p.locator('tr[data-risk="R-002"]').textContent()).includes('Register'), 'Risk added in the register shows "Register" as origin')

  // 2. Assess the risk from the minutes: title locked, probability/impact/owner editable
  await p.locator('tr[data-risk="R-001"] button:has-text("Bewerken")').click()
  check(await p.locator('form[aria-label="Risico"] input[aria-label="Titel"]').isDisabled(), 'Title of a risk from the minutes is changed in the minutes only')
  await p.selectOption('form[aria-label="Risico"] select[aria-label="Kans"]', '3')
  await p.selectOption('form[aria-label="Risico"] select[aria-label="Impact"]', '3')
  await p.selectOption('form[aria-label="Risico"] select[aria-label="Eigenaar"]', { label: 'Chris Contractor' })
  await p.click('form[aria-label="Risico"] button:has-text("Opslaan")')
  check(await dbEventually('select score, owner_member_id from risks where project_id = $1 and ref = $2', [DEMO, 'R-001'], (r) => r[0].score === 9 && r[0].owner_member_id === '00000000-0000-0000-0000-000000000013'), 'Assessment of R-001 saved (score 9, owner Chris)')
  await p.locator('tr[data-risk="R-002"] button:has-text("Details")').click()
  check(await p.locator('text=Netbeheerder heeft lange doorlooptijd').isVisible(), 'Details show cause and measure')

  // 3. Follow-up outside a meeting: closing needs a comment
  await p.locator('tr[data-risk="R-002"] button:has-text("Opvolgen")').click()
  await p.selectOption('select[aria-label="Nieuwe risicostatus"]', 'closed')
  await p.click('button:has-text("Afsluiten")')
  check(await p.locator('text=Geef aan waarom het risico afgesloten wordt').isVisible(), 'Closing a risk without a comment is refused')
  await p.fill('textarea[aria-label="Opmerking risico"]', 'Fluvius bevestigt aansluiting op datum')
  await p.click('button:has-text("Afsluiten")')
  check(await dbEventually('select status from risks where project_id = $1 and ref = $2', [DEMO, 'R-002'], (r) => r[0].status === 'closed'), 'Risk closed through follow-up')
  await p.locator('tr[data-risk="R-001"]').waitFor()
  await p.waitForFunction(() => !document.querySelector('tr[data-risk="R-002"]'))
  check((await rowsShown()) === 'R-001', 'Closed risk hidden by the default filter')
  await p.selectOption('select[aria-label="Filter risicostatus"]', 'all')
  await p.locator('tr[data-risk="R-002"] button:has-text("Verloop")').click()
  const tl = p.locator('ol[aria-label="Verloop risico"] li')
  await tl.nth(1).waitFor()
  const tlText = await tl.allTextContents()
  check(tlText[0].startsWith('Aangemaakt in het register') && tlText[1].includes('buiten vergadering') && tlText[1].includes('Open → Afgesloten'), 'Timeline: created in the register, closed outside a meeting')
  await shot(p, 'register')

  // 4. Risk follow-up in meeting WPM-02
  await p.goto(`${APP}#/projects/${DEMO}/meetings/${WPM2}`)
  await p.waitForSelector('h1:has-text("WPM-02")')
  await p.click('button:has-text("Notulen")')
  const rs = p.locator('[data-section="risk-followup"]')
  await rs.locator('[data-risk="R-001"]').waitFor()
  check(!(await rs.locator('[data-risk="R-002"]').count()), 'Closed risk not offered for follow-up')
  await rs.locator('[data-risk="R-001"] button:has-text("Opvolgen")').click()
  await rs.locator('select[aria-label="Nieuwe risicostatus"]').selectOption('mitigating')
  await rs.locator('select[aria-label="Nieuwe impact"]').selectOption('4')
  await rs.locator('textarea[aria-label="Opmerking risico"]').fill('Vergunning ingediend, antwoord verwacht in maart')
  await rs.locator('button:has-text("Opvolging opslaan")').click()
  check(await dbEventually("select ru.meeting_id, r.status, r.score from risk_updates ru join risks r on r.id = ru.risk_id where ru.comment like 'Vergunning ingediend%'", [], (r) => r.length === 1 && r[0].meeting_id === WPM2 && r[0].status === 'mitigating' && r[0].score === 12), 'Risk follow-up stored with the meeting; status and score updated')
  await rs.locator('text=Vergunning ingediend, antwoord verwacht in maart').waitFor()
  const line = rs.locator('[data-risk="R-001"] div', { hasText: 'Vergunning ingediend' })
  const lineOk = await line.filter({ hasText: 'Open → In beheersing · impact 4' }).waitFor({ timeout: 5000 }).then(() => true, () => false)
  check(lineOk, `Follow-up line shows the change (${lineOk ? '' : await rs.locator('[data-risk="R-001"]').textContent()})`)

  // 5. A Risico item in the minutes creates a register entry, shown under the item
  const input = p.locator('input[data-new-item]').first()
  await input.fill('Kraan niet beschikbaar in week 10')
  await input.press('Control+4')
  await input.press('Enter')
  await p.locator('[data-risk-note="R-003"]').waitFor()
  check(await p.locator('[data-item="WPM-02-01"] [data-risk-note="R-003"]').isVisible(), 'Risico item shows its register entry R-003')
  // a decision for the decision log
  await input.fill('Generator wordt gehuurd tot de netaansluiting klaar is')
  await input.press('Control+2')
  await input.press('Enter')
  await p.locator('[data-item="WPM-02-02"]').waitFor()
  await shot(p, 'vergadering')
  await p.locator('[data-risk-note="R-003"] a:has-text("Beoordelen in het register")').click()
  await p.waitForSelector('h1:has-text("Risico\'s")')
  check(p.url().endsWith(`/projects/${DEMO}/risks`), 'Link from the item opens the register')
  await p.locator('tr[data-risk="R-003"]').waitFor()
  check((await p.locator('tr[data-risk="R-003"]').textContent()).includes('WPM-02'), 'New risk from the minutes listed with its meeting')

  // 6. Beslissingen
  await p.goto(`${APP}#/projects/${DEMO}/decisions`)
  await p.waitForSelector('h1:has-text("Beslissingen")')
  const dec = p.locator('li[data-decision="WPM-02-02"]')
  await dec.waitFor()
  check((await dec.textContent()).includes('notulen in concept'), 'Decision log marks decisions of draft minutes')
  await p.fill('input[aria-label="Zoeken"]', 'zzz')
  check(await p.locator('text=Nog geen beslissingen met deze filter').isVisible(), 'Search filters the log')
  await p.fill('input[aria-label="Zoeken"]', 'generator')
  await dec.locator('a').click()
  await p.waitForSelector('h1:has-text("WPM-02")')
  check(p.url().endsWith(`/meetings/${WPM2}`), 'Decision links to its meeting')

  // 7. Issue: risk follow-up read-only; decision no longer marked draft
  await p.click('button:has-text("Notulen")')
  await p.click('button:has-text("Notulen uitgeven")')
  await p.locator('text=De notulen zijn uitgegeven').waitFor()
  check(await rs.locator('[data-risk="R-001"]').isVisible() && !(await rs.locator('button:has-text("Opvolgen")').count()), 'Issued minutes: risk follow-up shown read-only')
  await p.goto(`${APP}#/projects/${DEMO}/decisions`)
  await p.locator('li[data-decision="WPM-02-02"]').waitFor()
  check(!(await p.locator('li[data-decision="WPM-02-02"]').textContent()).includes('concept'), 'Issued decision no longer marked as draft')
  check(p.errors.length === 0, `No browser errors for Ward (${p.errors.join(' | ')})`)

  // 8. Nina, no editor rights, owns R-001
  await q("update risks set owner_member_id = '00000000-0000-0000-0000-000000000014' where project_id = $1 and ref = 'R-001'", [DEMO])
  const nina = await as(browser, 'nina')
  await nina.goto(`${APP}#/projects/${DEMO}/risks`)
  await nina.locator('tr[data-risk="R-001"]').waitFor()
  check(await nina.locator('tr[data-risk="R-001"] button:has-text("Opvolgen")').isVisible(), 'Owner can follow up her own risk')
  check(!(await nina.locator('tr[data-risk="R-003"] button:has-text("Opvolgen")').count()), 'No follow-up on risks of others')
  check(!(await nina.locator('button:has-text("Bewerken")').count()) && !(await nina.locator('button:has-text("+ Nieuw risico")').count()), 'No editing or adding without editor rights')
  await nina.locator('tr[data-risk="R-001"] button:has-text("Opvolgen")').click()
  await nina.fill('textarea[aria-label="Opmerking risico"]', 'Antwoord gemeente ontvangen')
  await nina.click('button:has-text("Opvolging opslaan")')
  check(await dbEventually("select meeting_id from risk_updates where comment = 'Antwoord gemeente ontvangen'", [], (r) => r.length === 1 && r[0].meeting_id === null), 'Owner follow-up stored outside a meeting')
  check(nina.errors.length === 0, `No browser errors for Nina (${nina.errors.join(' | ')})`)

  // 9. Register switched off
  await q('update projects set risks_enabled = false where id = $1', [DEMO])
  await p.goto(`${APP}#/projects/${DEMO}/risks`)
  await p.reload()
  await p.locator('text=Het risicoregister staat uit').waitFor()
  check(!(await p.locator('nav >> text=Risico\'s').count()), 'Menu item Risico\'s hidden when the register is off')
  await q('update projects set risks_enabled = true where id = $1', [DEMO])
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
