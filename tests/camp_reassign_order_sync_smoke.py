"""营地改派后用户订单日期快照同步回归（2026-12-03）。

隔离：import app 之前指定全新 CLUBOS_DB_PATH，绝不碰项目真库。
锁两件事：① 跨日期/跨营位改派必须回写 camp_order_items；
         ② 旧调用（只换单元）与其它 kind 的商品行零副作用。
"""
import os
import tempfile

_TMP = tempfile.mkdtemp(prefix='clubos_reassign_sync_')
os.environ['CLUBOS_DB_PATH'] = os.path.join(_TMP, 'clubos.db')
os.environ['CLUBOS_TEST_OPEN'] = '1'

import sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

import app
from fastapi.testclient import TestClient
from db import conn

app.init_db()
app.init_db()  # 幂等迁移

FAILS = []


def ck(cond, msg):
    if cond:
        print('  ok  -', msg)
    else:
        print('  FAIL-', msg)
        FAILS.append(msg)


def seed():
    with conn() as c:
        c.execute("INSERT INTO camp_profiles(club_id,name,status) VALUES(1,'同步测试营地','active')")
        camp = c.execute('SELECT last_insert_rowid()').fetchone()[0]
        for code, name in (('A', 'A栋'), ('B', 'B栋')):
            c.execute('''INSERT INTO camp_pitches(club_id,camp_id,code,name,pitch_type,is_overnight,unit_qty,unit_codes_json)
                         VALUES(1,?,?,?,'cabin',1,2,?)''',
                      (camp, code, name, '["%s-01","%s-02"]' % (code, code)))
        p1, p2 = [r[0] for r in c.execute('SELECT id FROM camp_pitches ORDER BY id')]
        c.execute('''INSERT INTO camp_orders(club_id,camp_id,user_id,order_no,status,total)
                     VALUES(1,?,1,'CP-SYNC-1','paid',298)''', (camp,))
        oid = c.execute('SELECT last_insert_rowid()').fetchone()[0]
        c.execute('''INSERT INTO camp_order_items(order_id,club_id,kind,ref_id,title,check_in,check_out,is_day_use,status)
                     VALUES(?,1,'pitch',?,'A栋','2026-12-10','2026-12-11',0,'paid')''', (oid, p1))
        c.execute('''INSERT INTO camp_order_items(order_id,club_id,kind,ref_id,title,check_in,check_out,is_day_use,status)
                     VALUES(?,1,'rental',?,'装备租赁','2026-12-10','2026-12-11',0,'paid')''', (oid, p1))
        c.execute('''INSERT INTO camp_pitch_bookings(club_id,camp_id,pitch_id,check_in,check_out,status,qty,
                     camp_order_id,assigned_units_json,user_id)
                     VALUES(1,?,?,'2026-12-10','2026-12-11','paid',1,?,'["A-01"]',1)''', (camp, p1, oid))
        bid = c.execute('SELECT last_insert_rowid()').fetchone()[0]
        # 第二单：只换单元的旧调用对照
        c.execute("INSERT INTO camp_orders(club_id,camp_id,user_id,order_no,status,total) VALUES(1,?,1,'CP-SYNC-2','paid',298)", (camp,))
        oid2 = c.execute('SELECT last_insert_rowid()').fetchone()[0]
        c.execute('''INSERT INTO camp_order_items(order_id,club_id,kind,ref_id,title,check_in,check_out,is_day_use,status)
                     VALUES(?,1,'pitch',?,'A栋','2026-12-14','2026-12-15',0,'paid')''', (oid2, p1))
        c.execute('''INSERT INTO camp_pitch_bookings(club_id,camp_id,pitch_id,check_in,check_out,status,qty,
                     camp_order_id,assigned_units_json,user_id)
                     VALUES(1,?,?,'2026-12-14','2026-12-15','paid',1,?,'["A-01"]',1)''', (camp, p1, oid2))
        bid2 = c.execute('SELECT last_insert_rowid()').fetchone()[0]
    return dict(camp=camp, p1=p1, p2=p2, oid=oid, oid2=oid2, bid=bid, bid2=bid2)


