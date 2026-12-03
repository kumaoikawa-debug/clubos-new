"""历史改派订单日期回填回归（2026-12-03，隔离库）。"""
import os
import tempfile

_TMP = tempfile.mkdtemp(prefix='clubos_camp_backfill_')
os.environ['CLUBOS_DB_PATH'] = os.path.join(_TMP, 'clubos.db')

import sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

import app
from db import conn

app.init_db()
with conn() as c:
    c.execute("INSERT INTO camp_profiles(club_id,name,status) VALUES(1,'回填测试营地','active')")
    camp = c.execute('SELECT last_insert_rowid()').fetchone()[0]
    c.execute("INSERT INTO camp_pitches(club_id,camp_id,code,pitch_type) VALUES(1,?,'A','cabin')", (camp,))
    pid = c.execute('SELECT last_insert_rowid()').fetchone()[0]
    c.execute("INSERT INTO camp_orders(club_id,camp_id,user_id,order_no,status,total) VALUES(1,?,1,'CP-BACKFILL','paid',298)", (camp,))
    oid = c.execute('SELECT last_insert_rowid()').fetchone()[0]
    c.execute("""INSERT INTO camp_order_items(order_id,club_id,kind,ref_id,title,check_in,check_out,status)
                 VALUES(?,1,'pitch',?,'A栋','2026-12-10','2026-12-11','paid')""", (oid, pid))
    c.execute("""INSERT INTO camp_order_items(order_id,club_id,kind,ref_id,title,check_in,check_out,status)
                 VALUES(?,1,'rental',?,'装备租赁','2026-12-10','2026-12-11','paid')""", (oid, pid))
    c.execute("""INSERT INTO camp_pitch_bookings(club_id,camp_id,pitch_id,check_in,check_out,status,camp_order_id)
                 VALUES(1,?,?,'2026-12-16','2026-12-17','paid',?)""", (camp, pid, oid))

# 两张 init_db 都必须把历史 stale 行回填，且不重复改变其它行
for i in (1, 2):
    app.init_db()
    with conn() as c:
        pitch = c.execute("SELECT check_in,check_out FROM camp_order_items WHERE order_id=? AND kind='pitch'", (oid,)).fetchone()
        rental = c.execute("SELECT check_in,check_out FROM camp_order_items WHERE order_id=? AND kind='rental'", (oid,)).fetchone()
    assert tuple(pitch) == ('2026-12-16', '2026-12-17'), (i, tuple(pitch))
    assert tuple(rental) == ('2026-12-10', '2026-12-11'), (i, tuple(rental))
    print('  ok  - 第 %d 次 init_db：pitch 日期回填、rental 未被误改' % i)

print('=== CAMP ORDER DATE BACKFILL: ALL PASS ===')
