// Phase 8 UI test: user names (prompt, Mijn profiel, Gebruikers, login picker), Dutch labels,
// and the layout on a tablet and a phone (no sideways scrolling, project menu as tabs).
const { chromium } = require('playwright')
const { Pool, types } = require('pg')
types.setTypeParser(1082, (v) => v) // DATE as 'YYYY-MM-DD'
const APP = 'http://localhost:5199/pm-tool/'
const SHOTS = __dirname + '/output/design'
const DEMO = '00000000-0000-0000-0000-000000000001'
const WPM2 = '00000000-0000-0000-0000-000000000032'
const pool = new Pool({ host: (process.env.PMTOOL_E2E_DIR || '/tmp/pmtool-e2e') + '/sock', port: 54330, user: 'postgres', database: 'e2e' })
const USERS = {
  ward: { id: 'aaaaaaaa-0000-0000-0000-000000000001', email: 'ward@example.com' },
  nina: { id: 'aaaaaaaa-0000-0000-0000-000000000004', email: 'nina@example.com' },
  olga: { id: 'aaaaaaaa-0000-0000-0000-000000000003', email: 'olga@example.com' },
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
async function asSize(browser, who, viewport) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 })
  const page = await ctx.newPage()
  page.errors = []
  page.on('pageerror', (e) => page.errors.push(e.message))
  await ctx.addInitScript((s) => localStorage.setItem('sb-localhost-auth-token', JSON.stringify(s)), session(USERS[who]))
  return page
}
const overflow = (p) => p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)