s = seed()
cl = TestClient(app.app)

with conn() as c:
    before_rental = c.execute("SELECT check_in,check_out FROM camp_order_items WHERE order_id=? AND kind='rental'", (s['oid'],)).fetchone()

# 1. 同营位跨日期改派 → 用户订单日期快照必须跟着变
r = cl.patch('/api/club/1/camp-bookings/%d/assign' % s['bid'],
             json={'units': ['A-01'], 'pitchId': s['p1'], 'checkIn': '2026-12-12', 'checkOut': '2026-12-13'})
ck(r.status_code == 200, '跨日期改派 PATCH 200：%s' % r.text[:120])
with conn() as c:
    it = c.execute("SELECT check_in,check_out FROM camp_order_items WHERE order_id=? AND kind='pitch'", (s['oid'],)).fetchone()
    rt = c.execute("SELECT check_in,check_out FROM camp_order_items WHERE order_id=? AND kind='rental'", (s['oid'],)).fetchone()
ck(tuple(it) == ('2026-12-12', '2026-12-13'), '用户订单明细日期已同步：%s' % (tuple(it),))
ck(tuple(rt) == tuple(before_rental), '同订单租赁行未被误改：%s' % (tuple(rt),))

# 2. 公开详情接口（H5 / 小程序同源）拿到新日期
r = cl.get('/api/public/camp-orders/%d' % s['oid'], params={'user_id': 1})
ck(r.status_code == 200, '用户端订单详情 200')
items = r.json().get('order', {}).get('items', [])
pitch_it = [x for x in items if x.get('kind') == 'pitch']
ck(bool(pitch_it) and pitch_it[0].get('checkIn') == '2026-12-12' and pitch_it[0].get('checkOut') == '2026-12-13',
   '用户端订单详情显示新租期：%s' % (pitch_it[:1],))

# 3. 跨同类型营位改派：日期同样同步
r = cl.patch('/api/club/1/camp-bookings/%d/assign' % s['bid'],
             json={'units': ['B-01'], 'pitchId': s['p2'], 'checkIn': '2026-12-16', 'checkOut': '2026-12-17'})
ck(r.status_code == 200, '跨营位改派 PATCH 200：%s' % r.text[:120])
with conn() as c:
    it = c.execute("SELECT check_in,check_out FROM camp_order_items WHERE order_id=? AND kind='pitch'", (s['oid'],)).fetchone()
    bk = c.execute('SELECT pitch_id,check_in,check_out FROM camp_pitch_bookings WHERE id=?', (s['bid'],)).fetchone()
ck(tuple(it) == ('2026-12-16', '2026-12-17'), '跨营位改派后订单日期同步：%s' % (tuple(it),))
ck(bk[0] == s['p2'] and tuple(bk[1:]) == ('2026-12-16', '2026-12-17'), '房态真源落库正确：%s' % (tuple(bk),))

# 4. 旧调用（只换单元）零副作用
r = cl.patch('/api/club/1/camp-bookings/%d/assign' % s['bid2'], json={'units': ['A-02']})
ck(r.status_code == 200, '旧调用 PATCH 200')
with conn() as c:
    it = c.execute("SELECT check_in,check_out FROM camp_order_items WHERE order_id=? AND kind='pitch'", (s['oid2'],)).fetchone()
    bk = c.execute('SELECT check_in,check_out,assigned_units_json FROM camp_pitch_bookings WHERE id=?', (s['bid2'],)).fetchone()
ck(tuple(it) == ('2026-12-14', '2026-12-15'), '旧调用不改订单日期：%s' % (tuple(it),))
ck(tuple(bk[:2]) == ('2026-12-14', '2026-12-15') and 'A-02' in bk[2], '旧调用只换单元：%s' % (tuple(bk),))

print('=== CAMP REASSIGN ORDER SYNC: %d PASS / %d FAIL ===' % (0 if FAILS else 1, len(FAILS)))
if FAILS:
    raise SystemExit(1)
