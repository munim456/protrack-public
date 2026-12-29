// Drives the built site as five real accounts against a local Supabase (npm run db). Usage: node tests/e2e.mjs <site url> <database url>
import { chromium } from 'playwright'
import { execFileSync } from 'node:child_process'
const [SITE, DB] = process.argv.slice(2), b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox'] })
// Creates test accounts, so it must never run on a site that uses the live database.
const js = (await (await fetch(SITE)).text()).match(/src="([^"]+\.js)"/)[1]
if (/https:\/\/[a-z]{20}\.supabase\.co/.test(await (await fetch(new URL(js, SITE + '/'))).text())) { console.log('This site uses a live database. Build it with .env.local pointing at the local one.'); process.exit(1) }
let bad = 0; const ok = (n, v) => { if (!v) bad++; console.log(v ? 'PASS' : 'FAIL', n) }, errs = []
const sql = q => execFileSync('psql', [DB, '-qAtXc', q]).toString().trim()
const shot = (p, n) => p.screenshot({ path: `shots/${n}.png` })
const phone = { width: 390, height: 844 }, desk = { width: 1440, height: 900 }
async function person(name, job, viewport) {
  const p = await (await b.newContext({ viewport, timezoneId: 'America/New_York' })).newPage(); p.setDefaultTimeout(6000)
  // The owner's computer clock is 30 hours slow, and the site must still show the right day.
  if (name === 'Owner Test') await p.addInitScript(() => { const n = Date.now; Date.now = () => n() - 30 * 36e5 })
  p.on('pageerror', e => errs.push(name + ': ' + e.message)); p.on('dialog', d => { errs.push(name + ' dialog'); d.dismiss() })
  await p.goto(SITE + '/create-account'); await p.getByLabel('Full name').fill(name); await p.getByLabel('Your job').selectOption({ label: job })
  await p.getByLabel('Email').fill(name.split(' ')[0].toLowerCase() + '@example.test'); await p.getByLabel('Password', { exact: true }).fill('factory-test-1'); await p.getByLabel('Password again').fill('factory-test-1')
  if (name === 'Owner Test') { await shot(p, 'signup') }
  await p.getByRole('button', { name: 'Create account' }).click(); await p.getByText('Waiting for the owner').waitFor(); return p
}
const wide = async (p, n) => ok('fits the screen: ' + n, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
try {
  const o = await person('Owner Test', 'Manager', desk)
  ok('no admin on the form', await o.evaluate(() => true) && sql("select count(*) from public.staff where role is not null") === '0')
  sql("select private.make_owner('owner@example.test')"); await o.reload(); await o.getByRole('link', { name: 'Daily totals' }).waitFor()
  const [m, d, pr, h] = await Promise.all([person('Manager Test', 'Manager', phone), person('Designer Test', 'Designer', phone), person('Printer Test', 'Printer Operator', phone), person('Heat <b>Test', 'Heatpress Operator', phone)])
  await shot(d, 'waiting'); await o.getByRole('link', { name: 'Staff' }).click(); await o.getByRole('button', { name: 'Approve' }).nth(3).waitFor(); await shot(o, 'staff-wait')
  for (let i = 4; i > 0; i--) { await o.getByRole('button', { name: 'Approve' }).first().click(); await o.waitForFunction(n => [...document.querySelectorAll('button')].filter(x => x.textContent === 'Approve').length < n, i) }
  await Promise.all([m, d, pr, h].map(p => p.getByRole('group', { name: 'Show' }).waitFor({ timeout: 9000 }))); ok('approved staff get in without reloading', true)
  ok('staff have no owner pages', await m.locator('nav').count() === 0 && await d.locator('nav').count() === 0)
  await d.goto(SITE + '/daily'); await d.getByRole('group', { name: 'Show' }).waitFor(); ok('typing /daily shows orders instead', await d.getByRole('group', { name: 'Show' }).isVisible() && await d.locator('.figures').count() === 0)
  ok('only the manager and owner can add', await d.locator('.add').count() === 0 && await m.locator('.add').count() === 1)
  await m.getByLabel('Customer', { exact: true }).fill('Riverside School 100 pcs, hilltop club'); await m.getByRole('button', { name: 'Add order' }).click(); ok('missing pieces explained', await m.getByText('Enter the pieces for hilltop club').isVisible())
  await m.getByLabel('Customer', { exact: true }).fill('Riverside School 100 pcs, Hilltop Club 150pcs, Dhaka Runners 1,200'); await m.getByRole('button', { name: 'Add order' }).click(); await m.getByText('3 orders added').waitFor()
  await m.getByLabel('Customer', { exact: true }).fill('<img src=x onerror=alert(1)>'); await m.getByLabel('Pieces').fill('40'); await m.getByLabel('Notes').fill('Navy fabric, white print'); await m.getByRole('button', { name: 'Add order' }).click()
  await d.locator('.rows > li').nth(3).waitFor({ timeout: 9000 }); ok('orders reach the designer live', true); ok('text is never code', await d.locator('main img').count() === 0)
  ok('printer has nothing yet', await pr.getByText('All caught up').isVisible())
  // lost connection while adding: retry must not duplicate
  let drop = true; await m.route('**/rpc/add_order', async r => { if (drop) { drop = false; await r.fetch(); await r.abort() } else await r.continue() })
  await m.getByLabel('Customer', { exact: true }).fill('Retry Co'); await m.getByLabel('Pieces').fill('7'); await m.getByRole('button', { name: 'Add order' }).click(); await m.locator('.add .error').waitFor()
  await m.getByRole('button', { name: 'Add order' }).click(); await m.getByText('Retry Co added').waitFor(); ok('retry after a lost connection adds one order', sql("select count(*) from public.orders o join public.customers c on c.id=o.customer_id where c.name='Retry Co'") === '1')
  const row = (p, n) => p.locator('.rows > li', { hasText: n })
  await row(d, 'Riverside').getByRole('button', { name: 'Design done' }).click(); await row(pr, 'Riverside').waitFor({ timeout: 9000 }); ok('design done sends it to the printer live', true)
  await d.getByRole('button', { name: 'Undo' }).click(); await row(d, 'Riverside').waitFor(); ok('designer can undo', true)
  await row(d, 'Riverside').getByRole('button', { name: 'Design done' }).click(); await row(d, 'Hilltop').getByRole('button', { name: 'Design done' }).click(); await row(pr, 'Hilltop').waitFor({ timeout: 9000 })
  await shot(pr, 'printer'); await row(pr, 'Riverside').getByRole('button', { name: 'Print done' }).click(); await row(h, 'Riverside').waitFor({ timeout: 9000 }); await row(h, 'Riverside').getByRole('button', { name: 'Heat press done' }).click()
  await h.getByText('All caught up').waitFor(); await h.getByRole('button', { name: 'Marked today' }).click(); ok('heat press sees what they finished', await row(h, 'Riverside').isVisible()); await h.locator('.toast button').click(); await h.getByText('Nothing marked today').waitFor(); ok('heat press can undo', true)
  await h.getByRole('button', { name: 'To do' }).click(); await row(h, 'Riverside').getByRole('button', { name: 'Heat press done' }).click(); await h.getByText('All caught up').waitFor()
  await d.getByRole('button', { name: 'All open' }).click(); await shot(d, 'designer')
  await row(m, '<img').getByRole('button').first().click(); await m.getByRole('button', { name: 'Edit' }).click(); await m.locator('dialog').getByLabel('Pieces').fill('45'); await m.getByRole('button', { name: 'Save changes' }).click(); await row(m, '45 pcs').waitFor(); ok('manager edits', true)
  await row(m, 'Retry Co').getByRole('button').first().click(); ok('manager cannot mark steps', await m.getByRole('button', { name: /Mark design/ }).count() === 0); await m.getByRole('button', { name: 'Cancel order' }).click(); await m.getByRole('button', { name: 'Cancelled', exact: true }).click(); await row(m, 'Retry Co').waitFor(); ok('manager cancels, order is kept', true)
  await m.getByRole('button', { name: 'Finished' }).click(); await row(m, 'Riverside').waitFor(); ok('finished list', true); await m.getByRole('searchbox').fill('zzz'); await m.getByText('No order matches').waitFor(); await m.getByRole('searchbox').fill('riv'); await row(m, 'Riverside').waitFor(); ok('search finished', true); await m.getByRole('searchbox').fill('')
  await m.getByRole('button', { name: 'In production' }).click(); await m.waitForTimeout(300); await m.evaluate(() => scrollTo(0, 0)); await shot(m, 'manager')
  // on a computer, the side menu carries each person's lists and what is coming to them
  await Promise.all([m, d, pr, h].map(p => p.setViewportSize(desk))); const sd = p => p.locator('.slot')
  await sd(h).getByText('Hilltop Club').waitFor(); ok('heat press sees what is coming, nearest first', /Hilltop Club/.test(await sd(h).locator('.queue li').first().innerText()) && /150 pcs, at print/.test(await sd(h).locator('.queue li').first().innerText()))
  ok('printer sees what is at design', /Coming to you next[\s\S]*Dhaka Runners[\s\S]*at design/.test(await sd(pr).innerText())); ok('designer sees what print has', /Waiting for print[\s\S]*Hilltop Club/.test(await sd(d).innerText()))
  await sd(h).getByRole('button', { name: 'Marked today' }).click(); await row(h, 'Riverside').waitFor(); await sd(h).getByRole('button', { name: 'To do' }).click(); ok('side menu switches lists', await h.getByText('All caught up').isVisible())
  await sd(m).locator('.queue button').first().click(); await m.locator('dialog').getByText(/Order #/).waitFor(); await m.getByRole('button', { name: 'Close' }).click(); ok('manager opens a waiting order from the side', true)
  ok('one set of list buttons at a time', await h.getByRole('button', { name: 'To do' }).count() === 1); await Promise.all([[m, 'side-manager'], [d, 'side-designer'], [pr, 'side-printer'], [h, 'side-heat']].map(([p, n]) => shot(p, n)))
  await Promise.all([m, d, pr, h].map(p => p.setViewportSize(phone)))
  // older days, for the daily page
  ok('owner form is folded away', await o.locator('.add').count() === 0)
  sql(`insert into public.customers(name) values('Old Town FC');
    insert into public.orders(id,customer_id,pieces,order_day,created_at,created_by,design_done_at,design_done_by,print_done_at,print_done_by,press_done_at,press_done_by)
    select gen_random_uuid(),(select id from public.customers where name='Old Town FC'),200+n*70,private.today()-n,now()-n*interval '1 day',u,now()-n*interval '1 day',u,now()-n*interval '1 day',u,case when n<>2 then now()-n*interval '1 day' end,case when n<>2 then u end from generate_series(1,6) n,(select user_id u from public.staff where role='manager') s`)
  // overview: every figure is checked against the database
  await o.getByRole('link', { name: 'Overview' }).click(); await o.locator('.kpis dd').first().waitFor(); await o.locator('.lines', { hasText: 'Old Town FC' }).first().waitFor({ timeout: 9000 })
  const one = q => Number(sql(q)), open = 'public.orders where cancelled_at is null and press_done_at is null', n = t => Number(t.replace(/,/g, ''))
  const k = (await o.locator('.kpis dd').allInnerTexts()).map(n), want = ['order_day=private.today()', 'press_done_at at time zone private.zone()>=private.today()', 'order_day>private.today()-7', 'press_done_at at time zone private.zone()>=private.today()-6'].map(w => one(`select coalesce(sum(pieces),0) from public.orders where cancelled_at is null and ${w}`))
  ok('overview figures match the database ' + k, k.join() === want.join())
  ok('overview line matches the database', n(await o.locator('.floor-top strong').innerText()) === one('select sum(pieces) from ' + open))
  ok('longest wait comes first', /Old Town FC/.test(await o.locator('.lines').first().locator('li').first().innerText()))
  ok('staff work today is shown', /Designer Test[\s\S]*250 pcs/.test(await o.locator('.panel', { hasText: 'Staff today' }).innerText()))
  await o.locator('.cols button').last().hover(); ok('chart shows a day', await o.locator('.tip').getByText('Today').isVisible()); await shot(o, 'overview')
  await row(d, '<img').waitFor(); const was = await o.locator('.stations b').nth(1).innerText(); await d.getByRole('button', { name: 'To do' }).click(); await row(d, '<img').getByRole('button', { name: 'Design done' }).click()
  await o.waitForFunction(w => document.querySelectorAll('.stations b')[1].textContent !== w, was, { timeout: 9000 }); ok('overview updates live', true); await d.locator('.toast button').click(); await o.waitForFunction(w => document.querySelectorAll('.stations b')[1].textContent === w, was, { timeout: 9000 })
  await o.locator('.lines').first().getByRole('button').first().click(); await row(o, 'Old Town').waitFor(); ok('tapping a waiting order opens it in the list', await o.locator('.rows > li').count() === 1)
  // more rows than the server sends at once
  sql(`set session_replication_role=replica; insert into public.orders(id,customer_id,pieces,order_day,created_at,created_by,design_done_at,design_done_by,print_done_at,print_done_by,press_done_at,press_done_by)
    select gen_random_uuid(),(select id from public.customers where name='Old Town FC'),3,private.today()-60,now()-interval '60 days',u,now()-interval '60 days',u,now()-interval '60 days',u,now()-interval '60 days',u from generate_series(1,1100),(select user_id u from public.staff where role='manager') s`)
  await o.getByRole('link', { name: 'Customers' }).click(); const cr = o.locator('.data tbody tr', { hasText: 'Old Town FC' }); await cr.waitFor(); ok('customer totals count every order past 1,000', n(await cr.locator('td').nth(2).innerText()) === one("select sum(pieces) from public.orders o join public.customers c on c.id=o.customer_id where c.name='Old Town FC'") && n(await cr.locator('td').nth(1).innerText()) === 1106)
  await cr.getByRole('button').click(); await o.locator('dialog').getByText('Showing the latest 20').waitFor(); await o.getByRole('button', { name: 'Close' }).click(); await o.getByRole('searchbox').fill('old'); ok('customer search', await o.locator('.data tbody tr').count() === 1); await o.getByRole('searchbox').fill(''); await shot(o, 'customers')
  await o.getByRole('link', { name: 'Orders' }).click(); await row(o, 'Old Town').waitFor(); ok('old open orders are flagged', await o.getByText('2 days old').isVisible()); await o.waitForTimeout(300); await shot(o, 'owner')
  await o.locator('.stations button').nth(1).click(); ok('tapping a step filters', await o.locator('.rows > li').count() === 1 && await row(o, 'Hilltop').isVisible())
  await row(o, 'Hilltop').getByRole('button').first().click(); await o.waitForTimeout(200); await shot(o, 'detail'); await o.getByRole('button', { name: 'Close' }).click()
  await o.getByRole('link', { name: 'Daily totals' }).click(); await o.locator('.figures').waitFor(); const f = await o.locator('.figures b').allInnerTexts(); ok('daily totals add up ' + f, f.join('|') === '1,495|100|1,395'); ok('right day on a wrong clock', await o.locator('input[type=date]').inputValue() === sql('select private.today()')); await shot(o, 'daily')
  const [dl] = await Promise.all([o.waitForEvent('download'), o.getByRole('button', { name: 'Export CSV' }).click()]); ok('CSV downloads', /protrack-daily/.test(dl.suggestedFilename()))
  await o.getByRole('link', { name: 'History' }).click(); await o.locator('.log li').first().waitFor(); const log = await o.locator('.log').first().innerText(); ok('history names people and changes', /Printer Test marked print done on #\d+ Riverside School/.test(log) && /pieces from 40 to 45/.test(log)); await shot(o, 'history')
  await o.getByRole('link', { name: 'Staff' }).click(); await o.locator('.people li', { hasText: 'Designer Test' }).getByRole('button', { name: 'Switch off' }).click(); await d.getByText('Your account is switched off').waitFor({ timeout: 9000 }); ok('switching off locks them out live', true); await shot(o, 'staff')
  await o.locator('.toast button').click(); await d.getByRole('group', { name: 'Show' }).waitFor({ timeout: 9000 }); ok('undo switches back on', true)
  const small = (await Promise.all([m, d, h].map(p => p.evaluate(() => [...document.querySelectorAll('button, a, input')].filter(x => x.offsetParent && x.getBoundingClientRect().height < 40).map(x => x.textContent || x.name))))).flat(); ok('buttons on phones are big enough to tap ' + small, !small.length)
  for (const [n, p] of [['manager', m], ['designer', d], ['heat press', h]]) await wide(p, n)
  await o.setViewportSize(phone); for (const n of ['Overview', 'Orders', 'Customers', 'Daily totals', 'Staff', 'History']) { if (n === 'Staff' || n === 'History') await o.getByRole('button', { name: 'More' }).click(); await o.getByRole('link', { name: n }).click(); await o.waitForTimeout(250); await wide(o, 'owner ' + n); await shot(o, 'ph-' + n.split(' ')[0].toLowerCase()) }
  await h.getByRole('button', { name: /Heat <b>Test/ }).click(); await h.getByRole('button', { name: 'Change password' }).click(); await h.getByLabel('New password', { exact: true }).fill('factory-test-2'); await h.getByLabel('New password again').fill('factory-test-2'); await h.getByRole('button', { name: 'Save password' }).click(); await h.getByText('Password changed').waitFor(); ok('change password', true)
  await h.getByRole('button', { name: /Heat <b>Test/ }).click(); await h.getByRole('button', { name: 'Sign out' }).click(); await h.getByLabel('Email').fill('heat@example.test'); await h.getByLabel('Password').fill('factory-test-1'); await h.getByRole('button', { name: 'Sign in' }).click(); await h.getByText('do not match').waitFor(); ok('old password refused', true)
  await h.getByLabel('Password').fill('factory-test-2'); await h.getByRole('button', { name: 'Sign in' }).click(); await h.getByRole('group', { name: 'Show' }).waitFor(); ok('sign in with the new one', true)
  const s = await (await b.newContext({ viewport: desk })).newPage(); await s.goto(SITE); await s.getByLabel('Email').waitFor(); await s.waitForTimeout(300); await shot(s, 'signin'); await s.setViewportSize(phone); await shot(s, 'ph-signin'); await wide(s, 'sign in')
} catch (e) { ok('ran to the end: ' + e.message.split('\n').slice(0, 4).join(' '), false) }
const mf = await (await fetch(SITE + '/manifest.webmanifest')).json().catch(() => ({})); ok('can be installed on a phone', mf.display === 'standalone' && (await Promise.all(mf.icons.map(i => fetch(SITE + i.src)))).every(r => r.headers.get('content-type') === 'image/png'))
ok('no page errors ' + errs.join('; '), !errs.length); console.log(bad, 'failed'); await b.close(); process.exit(bad ? 1 : 0)
