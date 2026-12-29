"""Checks ProTrack's database rules. Usage: python3 run.py <psql connection string> (a throwaway database)"""
import subprocess, sys, uuid
C = sys.argv[1]; bad = 0
ids = {n: str(uuid.uuid5(uuid.NAMESPACE_DNS, n)) for n in ('owner', 'manager', 'designer', 'printer', 'heatpress', 'waiting', 'hacker')}
def sql(q, who=None):
    pre = '' if who is None else ("set role anon;" if who == 'anon' else f"set request.jwt.claim.sub='{ids[who]}'; set role authenticated;")
    r = subprocess.run(['psql', C, '-qAtX', '-v', 'ON_ERROR_STOP=1', '-c', pre + q], capture_output=True, text=True)
    return r.returncode == 0, (r.stdout if r.returncode == 0 else r.stderr).strip()
def check(name, got, want):
    global bad
    good = got[0] == want[0] and (want[1] is None or (want[1] == got[1] if want[0] else want[1] in got[1]))
    bad += not good; print('PASS' if good else 'FAIL', name, '' if good else got)
yes, no = (lambda v=None: (True, v)), (lambda v=None: (False, v))
for n, i in ids.items():
    role = 'admin' if n in ('owner', 'hacker') else 'designer' if n == 'waiting' else n
    ok = sql(f"insert into auth.users(id,email,raw_user_meta_data) values('{i}','{n}@x.test','{{\"full_name\":\"{n}\",\"role\":\"{role}\"}}')"); assert ok[0], ok
check('sign-up asking for admin gets nothing', sql(f"select coalesce(role::text,'none')||active||coalesce(requested_role::text,'none') from staff where user_id='{ids['hacker']}'"), yes('nonefalsenone'))
check('make owner', sql("select private.make_owner('OWNER@x.test')"), yes('Owner set'))
for n in ('manager', 'designer', 'printer', 'heatpress'):
    check('owner approves ' + n, sql(f"select active from set_staff('{ids[n]}','{n}',true)", 'owner'), yes('t'))
A, B, D = (str(uuid.uuid4()) for _ in range(3))
add = lambda i, c, p: f"select pieces from add_order('{i}','{c}',{p})"
check('manager adds', sql(add(A, 'Riverside School', 100), 'manager'), yes('100'))
check('same order sent twice stays one', sql(add(A, 'Riverside School', 100) + ';select count(*) from orders', 'manager'), yes('100\n1'))
check('second order, same customer', sql(add(B, ' riverside school ', 150) + ';select count(*) from customers', 'manager'), yes('150\n1'))
check('zero pieces refused', sql(add(D, 'X', 0), 'manager'), no('Pieces must be'))
for n in ('designer', 'printer', 'heatpress'): check(n + ' cannot add', sql(add(D, 'X', 5), n), no('role cannot'))
for n in ('waiting', 'hacker'):
    check(n + ' sees no orders', sql('select count(*) from orders', n), yes('0')); check(n + ' cannot add', sql(add(D, 'X', 5), n), no('waiting for the owner'))
