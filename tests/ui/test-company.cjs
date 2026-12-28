// Drives the real app (vite dev) against the shim + local Postgres, as three users.
const { chromium } = require('playwright')
const { Pool } = require('pg')
const APP = 'http://localhost:5199/pm-tool/'
const SHOTS = __dirname + '/output/company'
const pool = new Pool({ host: (process.env.PMTOOL_E2E_DIR || '/tmp/pmtool-e2e') + '/sock', port: 54330, user: 'postgres', database: 'e2e' })
const USERS = {
  ward: { id: 'aaaaaaaa-0000-0000-0000-000000000001', email: 'ward@example.com' },
  sam: { id: 'aaaaaaaa-0000-0000-0000-000000000002', email: 'sam@example.com' },
  nina: { id: 'aaaaaaaa-0000-0000-0000-000000000004', email: 'nina@example.com' },
}
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
function session(u) {
  const exp = Math.floor(Date.now() / 1000) + 86400
  const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: u.id, email: u.email, role: 'authenticated', exp })}.sig`
  return {
    access_token: token,
    refresh_token: 'r',
    token_type: 'bearer',
    expires_in: 86400,
    expires_at: exp,
    user: { id: u.id, email: u.email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} },
  }
}
let n = 0
const results = []
function check(cond, label) {
  results.push(`${cond ? 'OK  ' : 'FAIL'} ${label}`)
  if (!cond) process.exitCode = 1
}
const q = async (sql, v) => (await pool.query(sql, v)).rows

async function as(browser, who) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } })
  const page = await ctx.newPage()
  page.errors = []
  page.on('pageerror', (e) => page.errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && page.errors.push(m.text()))
  await ctx.addInitScript((s) => localStorage.setItem('sb-localhost-auth-token', JSON.stringify(s)), session(USERS[who]))
  page.on('dialog', (d) => d.accept())
  return page
}
const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${String(++n).padStart(2, '0')}-${name}.png`, fullPage: true })
const go = async (page, hash) => {
  await page.goto(APP + '#' + hash)
  await page.waitForLoadState('networkidle')
}

