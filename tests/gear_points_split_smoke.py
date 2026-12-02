"""回归：装备积分只买装备 + 活动级会员优惠 / 优惠券开关（2026-12-02）。

用户规则：
  1. 活动 / 营地只能用俱乐部活动积分抵扣；装备积分恒不可用；
  2. 装备购买可用装备积分，比例仍由总平台按每家 SaaS 用户设定；
  3. 装备结算明细能解释「用了多少分、几分抵 ¥1、抵了多少钱」；
  4. 活动可单独关闭会员优惠 / 优惠券，报价与下单同判据，不出现「显示能抵、下单不抵」。

隔离方式与 points_redeem_rate_smoke.py 相同：import app 之前指定临时库。
"""
import os, sys, tempfile

sys.path.insert(0, '.')
os.environ['CLUBOS_DB_PATH'] = os.path.join(tempfile.mkdtemp(prefix='clubos-split-smoke-'), 'clubos.db')
os.environ.setdefault('CLUBOS_SECURITY_MODE', 'demo')
os.environ.setdefault('MOCK_AI', '1')
os.environ.setdefault('CLUBOS_TEST_OPEN', '1')

from fastapi.testclient import TestClient  # noqa: E402
import db  # noqa: E402
import app as appmod  # noqa: E402

FAILS = []


def check(name, ok, detail=''):
    print(('  PASS  ' if ok else '  FAIL  ') + name + (f'   | {detail}' if detail else ''))
    if not ok:
        FAILS.append(name)


db.init_db()
client = TestClient(appmod.app)

with db.conn() as c:
    u = db.row(c.execute('SELECT id,name,phone FROM users ORDER BY id LIMIT 1'))
    a = db.row(c.execute('SELECT * FROM activities WHERE status="published" ORDER BY id LIMIT 1'))
    o = db.row(c.execute('SELECT * FROM activity_occurrences WHERE activity_id=? ORDER BY id LIMIT 1', (a['id'],)))
    p = db.row(c.execute('SELECT * FROM products WHERE status="active" ORDER BY id LIMIT 1'))
    v = db.row(c.execute('SELECT * FROM product_variants WHERE product_id=? AND status="active" ORDER BY id LIMIT 1', (p['id'],)))
CID, ACT, OCC, UID, PID, VID = (int(a['club_id']), int(a['id']), int(o['id']),
                               int(u['id']), int(p['id']), int(v['id']))
PRICE = float(o['price'])

with db.conn() as c:
    # 活动夹具：活动积分 100% 封顶、会员优惠与券默认开启、装备积分余额拉满。
    c.execute('''UPDATE activities SET points_enabled=1,earn_club_points=1,accept_club_points=1,
                 club_points_max_discount_percent=100,member_discount_enabled=1,accept_voucher=1
                 WHERE id=?''', (ACT,))
    c.execute('UPDATE club_members SET club_points_balance=100000 WHERE club_id=? AND user_id=?', (CID, UID))
    c.execute('UPDATE gear_point_accounts SET balance=100000 WHERE user_id=?', (UID,))
    c.execute("INSERT INTO platform_settings(key,value) VALUES('gear_points_activity_redeem_enabled','1') "
              "ON CONFLICT(key) DO UPDATE SET value='1'")
    c.execute("INSERT INTO platform_settings(key,value) VALUES('gear_points_redeem_rate','100') "
              "ON CONFLICT(key) DO UPDATE SET value='100'")
    # 套餐 Pro 自带 20%，总平台按该俱乐部单独压到 1% —— 装备购买应取更小的 1%。
    c.execute("UPDATE ai_credit_plans SET gear_points_redeem_percent=20 WHERE code='pro'")
    c.execute('''INSERT INTO club_gear_points_policies(club_id,redeem_percent,enabled,note,updated_at)
                 VALUES(?,1,1,'split smoke',CURRENT_TIMESTAMP)
                 ON CONFLICT(club_id) DO UPDATE SET redeem_percent=1,enabled=1''', (CID,))
    c.execute('''INSERT INTO user_addresses(user_id,consignee,phone,province,city,district,detail,is_default)
                 VALUES(?,'测试收货人','13800000001','四川省','成都市','高新区','测试路 1 号',1)''', (UID,))
    # 一张平台活动券：验证 accept_voucher=false 时真的被忽略。
    c.execute('''INSERT INTO member_benefits(owner_type,owner_club_id,title,benefit_type,points_type,
                 cash_value,status,rules_json,mode,target_type,applies_to,claim_mode)
                 VALUES('PLATFORM',?,'回归用满减券','activity_coupon','coupon',50,'active','{}','fixed','all_clubs','activity','grant')''', (CID,))
    BID = c.execute('SELECT last_insert_rowid()').fetchone()[0]
    c.execute('''INSERT INTO benefit_redemptions(benefit_id,user_id,display_club_id,point_type,points_spent,
                 funding_owner,cash_value,status,voucher_code)
                 VALUES(?,?,?,'coupon',0,'PLATFORM',50,'issued','SPLIT-SMOKE')''', (BID, UID, CID))

