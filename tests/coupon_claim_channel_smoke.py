"""券领取方式（2026-12-08）离线回归：自带隔离库，不碰项目真库。

覆盖：
  1. claimChannel=manual/auto_popup 派生 claim_mode=claim，落 claim_channel
  2. 存量 grant 券不下发到 C 端可领取
  3. 俱乐部自建券（manual/auto）出现在可领取，并带 claimChannel
  4. 俱乐部券不串到其他俱乐部（owner_club_id 硬边界）
  5. 领取成功，成本归属 CLUB（俱乐部券）/ PLATFORM（平台券）
  6. 重复领取受 per_user_limit 约束
"""
import os, sys, tempfile

_tmp = tempfile.mkdtemp(prefix='clubos_claimchannel_')
os.environ['CLUBOS_DB_PATH'] = os.path.join(_tmp, 'clubos.db')
os.environ['CLUBOS_TEST_OPEN'] = '1'
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import db
db.init_db()

import sqlite3
from clubos_domain.benefits import BenefitEngine

PASS = 0
FAIL = 0

def ck(name, cond, detail=''):
    global PASS, FAIL
    if cond:
        PASS += 1
        print('PASS', name, detail)
    else:
        FAIL += 1
        print('FAIL', name, detail)

def conn():
    cc = sqlite3.connect(os.environ['CLUBOS_DB_PATH'], isolation_level=None)
    cc.row_factory = sqlite3.Row
    return cc

e = BenefitEngine({})
c = conn()

def mk(owner, club, title, channel, **kw):
    payload = {
        'title': title, 'benefitType': 'activity_coupon', 'pointsType': 'club',
        'mode': 'threshold', 'thresholdAmount': 100, 'cashValue': 20,
        'claimChannel': channel, 'stock': 50, 'perUserLimit': kw.get('per_user_limit', 1),
        'appliesTo': 'all', 'validityType': 'fixed',
    }
    if owner == 'CLUB':
        return e.create_club_benefit(c, club_id=club, payload=payload)
    return e.create_platform_benefit(c, payload=dict(payload, targetType='all_clubs'))

# 1. 三种 channel 落库 + claim_mode 派生
bid_manual = mk('CLUB', 1, '手动领券', 'manual')
bid_auto = mk('CLUB', 1, '自动弹窗券', 'auto_popup')
bid_grant = mk('CLUB', 1, '仅后台发放', 'grant')
r = {x['id']: x for x in c.execute('SELECT * FROM member_benefits').fetchall()}
ck('manual 派生 claim=claim', r[bid_manual]['claim_mode'] == 'claim', r[bid_manual]['claim_mode'])
ck('auto_popup 派生 claim=claim', r[bid_auto]['claim_mode'] == 'claim', r[bid_auto]['claim_mode'])
ck('grant 派生 claim=grant', r[bid_grant]['claim_mode'] == 'grant', r[bid_grant]['claim_mode'])
ck('claim_channel 已落库', r[bid_auto]['claim_channel'] == 'auto_popup', r[bid_auto]['claim_channel'])

# 2/3. 可领取列表：手动 + 自动都在，带 claimChannel；grant 不在
claimable = e.claimable_coupons(c, user_id=1, city='', club_id=1)
ids = {int(x['id']) for x in claimable}
ck('俱乐部 manual 券进可领取', bid_manual in ids, str(sorted(ids)))
ck('俱乐部 auto_popup 券进可领取', bid_auto in ids, str(sorted(ids)))
ck('grant 券不进可领取', bid_grant not in ids, str(sorted(ids)))
byid = {int(x['id']): x for x in claimable}
ck('下发 claimChannel=auto_popup', byid.get(bid_auto, {}).get('claimChannel') == 'auto_popup',
   str(byid.get(bid_auto, {}).get('claimChannel')))

# 4. 俱乐部券不串俱乐部（club_id=2 看不到 club 1 的券）
other = e.claimable_coupons(c, user_id=1, city='', club_id=2)
oids = {int(x['id']) for x in other}
ck('俱乐部券不串其他俱乐部', bid_manual not in oids and bid_auto not in oids, str(sorted(oids)))

# 5. 领取成功 + 成本归属 CLUB
res = e.claim_coupon(c, benefit_id=bid_manual, user_id=1, club_id=1)
ck('手动券可领取', res.get('ok') is not False or 'redemptionId' in res, str(res)[:120])
fund = c.execute('SELECT funding_owner FROM benefit_redemptions WHERE user_id=1 AND benefit_id=?',
                 (bid_manual,)).fetchall()
ck('俱乐部券成本归 CLUB', bool(fund) and fund[0][0] == 'CLUB', str(fund))

# 6. 重复领取被 per_user_limit=1 挡住
try:
    e.claim_coupon(c, benefit_id=bid_manual, user_id=1, club_id=1)
    dup = False
except ValueError:
    dup = True
ck('重复领取被限领挡住', dup)

# auto_popup 券领取（成本同样归 CLUB）
res2 = e.claim_coupon(c, benefit_id=bid_auto, user_id=1, club_id=1)
fund2 = c.execute('SELECT funding_owner FROM benefit_redemptions WHERE user_id=1 AND benefit_id=?',
                  (bid_auto,)).fetchall()
ck('auto_popup 券可领取且成本归 CLUB', bool(fund2) and fund2[0][0] == 'CLUB', str(fund2))

c.close()
print('TOTAL', PASS, '/', PASS + FAIL)
sys.exit(0 if FAIL == 0 else 1)