;(async () => {
  require('fs').mkdirSync(SHOTS, { recursive: true })
  const browser = await chromium.launch()

  // --- Nina: logged in, no company role ---------------------------------------
  let p = await as(browser, 'nina')
  await go(p, '/projects')
  await p.waitForSelector('text=nog geen bedrijfsrol')
  check(await p.isVisible('text=nog geen bedrijfsrol'), 'Nina (no role): notice about missing company role')
  check(!(await p.isVisible('text=+ Nieuw project')), 'Nina: no "+ Nieuw project" button')
  check(!(await p.isVisible('nav >> text=Klanten')), 'Nina: no admin navigation')
  await shot(p, 'nina-geen-rol')
  await go(p, '/clients')
  check(await p.isVisible('text=Geen toegang'), 'Nina: /clients shows "Geen toegang"')
  await p.context().close()

  // --- Ward: company admin ----------------------------------------------------
  p = await as(browser, 'ward')
  await go(p, '/projects')
  await p.waitForSelector('h1:has-text("Projecten")')
  check(await p.isVisible('text=Demo Project') && (await p.isVisible('text=Second project')), 'Ward sees both projects (admin reads all)')
  check(await p.isVisible('nav >> text=Gebruikers'), 'Ward: Gebruikers link visible')
  await shot(p, 'ward-projecten')

  // Klanten: add a client
  await p.click('nav >> text=Klanten')
  await p.click('text=+ Nieuwe klant')
  await p.fill('form >> label:has-text("Naam") >> input', 'Bouwbedrijf Y')
  await p.fill('form >> label:has-text("Btw-nummer") >> input', 'BE0123.456.789')
  await p.click('button:has-text("Opslaan")')
  await p.waitForSelector('td:has-text("Bouwbedrijf Y")')
  check((await q("select count(*)::int n from clients where name='Bouwbedrijf Y'"))[0].n === 1, 'Ward adds client "Bouwbedrijf Y" (stored)')
  await shot(p, 'ward-klanten')

  // Contacten: one Firma field. A non-client firm stays text; a client name (any case) links the client.
  await p.click('nav >> text=Contacten')
  await p.click('text=+ Nieuw contact')
  await p.fill('form >> label:has-text("Naam") >> input', 'Arne Architect')
  await p.fill('form >> label:has-text("Firma") >> input', 'Studio A')
  check(await p.isVisible('text=Geen klant: wordt bewaard als firmanaam'), 'Firma not a client: shown as plain firm name')
  check((await p.locator('form select').count()) === 0, 'Contact form has no separate Klant field any more')
  await p.fill('form >> label:has-text("Functie") >> input', 'Architect')
  await p.fill('form >> label:has-text("E-mail") >> input', 'arne@studio-a.be')
  await p.click('button:has-text("Opslaan")')
  await p.waitForSelector('td:has-text("Arne Architect")')
  await p.click('text=+ Nieuw contact')
  await p.fill('form >> label:has-text("Naam") >> input', 'Bert Bouwheer')
  await p.fill('form >> label:has-text("Firma") >> input', 'bouwbedrijf y')
  check(await p.isVisible('text=gekoppeld aan klant Bouwbedrijf Y'), 'Firma matching a client (other case): linked to the client')
  await p.click('button:has-text("Opslaan")')
  await p.waitForSelector('td:has-text("Bert Bouwheer")')
  const bert = await q("select c.company, c.client_id = k.id as linked from contacts c join clients k on k.name='Bouwbedrijf Y' where c.full_name='Bert Bouwheer'")
  check(bert.length === 1 && bert[0].linked && bert[0].company === 'Bouwbedrijf Y', 'Client contact stored with client_id and the client name as firm')
  const arne = await q("select company, client_id from contacts where full_name='Arne Architect'")
  check(arne[0].company === 'Studio A' && arne[0].client_id === null, 'Non-client contact stored as text, no client_id')
  const bertRow = p.locator('tr', { has: p.locator('td:has-text("Bert Bouwheer")') })
  check((await bertRow.textContent()).includes('Bouwbedrijf Y') && (await bertRow.textContent()).includes('klant'), 'List shows one Firma column with "klant" label')
  await p.fill('input[type=search]', 'studio')
  check(await p.isVisible('td:has-text("Arne Architect")'), 'Contacten: search on firm finds the contact')
  await p.fill('input[type=search]', 'zzz')
  check(await p.isVisible('text=Geen contacten gevonden'), 'Contacten: search without match shows message')
  await p.fill('input[type=search]', '')
  await shot(p, 'ward-contacten')

  // Gebruikers: give Nina the staff role; own role select disabled
  await p.click('nav >> text=Gebruikers')
  await p.waitForSelector('td:has-text("nina@example.com")')
  check(await p.isVisible('text=1 gebruiker(s) wachten op een rol'), 'Gebruikers: pending user counted')
  const ninaRow = p.locator('tr', { has: p.locator('td:has-text("nina@example.com")') })
  await ninaRow.locator('select').selectOption('staff')
  await p.waitForTimeout(500)
  check((await q("select company_role from profiles where email='nina@example.com'"))[0].company_role === 'staff', 'Ward sets Nina to Medewerker (stored)')
  const wardRow = p.locator('tr', { has: p.locator('td:has-text("ward@example.com")') })
  check(await wardRow.locator('select').isDisabled(), 'Own role select is disabled (no self-lockout)')
  await shot(p, 'ward-gebruikers')

  // Vergadertypes: 7 seeded types; rename, add (next number), deactivate, new type
  await p.click('nav >> text=Vergadertypes')
  await p.waitForSelector('h2:has-text("Werfvergadering")')
  check((await p.locator('main section').count()) === 7, 'Vergadertypes: 7 seeded types shown')
  const wv = p.locator('section', { has: p.locator('h2:has-text("Werfvergadering")') })
  check((await wv.textContent()).includes('3.Leveringen & materiaal'), 'Werfvergadering topic 3 = Leveringen & materiaal')
  await wv.locator('input[placeholder="Nieuw agendapunt"]').fill('Afval & sortering')
  await wv.locator('button:has-text("+ Agendapunt")').click()
  await p.waitForSelector('li:has-text("Afval & sortering")')
  check((await wv.textContent()).includes('8.Afval & sortering'), 'New topic gets the next number (8)')
  const tm = p.locator('section', { has: p.locator('h2:has-text("Teammeeting")') })
  const varia = tm.locator('li', { hasText: 'Varia' })
  await varia.locator('button:has-text("Hernoemen")').click()
  await tm.locator('li input').fill('Varia & rondvraag')
  await tm.locator('li button:has-text("Opslaan")').click()
  await p.waitForSelector('li:has-text("Varia & rondvraag")')
  const tmVaria = await q("select x.topic_no, x.name from meeting_type_topics x join meeting_types t on t.id = x.meeting_type_id where t.code='TM' and x.name like 'Varia%'")
  check(tmVaria.length === 1 && tmVaria[0].topic_no === 7 && tmVaria[0].name === 'Varia & rondvraag', 'Rename keeps the topic number (TM 7)')
  const voert = tm.locator('li', { hasText: 'Voertuigen' })
  await voert.locator('button:has-text("Uitschakelen")').click()
  await p.waitForFunction(() => !document.body.innerText.includes('Voertuigen & gereedschap'))
  check(!(await tm.textContent()).includes('Voertuigen'), 'Deactivated topic hidden by default')
  await p.check('text=Toon ook niet-actieve types en agendapunten')
  check((await tm.textContent()).includes('Voertuigen & gereedschap (niet actief)'), 'Deactivated topic visible as "niet actief" when asked')
  await p.uncheck('text=Toon ook niet-actieve types en agendapunten')
  await p.click('text=+ Nieuw vergadertype')
  await p.fill('form >> label:has-text("Naam") >> input', 'Veiligheidsoverleg')
  await p.fill('form >> label:has-text("Code") >> input', 'vv')
  await p.selectOption('form >> label:has-text("Voor projecten") >> select', 'team')
  await p.fill('form >> textarea', 'Incidenten\nInspecties\nVaria')
  await p.click('button:has-text("Vergadertype aanmaken")')
  await p.waitForSelector('h2:has-text("Veiligheidsoverleg")')
  const vv = await q("select string_agg(x.topic_no || '=' || x.name, ', ' order by x.topic_no) s from meeting_type_topics x join meeting_types t on t.id = x.meeting_type_id where t.code='VV'")
  check(vv[0].s === '1=Incidenten, 2=Inspecties, 3=Varia', 'New type with topics numbered 1-3 in order (code upper-cased)')
  await shot(p, 'ward-vergadertypes')

  // New client project: without client -> Dutch error; with client -> created
  await p.click('nav >> text=Projecten')
  await p.click('text=+ Nieuw project')
  await p.selectOption('form >> label:has-text("Soort") >> select', 'client')
  await p.fill('form >> label:has-text("Code") >> input', 'KY')
  await p.fill('form >> label:has-text("Naam") >> input', 'Klant: Bouwbedrijf Y')
  await p.fill('form >> label:has-text("Jouw naam") >> input', 'Ward')
  await p.click('button:has-text("Project aanmaken")')
  check(await p.isVisible('text=Een klantproject moet aan een klant gekoppeld zijn'), 'Client project without client: Dutch error')
  await p.selectOption('form select:has(option:text-is("Bouwbedrijf Y"))', { label: 'Bouwbedrijf Y' })
  await p.click('button:has-text("Project aanmaken")')
  await p.waitForSelector('nav >> text=Instellingen')
  check(await p.isVisible('text=Klant: Bouwbedrijf Y') && (await p.isVisible('nav >> text=Klant')), 'Client project created, shell shows kind "Klant"')
  check(!(await p.isVisible('nav >> text=Risico\'s')), 'New project: Risks hidden (risk register off by default)')
  await shot(p, 'ward-klantproject')

  // Instellingen: switch the risk register on
  await p.click('nav >> text=Instellingen')
  await p.check('text=Risicoregister gebruiken')
  await p.click('button:has-text("Opslaan")')
  await p.waitForSelector('nav >> text=Risico\'s')
  check(await p.isVisible('nav >> text=Risico\'s'), 'Instellingen: enabling risk register shows Risks in the menu')
  check(await p.isVisible('text=Opgeslagen.'), 'Instellingen: "Opgeslagen." stays visible after saving')
  check((await q("select risks_enabled from projects where code='KY'"))[0].risks_enabled === true, 'risks_enabled stored')
  await shot(p, 'ward-instellingen')

  // Team: add a member from the address book
  await p.click('nav >> text=Team')
  await p.click('text=+ Teamlid toevoegen')
  await p.selectOption('form >> label:has-text("Kies uit adresboek") >> select', { label: 'Arne Architect (Studio A)' })
  check((await p.inputValue('form >> label:has-text("E-mail") >> input')) === 'arne@studio-a.be', 'Picking a contact fills e-mail')
  await p.click('form >> button:has-text("Toevoegen")')
  await p.waitForSelector('td:has-text("Arne Architect")')
  const linked = await q("select pm.contact_id is not null as linked from project_members pm join projects p on p.id=pm.project_id where p.code='KY' and pm.name='Arne Architect'")
  check(linked.length === 1 && linked[0].linked, 'Team member stored with contact_id')
  await shot(p, 'ward-team')
  check(p.errors.length === 0, 'Ward session: no browser console errors' + (p.errors.length ? ': ' + p.errors.join(' | ') : ''))
  await p.context().close()

  // --- Sam: staff -------------------------------------------------------------
  p = await as(browser, 'sam')
  await go(p, '/projects')
  await p.waitForSelector('h1:has-text("Projecten")')
  check(await p.isVisible('text=Second project') && !(await p.isVisible('text=Demo Project')), 'Sam (staff) sees only his own project')
  check(!(await p.isVisible('nav >> text=Gebruikers')), 'Sam: no Gebruikers link')
  await go(p, '/clients')
  await p.waitForSelector('td:has-text("Bouwbedrijf Y")')
  check(!(await p.isVisible('text=+ Nieuwe klant')), 'Sam reads clients but cannot add one')
  await go(p, '/users')
  check(await p.isVisible('text=Alleen een beheerder kan gebruikers beheren'), 'Sam: /users refused')
  await go(p, '/meeting-types')
  await p.waitForSelector('h2:has-text("Werfvergadering")')
  check((await p.locator('button:has-text("Hernoemen")').count()) === 0 && !(await p.isVisible('text=+ Nieuw vergadertype')), 'Sam reads meeting types but cannot edit')
  await go(p, '/contacts')
  await p.waitForSelector('td:has-text("Arne Architect")')
  const arneRow = p.locator('tr', { has: p.locator('td:has-text("Arne Architect")') })
  check((await arneRow.locator('button:has-text("Bewerken")').count()) === 0, "Sam cannot edit a contact someone else added")
  await shot(p, 'sam-contacten')
  check(p.errors.length === 0, 'Sam session: no browser console errors' + (p.errors.length ? ': ' + p.errors.join(' | ') : ''))
  await p.context().close()

  await browser.close()
  await pool.end()
  console.log(results.join('\n'))
  console.log(process.exitCode ? 'UI TEST FAILED' : `UI test: ${results.length} checks passed`)
})().catch(async (e) => {
  console.log(results.join('\n'))
  console.error('UI TEST ERROR:', e.message)
  process.exit(1)
})
