// Phase 5 UI test: series, meetings, attendance, minutes per topic, keyboard flow,
// type changes, issue/reopen, paste-and-split, "Vorige keer" and preparation.
const { chromium } = require('playwright')
const { Pool } = require('pg')
const APP = 'http://localhost:5199/pm-tool/'
const SHOTS = __dirname + '/output/meetings'
const DEMO = '00000000-0000-0000-0000-000000000001'
const pool = new Pool({ host: (process.env.PMTOOL_E2E_DIR || '/tmp/pmtool-e2e') + '/sock', port: 54330, user: 'postgres', database: 'e2e' })
const USERS = {
  ward: { id: 'aaaaaaaa-0000-0000-0000-000000000001', email: 'ward@example.com' },
  sam: { id: 'aaaaaaaa-0000-0000-0000-000000000002', email: 'sam@example.com' },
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
  // A refused request (e.g. the deliberate "uitgeven" with incomplete actions) is logged by the
  // browser as a 400; the app handles it, so only other console errors count.
  page.on('console', (m) => m.type() === 'error' && !m.text().includes('status of 400') && page.errors.push(m.text()))
  page.on('dialog', (d) => d.accept())
  await ctx.addInitScript((s) => localStorage.setItem('sb-localhost-auth-token', JSON.stringify(s)), session(USERS[who]))
  return page
}
const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${String(++n).padStart(2, '0')}-${name}.png`, fullPage: true })
const settle = (p) => p.waitForLoadState('networkidle')
// Polls the database until the predicate holds (UI saves are asynchronous).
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
const section = (p, title) => p.locator('section', { has: p.locator(`h2:text-is("${title}")`) })

;(async () => {
  require('fs').mkdirSync(SHOTS, { recursive: true })
  const browser = await chromium.launch()
  const p = await as(browser, 'ward')
  global.cur = p

  // 1. Vergaderingen: existing WPM series from the seed
  await p.goto(`${APP}#/projects/${DEMO}/meetings`)
  await p.waitForSelector('h1:has-text("Vergaderingen")')
  check(await p.isVisible('text=WPM-01') && (await p.isVisible('text=WPM-02')), 'Existing series WPM with its 2 meetings listed')
  check(await p.isVisible('text=Zonder vergadertype'), 'Series without a type is marked as such')

  // 2. New series from a meeting type, with default attendees
  await p.click('text=+ Nieuwe vergaderreeks')
  await p.selectOption('form >> label:has-text("Vergadertype") >> select', { label: 'Werfvergadering (WV)' })
  check((await p.inputValue('form >> label:has-text("Code") >> input')) === 'WV', 'Code prefilled from the type')
  check((await p.inputValue('form >> label:has-text("Onderwerp") >> input')) === 'Werfvergadering', 'Subject prefilled from the type')
  await p.fill('form >> label:has-text("Vaste plaats") >> input', 'Werfkeet')
  await p.check('fieldset >> label:has-text("Alex Admin") >> input')
  await p.check('fieldset >> label:has-text("Chris Contractor") >> input')
  await p.click('button:has-text("Reeks aanmaken")')
  await p.waitForSelector('text=Type: Werfvergadering')
  const ser = await q("select id from meeting_series where project_id=$1 and code='WV'", [DEMO])
  check(ser.length === 1 && (await q('select count(*)::int n from series_topics where series_id=$1', [ser[0].id]))[0].n === 7, 'Series stored with 7 topics copied')
  await shot(p, 'reeksen')

  // 3. New meeting -> meeting page, number and attendees filled in by the database
  const wv = p.locator('section', { has: p.locator('h2:has-text("Werfvergadering")') })
  await wv.locator('button:has-text("+ Nieuwe vergadering")').click()
  check((await wv.locator('label:has-text("Plaats") >> input').inputValue()) === 'Werfkeet', 'Location prefilled from the series')
  await wv.locator('button:has-text("Vergadering aanmaken")').click()
  await p.waitForSelector('h1:has-text("Werfvergadering WV-01")')
  await settle(p)
  check(await p.isVisible('text=Concept'), 'New meeting is Concept')
  check(await p.isVisible('text=(2 aanwezig)'), 'Default attendees copied (2 present)')
  check((await p.locator('section h2').allTextContents()).filter((t) => /^\d+\. /.test(t)).length === 7, 'Minutes show 7 agenda topics')

  // 4. Keyboard flow in topic 2 (Planning)
  const planning = section(p, '2. Planning')
  const newInput = planning.locator('input[data-new-item]')
  await newInput.fill('Planning besproken met de klant')
  await newInput.press('Enter')
  await planning.locator('text=WV-01-01').waitFor()
  check(await p.evaluate(() => document.activeElement?.hasAttribute('data-new-item')), 'After Enter the cursor stays in the new-item field')
  await newInput.fill('Kabels bestellen')
  await newInput.press('Control+1')
  check((await planning.locator('div:has(> input[data-new-item]) select').inputValue()) === 'action', 'Ctrl+1 sets the type to Actie')
  await newInput.press('Enter')
  await planning.locator('text=WV-01-02').waitFor()
  check((await q("select a.title from actions a join minute_items i on i.id=a.origin_item_id where i.ref='WV-01-02'"))[0]?.title === 'Kabels bestellen', 'Actie item created an action')
  const meer = section(p, '5. Meerwerken & wijzigingen')
  await meer.locator('input[data-new-item]').fill('Meerwerk buitenverlichting goedgekeurd')
  await meer.locator('input[data-new-item]').press('Control+2')
  await meer.locator('input[data-new-item]').press('Enter')
  await meer.locator('text=WV-01-03').waitFor()
  const lev = section(p, '3. Leveringen & materiaal')
  await lev.locator('input[data-new-item]').fill('Levertijd verdeelbord 8 weken')
  await lev.locator('input[data-new-item]').press('Control+4')
  await lev.locator('input[data-new-item]').press('Enter')
  await lev.locator('text=WV-01-04').waitFor()
  const types = await q("select ref, type from minute_items where ref like 'WV-01-%' order by ref")
  check(types.map((x) => x.type).join(',') === 'info,action,decision,risk', 'Types stored: info, action, decision, risk')
  check((await q("select count(*)::int n from risks r join minute_items i on i.id=r.origin_item_id where i.ref='WV-01-04'"))[0].n === 1, 'Risico item created a risk')

  // 5. Title sync and type change
  const actInput = p.locator('input[aria-label="Punt WV-01-02"]')
  await actInput.fill('Kabels en wartels bestellen')
  await actInput.press('Enter')
  await settle(p)
  check(await dbEventually("select a.title from actions a join minute_items i on i.id=a.origin_item_id where i.ref='WV-01-02'", [], (r) => r[0].title === 'Kabels en wartels bestellen'), 'Editing the item title updates its action')
  await p.locator('[data-item="WV-01-01"] select').first().selectOption('action')
  await settle(p)
  await p.locator('[data-item="WV-01-01"] >> text=Eigenaar').waitFor()
  check((await q("select count(*)::int n from actions a join minute_items i on i.id=a.origin_item_id where i.ref='WV-01-01'"))[0].n === 1, 'Info -> Actie via the type list creates an action')

  // 6. Issue is refused while actions lack owner/deadline
  await p.click('button:has-text("Notulen uitgeven")')
  await p.waitForSelector('text=Elke actie heeft een eigenaar en een deadline nodig')
  check(await p.isVisible('text=WV-01-01, WV-01-02'), 'Refusal names the incomplete actions')
  for (const ref of ['WV-01-01', 'WV-01-02']) {
    const row = p.locator(`[data-item="${ref}"]`)
    await row.locator('label:has-text("Eigenaar") >> select').selectOption({ label: 'Chris Contractor (Contractor Co)' })
    await settle(p)
    await row.locator('label:has-text("Deadline") >> input').fill('2027-01-15')
    await settle(p)
  }
  const dl = p.locator('[data-item="WV-01-02"] label:has-text("Deadline") >> input')
  await p.waitForFunction((el) => el.value === '2027-01-15', await dl.elementHandle(), { timeout: 5000 }).catch(() => {})
  check((await dl.inputValue()) === '2027-01-15', 'Saved deadline shown in the date field')
  check(await dbEventually("select count(*)::int n from actions a join minute_items i on i.id=a.origin_item_id where i.ref like 'WV-01-%' and a.owner_member_id is not null and a.due_date='2027-01-15'", [], (r) => r[0].n === 2), 'Owner and deadline stored on both actions')

  // 7. Delete an item while draft
  await section(p, '7. Varia').locator('input[data-new-item]').fill('Typfout punt')
  await section(p, '7. Varia').locator('input[data-new-item]').press('Enter')
  await p.locator('text=WV-01-05').waitFor()
  await p.locator('[data-item="WV-01-05"] button[title="Punt verwijderen"]').click()
  await settle(p)
  check(await dbEventually("select count(*)::int n from minute_items where title='Typfout punt'", [], (r) => r[0].n === 0), 'Item deleted while the minutes are draft')

  // 8. Paste-and-split
  await p.click('text=📋 Notities plakken')
  await p.fill('textarea[placeholder="Plak hier…"]', 'Veiligheid\n- Geen incidenten, LMRA uitgevoerd\nKeuring:\n- Actie: keurder vastleggen\n  - liefst week 12\n- Beslissing: keuring na oplevering verlichting')
  await p.waitForSelector('text=kop: "Keuring:"')
  await shot(p, 'plakken')
  await p.click('button:has-text("Toevoegen aan de notulen")')
  await p.locator('text=keurder vastleggen').first().waitFor()
  await dbEventually("select count(*)::int n from minute_items where title like 'keuring na oplevering%'", [], (r) => r[0].n === 1)
  const pasted = await q("select topic_no, type, title, body from minute_items where title in ('Geen incidenten, LMRA uitgevoerd','keurder vastleggen','keuring na oplevering verlichting') order by item_no")
  check(pasted.length === 3 && pasted.map((x) => `${x.topic_no}:${x.type}`).join(',') === '1:info,6:action,6:decision', 'Pasted notes land in topics 1 and 6 with the right types')
  check(pasted[1].body === '- liefst week 12', 'Indented line becomes the explanation')
  // the pasted action also needs an owner + deadline before issuing
  const pastedRef = (await q("select ref from minute_items where title='keurder vastleggen'"))[0].ref
  const prow = p.locator(`[data-item="${pastedRef}"]`)
  await prow.locator('label:has-text("Eigenaar") >> select').selectOption({ label: 'Alex Admin (Delaport)' })
  await settle(p)
  await prow.locator('label:has-text("Deadline") >> input').fill('2027-03-19')
  await settle(p)

  // 9. Attendance, then issue
  await p.click('summary:has-text("Aanwezigheid")')
  const chris = p.locator('select[aria-label="Aanwezigheid Chris Contractor"]')
  await chris.selectOption('excused')
  await settle(p)
  check(await p.locator('text=(1 aanwezig, 1 andere)').waitFor({ timeout: 5000 }).then(() => true, () => false), 'Attendance change reflected in the summary')
  await p.click('button:has-text("Notulen uitgeven")')
  await p.waitForSelector('text=De notulen zijn uitgegeven')
  check(await p.locator('h1 + div strong:text-is("Uitgegeven")').waitFor({ timeout: 5000 }).then(() => true, () => false), 'Meeting issued')
  check(await p.locator('input[aria-label="Punt WV-01-02"]').isDisabled(), 'Issued minutes are read-only')
  check(await dbEventually("select issued_by from meetings where series_id=$1 and number=1", [ser[0].id], (r) => r[0].issued_by === USERS.ward.id), 'issued_by stamped')
  await shot(p, 'uitgegeven')
  await p.click('button:has-text("Terug naar concept")')
  await p.waitForSelector('text=De notulen staan terug op concept')
  check(!(await p.locator('input[aria-label="Punt WV-01-02"]').isDisabled()), 'Reopened minutes editable again (project admin)')
  await p.click('button:has-text("Notulen uitgeven")')
  await p.waitForSelector('text=De notulen zijn uitgegeven')

  // 10. Second meeting: Vorige keer + preparation
  await p.click('text=← Vergaderingen')
  check(await p.locator('h1:has-text("Vergaderingen")').waitFor({ timeout: 5000 }).then(() => true, () => false), '"← Vergaderingen" goes back to the meetings list')
  await wv.locator('button:has-text("+ Nieuwe vergadering")').click()
  await wv.locator('input[type=date]').fill('2027-01-08')
  await wv.locator('button:has-text("Vergadering aanmaken")').click()
  await p.waitForSelector('h1:has-text("Werfvergadering WV-02")')
  await settle(p)
  const plan2 = section(p, '2. Planning')
  check((await plan2.textContent()).includes('Vorige keer') && (await plan2.textContent()).includes('Kabels en wartels bestellen'), '"Vorige keer" shows the previous minutes of the topic')
  check(await p.isVisible('text=(2 aanwezig)'), 'Attendees copied from the previous meeting, reset to Aanwezig')
  await p.click('button:has-text("Voorbereiding")')
  await p.waitForSelector('h2:has-text("Open acties")')
  const prep = await p.locator('body').textContent()
  check(prep.includes('Open acties (3)') && prep.includes('WV-01-02') && !prep.includes('WPM-01-02'), 'Preparation: open actions of this series only')
  await p.check('text=Toon alle open acties van het project')
  check((await p.locator('body').textContent()).includes('WPM-01-02'), 'Preparation: toggle shows all project actions')
  check(prep.includes('Vorige vergadering (WV-01') && prep.includes('Meerwerk buitenverlichting goedgekeurd'), 'Preparation: previous minutes listed')
  await shot(p, 'voorbereiding')

  // 11. Legacy series without topics still works
  await p.goto(`${APP}#/projects/${DEMO}/meetings`)
  await p.click('text=WPM-02')
  await p.waitForSelector('h1:has-text("WPM-02")')
  await settle(p)
  check(await p.isVisible('section h2:text-is("Notulen")'), 'Series without topics: one "Notulen" section')
  check(p.errors.length === 0, 'Ward: no browser console errors' + (p.errors.length ? ': ' + p.errors.join(' | ') : ''))
  await p.context().close()

  // 12. Sam (staff, editor of P2): no new series button
  const s = await as(browser, 'sam')
  await s.goto(`${APP}#/projects/00000000-0000-0000-0000-000000000002/meetings`)
  await s.waitForSelector('h1:has-text("Vergaderingen")')
  check(!(await s.isVisible('text=+ Nieuwe vergaderreeks')) && (await s.isVisible('text=Een projectbeheerder maakt de reeksen aan')), 'Editor cannot create a series')
  check(s.errors.length === 0, 'Sam: no browser console errors')
  await s.context().close()

  await browser.close()
  await pool.end()
  console.log(results.join('\n'))
  console.log(process.exitCode ? 'PHASE 5 UI TEST FAILED' : `Phase 5 UI test: ${results.length} checks passed`)
})().catch(async (e) => {
  try { await global.cur.screenshot({ path: SHOTS + '/zz-failure.png', fullPage: true }) } catch (x) {}
  console.log(results.join('\n'))
  console.error('UI TEST ERROR:', e.message.split('\n')[0])
  process.exit(1)
})