print(f'== 夹具：活动 {ACT} / 团期 ¥{PRICE} / 俱乐部 {CID} / 商品 {PID} ==')

print('\n== 1. 活动报价与下单：装备积分恒不可用 ==')
q = client.get(f'/api/public/activities/{ACT}/price-quote', params={
    'occurrence_id': OCC, 'user_id': UID, 'club_points': 100000, 'gear_points': 100000,
    'participant_count': 1}).json()
check('活动报价不产生装备积分补贴', float(q.get('platformPointSubsidy') or 0) == 0,
      q.get('platformPointSubsidy'))
check('活动报价装备积分上限 off / 0 分',
      q['maxRedeemable']['gear']['allowed'] is False and q['maxRedeemable']['gear']['points'] == 0,
      q['maxRedeemable']['gear'])
check('活动策略 gearPointsRule.allowed=False / 0%',
      q['pointsPolicy']['gearPointsRule']['allowed'] is False
      and q['pointsPolicy']['gearPointsRule']['redeemPercent'] == 0,
      q['pointsPolicy']['gearPointsRule'])
check('活动积分仍可抵（只禁装备积分）', float(q.get('clubPointDiscount') or 0) > 0,
      q.get('clubPointDiscount'))

r = client.post(f'/api/public/activities/{ACT}/checkout', json={
    'name': u['name'], 'phone': u['phone'], 'occurrenceId': OCC,
    'clubPoints': 0, 'gearPoints': 100000,
    'participants': [{'name': u['name'], 'phone': u['phone'],
                      'idType': '护照', 'idNumber': 'E12345678'}]})
check('活动下单传 gearPoints 仍成功', r.status_code == 200, r.status_code if r.status_code != 200 else '')
if r.status_code == 200:
    o = r.json()
    check('下单实扣装备积分 = 0 / 补贴 = 0',
          int(o.get('gearPointsUsed') or 0) == 0 and float(o.get('platformPointSubsidy') or 0) == 0,
          (o.get('gearPointsUsed'), o.get('platformPointSubsidy')))

print('\n== 2. 活动级券开关：关闭后报价与下单都忽略券码 ==')
q_with = client.get(f'/api/public/activities/{ACT}/price-quote', params={
    'occurrence_id': OCC, 'user_id': UID, 'club_points': 0, 'gear_points': 0,
    'voucher_codes': 'SPLIT-SMOKE', 'participant_count': 1}).json()
check('开关打开时券可用', float(q_with['benefits']['totalDiscount']) > 0,
      q_with['benefits']['totalDiscount'])

r = client.patch(f'/api/club/{CID}/activities/{ACT}/points-policy', json={
    'acceptVoucher': False, 'memberDiscountEnabled': False})
check('保存「不接受优惠券 / 不参与会员优惠」成功', r.status_code == 200,
      r.status_code if r.status_code != 200 else r.text[:200])
if r.status_code == 200:
    pol = r.json()
    check('策略回显两个开关都是 False',
          pol.get('acceptVoucher') is False and pol.get('memberDiscountEnabled') is False, pol)
    with db.conn() as c:
        row = c.execute('SELECT accept_voucher,member_discount_enabled FROM activities WHERE id=?', (ACT,)).fetchone()
    check('两个开关真的落到 activities 表', tuple(row) == (0, 0), tuple(row))

q_off = client.get(f'/api/public/activities/{ACT}/price-quote', params={
    'occurrence_id': OCC, 'user_id': UID, 'club_points': 0, 'gear_points': 0,
    'voucher_codes': 'SPLIT-SMOKE', 'participant_count': 1}).json()
check('开关关闭后券折扣 = 0', float(q_off['benefits']['totalDiscount']) == 0,
      q_off['benefits']['totalDiscount'])
check('开关关闭后 pointsPolicy 下发 acceptVoucher=False / memberDiscountEnabled=False',
      q_off['pointsPolicy']['acceptVoucher'] is False
      and q_off['pointsPolicy']['memberDiscountEnabled'] is False,
      (q_off['pointsPolicy'].get('acceptVoucher'), q_off['pointsPolicy'].get('memberDiscountEnabled')))

# 会员等级设 9 折，关闭开关时也不该立减。
with db.conn() as c:
    t = c.execute('SELECT id FROM club_member_tiers WHERE club_id=? ORDER BY rank DESC LIMIT 1', (CID,)).fetchone()
    if t:
        c.execute('UPDATE club_member_tiers SET activity_discount_percent=90 WHERE id=?', (t['id'],))
        c.execute('UPDATE club_members SET current_tier_id=? WHERE club_id=? AND user_id=?', (t['id'], CID, UID))
check('关闭会员优惠后 memberDiscount=0', float(q_off.get('memberDiscount') or 0) == 0,
      q_off.get('memberDiscount'))

r = client.post(f'/api/public/activities/{ACT}/checkout', json={
    'name': u['name'], 'phone': u['phone'], 'occurrenceId': OCC,
    'clubPoints': 0, 'gearPoints': 0, 'voucherCodes': ['SPLIT-SMOKE'],
    'participants': [{'name': u['name'], 'phone': u['phone'],
                      'idType': '护照', 'idNumber': 'E12345678'}]})
