"""积分商城额外付费支付闭环回归（2026-12-14）。

锁住不变量：
1. 账户路由：mall_club → 俱乐部账户；mall_gear → 总平台账户。
2. 建单冻结积分；取消释放；支付成功 confirm 才发码且不重复扣积分。
3. 重复 confirm 幂等（同一核销码，不重复发码/不重复扣库存）。
4. 直接 /redeem 兑换含额外付费商品被拒（资金安全边界）。
自带 CLUBOS_DB_PATH 临时库隔离；不打真实支付渠道。
"""
import os, sys, tempfile
sys.path.insert(0, '.')
os.environ['CLUBOS_DB_PATH'] = os.path.join(tempfile.mkdtemp(prefix='mallpay_'), 'clubos.db')
os.environ['CLUBOS_TEST_OPEN'] = '1'

import db
db.init_db()
db.init_db()

import app as A

FAIL = []
def ck(name, cond, detail=''):
    print(('PASS' if cond else 'FAIL'), name, detail)
    if not cond:
        FAIL.append(name)

def ensure_user(c, uid=99001):
    c.execute('INSERT OR IGNORE INTO users(id,name,phone) VALUES(?,?,?)', (uid, '支付测试', '13900000001'))

def seed_accounts():
    with A.conn() as c:
        A.payment_accounts.upsert(c, scope_type='platform', scope_id=None, provider='local', channel='mock')
        A.payment_accounts.upsert(c, scope_type='club', scope_id=1, provider='local', channel='mock')

def make_item(c, kind, title, pts, extra):
    if kind == 'club':
        iid = A.points_mall_engine.create_item(c, club_id=1, payload={
            'title': title, 'itemType': 'service', 'pointsCost': pts,
            'extraPrice': extra, 'pickupSelf': True, 'pickupMail': False, 'stock': 10})
    else:
        iid = A.gear_mall_engine.create_item(c, payload={
            'title': title, 'itemType': 'service', 'gearPointsCost': pts,
            'extraPrice': extra, 'pickupSelf': True, 'pickupMail': False, 'stock': 10})
    return iid

def grant_points(c, uid):
    c.execute('INSERT OR IGNORE INTO club_members(club_id,user_id,club_points_balance) VALUES(1,?,5000)', (uid,))
    c.execute('UPDATE club_members SET club_points_balance=5000 WHERE club_id=1 AND user_id=?', (uid,))
    c.execute('INSERT OR IGNORE INTO gear_point_accounts(user_id,balance) VALUES(?,5000)', (uid,))
    c.execute('UPDATE gear_point_accounts SET balance=5000 WHERE user_id=?', (uid,))

def snapshot_points(c, uid):
    club = c.execute('SELECT club_points_balance FROM club_members WHERE club_id=1 AND user_id=?', (uid,)).fetchone()
    gear = c.execute('SELECT balance FROM gear_point_accounts WHERE user_id=?', (uid,)).fetchone()
    return (int(club[0]) if club else 0, int(gear[0]) if gear else 0)

# ── 1. 账户路由 ──────────────────────────────────────────────────────────
seed_accounts()
with A.conn() as c:
    club_acc = A.payment_accounts.resolve_for_checkout(c, {'kind': 'mall_club', 'club_id': 1})
    gear_acc = A.payment_accounts.resolve_for_checkout(c, {'kind': 'mall_gear', 'club_id': 1})
ck('mall_club 路由到俱乐部账户', club_acc['scope_type'] == 'club' and int(club_acc['scope_id']) == 1, dict(club_acc))
ck('mall_gear 路由到总平台账户', gear_acc['scope_type'] == 'platform', dict(gear_acc))

# ── 2. 活动积分商城：建单冻结 → 取消释放 → 重建 → 支付成功发码 ─────────
UID = 99001
with A.conn() as c:
    ensure_user(c, UID)
    grant_points(c, UID)
    iid = make_item(c, 'club', '测试活动积分兑换', 100, 2.0)
    before = snapshot_points(c, UID)

with A.conn() as c:
    item = dict(c.execute('SELECT * FROM points_mall_items WHERE id=?', (iid,)).fetchone())
    cid, cash = A.checkout_engine.create_mall_intent(
        c, kind='mall_club', item=item, user_id=UID, club_id=1, pickup='self')
    frozen = snapshot_points(c, UID)
ck('建单金额=额外价格', abs(cash - 2.0) < 0.001, str(cash))
ck('建单冻结活动积分 100', frozen == (before[0] - 100, before[1]), f'{before}->{frozen}')