check('signed-out cannot read', sql('select count(*) from orders', 'anon'), no('permission denied'))
check('signed-out cannot call', sql(add(D, 'X', 5), 'anon'), no('permission denied'))
step = lambda i, s, d='true': f"select ({s}_done_at is not null) from set_step('{i}','{s}',{d})"
check('print before design refused', sql(step(A, 'print'), 'printer'), no('Design is not done'))
check('designer cannot mark print', sql(step(A, 'print'), 'designer'), no('role cannot'))
check('manager cannot mark design', sql(step(A, 'design'), 'manager'), no('role cannot'))
check('designer marks design', sql(step(A, 'design'), 'designer'), yes('t'))
check('marking twice is harmless', sql(step(A, 'design'), 'designer'), yes('t'))
check('designer undoes', sql(step(A, 'design', 'false'), 'designer'), yes('f'))
check('design again', sql(step(A, 'design'), 'designer'), yes('t')); check('printer marks print', sql(step(A, 'print'), 'printer'), yes('t'))
check('design undo blocked after print', sql(step(A, 'design', 'false'), 'designer'), no('next step'))
check('heat press finishes', sql(step(A, 'press'), 'heatpress'), yes('t'))
check('designer no longer sees finished order', sql('select count(*) from orders', 'designer'), yes('1'))
check('heat press still sees own to undo', sql('select count(*) from orders', 'heatpress'), yes('2'))
check('operator reads customer of open order', sql('select name from customers', 'designer'), yes('Riverside School'))
check('manager sees all', sql('select count(*) from orders', 'manager'), yes('2'))
for n in ('manager', 'designer', 'owner'):
    for q in (f"update orders set pieces=1 where id='{B}'", 'delete from orders', "update staff set role='admin',active=true", "insert into activity(action) values('x')", 'delete from activity', 'truncate orders', 'truncate activity'):
        check(f'{n} direct "{q[:32]}" refused', sql(q, n), no('permission denied'))
for q in ("select private.make_owner('hacker@x.test')", 'select * from private.settings'): check('private refused: ' + q[7:30], sql(q, 'hacker'), no('permission denied'))
check('hacker cannot approve self', sql(f"select set_staff('{ids['hacker']}','admin',true)", 'hacker'), no('waiting for the owner'))
check('manager cannot change staff', sql(f"select set_staff('{ids['manager']}','admin',true)", 'manager'), no('role cannot'))
check('owner totals', sql('select orders,pieces,completed_pieces,pending_pieces,finished_pieces from daily_totals()', 'owner'), yes('2|250|100|150|100'))
for n in ('manager', 'designer'): check(n + ' cannot see totals', sql('select * from daily_totals()', n), no('role cannot'))
check('manager edits', sql(f"select pieces from edit_order('{B}','Hilltop Club',175,'rush')", 'manager'), yes('175'))
check('manager cancels', sql(f"select cancelled_at is not null from cancel_order('{B}')", 'manager'), yes('t'))
check('cancelled hidden from floor', sql('select count(*) from orders', 'designer'), yes('0'))
check('cancelled leaves totals', sql('select pieces from daily_totals()', 'owner'), yes('100'))
check('manager restores', sql(f"select cancelled_at is null from cancel_order('{B}',false)", 'manager'), yes('t'))
check('history in order', sql("select string_agg(action,',' order by id) from activity where order_id is not null", 'owner'), yes('order added,order added,design done,design undone,design done,print done,heat press done,order edited,order cancelled,order restored'))
check('history names the person', sql(f"select count(*) from activity where action='print done' and actor='{ids['printer']}'", 'owner'), yes('1'))
check('history hidden from manager', sql('select count(*) from activity', 'manager'), yes('0'))
check('history locked even for the database owner', sql('delete from activity'), no('cannot be changed'))
check('orders never deleted', sql('delete from orders'), no('cannot be changed'))
check('last owner cannot leave', sql(f"select set_staff('{ids['owner']}','designer',true)", 'owner'), no('at least one owner'))
check('owner switches designer off', sql(f"select active from set_staff('{ids['designer']}','designer',false)", 'owner'), yes('f'))
check('switched-off designer is out at once', sql('select count(*) from orders', 'designer'), yes('0'))
p1 = [subprocess.Popen(['psql', C, '-qAtX', '-c', f"set request.jwt.claim.sub='{ids['manager']}'; set role authenticated; select add_order(gen_random_uuid(),'Same Name',{i+1})"], stdout=-3, stderr=-3) for i in range(12)]
[p.wait() for p in p1]
check('12 orders at the same moment', sql("select count(*),count(distinct o.customer_id),count(distinct order_no) from orders o join customers c on c.id=o.customer_id where c.name='Same Name'"), yes('12|1|12'))
check('day follows the Dhaka clock', sql("select order_day=(created_at at time zone 'Asia/Dhaka')::date from orders limit 1"), yes('t'))
print(f'{bad} failed'); sys.exit(bool(bad))