check('下单传券码也成功（后端硬忽略）', r.status_code == 200, r.status_code if r.status_code != 200 else r.text[:200])
if r.status_code == 200:
    check('下单券补贴 = 0', float(r.json()['benefits']['totalDiscount']) == 0,
          r.json()['benefits']['totalDiscount'])
    with db.conn() as c:
        held = c.execute("SELECT COUNT(*) FROM benefit_redemptions WHERE voucher_code='SPLIT-SMOKE' AND status!='issued'").fetchone()[0]
    check('券没有被锁住', held == 0, held)

# 恢复默认，避免后续用例受污染。
r = client.patch(f'/api/club/{CID}/activities/{ACT}/points-policy', json={
    'acceptVoucher': True, 'memberDiscountEnabled': True})
check('恢复两个开关成功', r.status_code == 200
      and r.json().get('acceptVoucher') is True and r.json().get('memberDiscountEnabled') is True)

print('\n== 3. 装备购买：比例来自总平台按俱乐部设定 ==')
gp = client.get(f'/api/public/clubs/{CID}/gear-points-policy')
check('公开装备积分策略可用', gp.status_code == 200, gp.status_code)
if gp.status_code == 200:
    g = gp.json()
    check('公开策略 allowed=True / 1% / 100 分抵 ¥1',
          g.get('allowed') is True and float(g.get('redeemPercent')) == 1.0 and g.get('redeemRate') == 100,
          (g.get('allowed'), g.get('redeemPercent'), g.get('redeemRate')))

with db.conn() as c:
    addr = db.row(c.execute('SELECT id FROM user_addresses WHERE user_id=? ORDER BY id DESC LIMIT 1', (UID,)))
r = client.post(f'/api/public/clubs/{CID}/gear-checkout', json={
    'userId': UID, 'items': [{'productId': PID, 'quantity': 1, 'variantId': VID}],
    'gearPoints': 100000, 'addressId': addr['id']})
check('装备下单成功', r.status_code == 200, r.status_code if r.status_code != 200 else r.text[:300])
if r.status_code == 200:
    g = r.json()
    expect_pts = int(float(g['original']) * 0.01 * 100 + 1e-9)
    check('装备积分按平台 1% 封顶，不是 100% 余额全抵',
          int(g.get('gearPointsUsed') or 0) == expect_pts,
          (g.get('gearPointsUsed'), expect_pts))
    check('装备积分补贴金额 = 订单金额 × 1%',
          abs(float(g.get('platformPointSubsidy') or 0) - float(g['original']) * 0.01) < 0.02,
          g.get('platformPointSubsidy'))
    check('结算响应带装备积分策略与上限说明',
          g['benefits'].get('gearPointsPolicy', {}).get('redeemPercent') == 1.0
          and g['benefits'].get('maxRedeemable', {}).get('gear', {}).get('allowed') is True,
          g['benefits'].get('gearPointsPolicy'))
    with db.conn() as c:
        snap = c.execute('SELECT gear_points_reserved FROM checkout_intents WHERE id=?',
                         (g['checkoutId'],)).fetchone()
    check('结算单记录装备积分预留供明细展示', int(snap[0]) == expect_pts, tuple(snap))
    pr = client.post(f"/api/public/checkouts/{g['checkoutId']}/pay", json={'simulateSuccess': True})
    check('装备订单支付成功', pr.status_code == 200,
          pr.status_code if pr.status_code != 200 else pr.text[:200])
    with db.conn() as c:
        last = c.execute('''SELECT gear_points_used,gear_point_rate,platform_point_subsidy,cash_paid,total
                            FROM gear_orders ORDER BY id DESC LIMIT 1''').fetchone()
    check('成交订单落账积分与比例快照（装备结算明细据此展示）',
          int(last[0]) == expect_pts and int(last[1]) == 100
          and abs(float(last[2]) - float(g['platformPointSubsidy'])) < 0.02,
          tuple(last))

print('\n== 4. 平台关闭装备抵用后，装备下单也不再抵扣 ==')
with db.conn() as c:
    c.execute("UPDATE platform_settings SET value='0' WHERE key='gear_points_activity_redeem_enabled'")
r = client.post(f'/api/public/clubs/{CID}/gear-checkout', json={
    'userId': UID, 'items': [{'productId': PID, 'quantity': 1, 'variantId': VID}],
    'gearPoints': 100000, 'addressId': addr['id']})
check('平台关闭后装备下单仍可现金购买', r.status_code == 200,
      r.status_code if r.status_code != 200 else r.text[:200])
if r.status_code == 200:
    check('平台关闭后装备积分用量为 0', int(r.json().get('gearPointsUsed') or 0) == 0,
          r.json().get('gearPointsUsed'))
with db.conn() as c:
    c.execute("UPDATE platform_settings SET value='1' WHERE key='gear_points_activity_redeem_enabled'")

print('\n' + ('ALL PASS' if not FAILS else f'{len(FAILS)} FAILED: {FAILS}'))
sys.exit(1 if FAILS else 0)