;(async () => {
  require('fs').mkdirSync(SHOTS, { recursive: true })
  const browser = await chromium.launch()
  const p = await as(browser, 'ward')
  global.cur = p

  // 1. No name yet: the header shows the e-mail and asks for a name
  await p.goto(`${APP}#/projects`)
  await p.waitForSelector('h1:has-text("Projecten")')
  check((await p.locator('.app-header .user a').textContent()) === 'ward@example.com', 'Header shows the e-mail while the name is empty')
  check(await p.isVisible('text=Je naam is nog niet ingevuld'), 'Prompt to fill in the name')
  check(await p.isVisible('.app-header >> text=Afmelden') && (await p.locator('text=Sign out').count()) === 0, 'Header in Dutch: Afmelden')
  await shot(p, 'projecten')

  // 2. Mijn profiel: name saved in the profile and in the project teams
  await p.click('text=Vul je naam in')
  await p.waitForSelector('h1:has-text("Mijn profiel")')
  await p.fill('input[aria-label="Naam"]', 'Ward Test')
  await p.click('button:has-text("Opslaan")')
  await p.locator('text=Opgeslagen.').waitFor()
  check(await dbEventually("select full_name from profiles where email = 'ward@example.com'", [], (r) => r[0].full_name === 'Ward Test'), 'Name stored in the profile')
  check(await dbEventually("select name from project_members where profile_id = $1", [USERS.ward.id], (r) => r.length > 0 && r.every((x) => x.name === 'Ward Test')), 'Name copied to own team rows')
  await p.locator('.app-header .user a:has-text("Ward Test")').waitFor()
  check((await p.locator('text=Je naam is nog niet ingevuld').count()) === 0, 'Header shows the name; prompt gone')

  // 3. Gebruikers: admin names a colleague
  await p.click('.app-header >> text=Gebruikers')
  await p.waitForSelector('h1:has-text("Gebruikers")')
  const sam = p.locator('input[aria-label="Naam sam@example.com"]')
  await sam.fill('Sam Peeters')
  await sam.press('Enter')
  check(await dbEventually("select full_name from profiles where email = 'sam@example.com'", [], (r) => r[0].full_name === 'Sam Peeters'), 'Admin sets a colleague\'s name on Gebruikers')
  await shot(p, 'gebruikers')

  // 4. Team: link a login by picking a colleague by name; labels in Dutch
  await q("insert into project_members (project_id, name, email) values ($1, 'Olga extern', 'olga@example.com')", [DEMO])
  await q("update profiles set full_name = 'Olga Janssens' where email = 'olga@example.com'")
  await p.goto(`${APP}#/projects/${DEMO}/team`)
  await p.waitForSelector('h1:has-text("Team")')
  check(await p.isVisible('th:has-text("Naam")') && await p.isVisible('th:has-text("Rechten")'), 'Team page in Dutch')
  await p.locator('tr', { hasText: 'Olga extern' }).locator('button:has-text("Login koppelen")').click()
  const pick = p.locator('select[aria-label="Login"]')
  await pick.locator('option', { hasText: 'Olga Janssens' }).waitFor({ state: 'attached' })
  check((await pick.inputValue()) === USERS.olga.id, 'Login with the same e-mail is suggested, shown by name')
  await p.click('button:text-is("Koppelen")')
  check(await dbEventually("select profile_id, access_level from project_members where name = 'Olga extern'", [], (r) => r[0].profile_id === USERS.olga.id && r[0].access_level === 'editor'), 'Team member linked to the login as Bewerker')
  await shot(p, 'team')
  // every login is now in the team: the picker explains instead of showing an empty list
  await q("insert into project_members (project_id, name) values ($1, 'Zonder login')", [DEMO])
  for (const u of Object.values(USERS)) {
    await q("insert into project_members (project_id, name, email, profile_id) select $1, $2, $2, $3 where not exists (select 1 from project_members where project_id = $1 and profile_id = $3)", [DEMO, u.email, u.id])
  }
  await q("insert into project_members (project_id, name, email, profile_id) select $1, email, email, id from profiles p where not exists (select 1 from project_members m where m.project_id = $1 and m.profile_id = p.id)", [DEMO])
  await p.reload()
  await p.locator('tr', { hasText: 'Zonder login' }).locator('button:has-text("Login koppelen")').click()
  check(await p.locator('text=Er is geen login om te koppelen').waitFor({ timeout: 5000 }).then(() => true, () => false), 'No login left to link: the picker says why')

  // 5. Project menu in Dutch; the project opens on Vergaderingen
  await p.goto(`${APP}#/projects/${DEMO}`)
  await p.waitForSelector('h1:has-text("Vergaderingen")')
  const menu = await p.locator('.project-nav .links a').allTextContents()
  check(menu.join(',') === "Vergaderingen,Acties,Beslissingen,Risico's,Team,Dashboard,Instellingen", `Project menu in Dutch (${menu.join(',')})`)
  check(await p.isVisible('text=← Alle projecten'), 'Back link in Dutch')
  check(p.errors.length === 0, `No browser errors (${p.errors.join(' | ')})`)

  // 6. Tablet and phone: no sideways scrolling, menu as tabs
  for (const [label, viewport] of [['tablet', { width: 820, height: 1180 }], ['telefoon', { width: 390, height: 844 }]]) {
    const t = await asSize(browser, 'ward', viewport)
    for (const [name, path, ready] of [
      ['projecten', '#/projects', 'h1:has-text("Projecten")'],
      ['vergadering', `#/projects/${DEMO}/meetings/${WPM2}`, 'h1:has-text("WPM-02")'],
      ['acties', `#/projects/${DEMO}/actions`, 'h1:has-text("Acties")'],
      ['risicos', `#/projects/${DEMO}/risks`, 'h1:has-text("Risico")'],
      ['team', `#/projects/${DEMO}/team`, 'h1:has-text("Team")'],
    ]) {
      await t.goto(APP + path)
      await t.waitForSelector(ready)
      await settle(t)
      if (name === 'vergadering') {
        await t.click('button:has-text("Notulen")')
        await settle(t)
      }
      check((await overflow(t)) <= 0, `${label}: ${name} fits the screen width`)
      await t.screenshot({ path: `${SHOTS}/${label}-${name}.png`, fullPage: true })
    }
    const nav = await t.locator('.project-nav .links').evaluate((el) => getComputedStyle(el).flexDirection)
    check(nav === 'row', `${label}: project menu shown as tabs`)
    check(t.errors.length === 0, `${label}: no browser errors (${t.errors.join(' | ')})`)
  }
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