with A.conn() as c:
    A.checkout_engine.cancel_intent(c, intent_id=cid, reason='cancelled')
    released = snapshot_points(c, UID)
ck('取消释放活动积分回归', released == before, f'{frozen}->{released}')

with A.conn() as c:
    item = dict(c.execute('SELECT * FROM points_mall_items WHERE id=?', (iid,)).fetchone())
    cid, cash = A.checkout_engine.create_mall_intent(
        c, kind='mall_club', item=item, user_id=UID, club_id=1, pickup='self')
with A.conn() as c:
    result = A.checkout_engine.confirm(c, intent_id=cid, commerce_order_id='mock_pay_001')
    after_pay = snapshot_points(c, UID)
    reds = [dict(r) for r in c.execute(
        'SELECT code,checkout_id,extra_price,points_spent FROM points_mall_redemptions WHERE user_id=?', (UID,)).fetchall()]
ck('confirm 发放核销码', bool(result.get('code')), str(result))
ck('confirm 返回实付金额', abs(float(result.get('cashPaid') or 0) - 2.0) < 0.001)
ck('支付成功积分只扣一次(冻结即扣)', after_pay == (before[0] - 100, before[1]), f'{before}->{after_pay}')
ck('兑换记录锚定结算单', len(reds) == 1 and reds[0]['checkout_id'] == cid, reds)

with A.conn() as c:
    result2 = A.checkout_engine.confirm(c, intent_id=cid, commerce_order_id='mock_pay_001')
    reds2 = c.execute('SELECT COUNT(*) FROM points_mall_redemptions WHERE user_id=?', (UID,)).fetchone()[0]
    after2 = snapshot_points(c, UID)
ck('重复 confirm 不重复发码', reds2 == 1, str(reds2))
ck('重复 confirm 积分不变', after2 == after_pay, f'{after_pay}->{after2}')
ck('重复 confirm 回带核销码', result2.get('code') == result.get('code'), str(result2.get('code')))

# ── 3. 装备积分商城：路由 + 支付成功发码 ─────────────────────────────────
with A.conn() as c:
    gid = make_item(c, 'gear', '测试装备积分兑换', 200, 3.5)
    gbefore = snapshot_points(c, UID)
    item = dict(c.execute('SELECT * FROM gear_mall_items WHERE id=?', (gid,)).fetchone())
    gcid, gcash = A.checkout_engine.create_mall_intent(
        c, kind='mall_gear', item=item, user_id=UID, club_id=None, pickup='self')
    gfrozen = snapshot_points(c, UID)
ck('装备建单金额=额外价格', abs(gcash - 3.5) < 0.001, str(gcash))
ck('装备建单冻结装备积分 200', gfrozen == (gbefore[0], gbefore[1] - 200), f'{gbefore}->{gfrozen}')
with A.conn() as c:
    gresult = A.checkout_engine.confirm(c, intent_id=gcid, commerce_order_id='mock_pay_002')
    gafter = snapshot_points(c, UID)
    grows = [dict(r) for r in c.execute(
        'SELECT checkout_id,extra_price FROM gear_mall_redemptions WHERE user_id=?', (UID,)).fetchall()]
ck('装备支付成功发放核销码', bool(gresult.get('code')), str(gresult))
ck('装备积分只扣一次', gafter == (gbefore[0], gbefore[1] - 200), f'{gbefore}->{gafter}')
ck('装备兑换记录锚定结算单', len(grows) == 1 and grows[0]['checkout_id'] == gcid, grows)

# ── 4. 直接兑换绕过被拒 ──────────────────────────────────────────────────
_req = A.Request({'type': 'http', 'method': 'POST', 'path': '/', 'headers': [],
                  'query_string': b'', 'server': ('t', 80), 'scheme': 'http'})
try:
    A.public_points_mall_redeem(
        _req, 1, iid, {'userId': UID, 'pickup': 'self'})
    ck('活动积分额外付费商品禁止直接兑换', False, '未拦截')
except A.HTTPException as e:
    ck('活动积分额外付费商品禁止直接兑换', e.status_code == 400, f'status={e.status_code}')

try:
    A.public_gear_mall_redeem(gid, {'userId': UID, 'pickup': 'self'})
    ck('装备积分额外付费商品禁止直接兑换', False, '未拦截')
except A.HTTPException as e:
    ck('装备积分额外付费商品禁止直接兑换', e.status_code == 400, f'status={e.status_code}')

print('\n=== 结果 ===')
print('FAIL=', len(FAIL), FAIL)
if FAIL:
    raise SystemExit(1)
print('ALL PASS')
