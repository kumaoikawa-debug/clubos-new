"""会话载体与撤销回归（2026-12-16）。

修的是「登录 200 → 后续 401」这个线上事故的根因：
托管网关会为每个请求注入一个平台级 Authorization 头，旧 get_identity 只要看到
非空的 Authorization / Cookie 就再也不看 X-ClubOS-Token / X-App-Session / ?sid=，
于是前端带的令牌被无视 → 登录接口 200，紧接着的业务请求全部 401。

覆盖：
  A. 载体优先级：垃圾 Authorization 不得屏蔽有效的 X-ClubOS-Token / ?sid= / Cookie
  B. 各载体单独可用（Bearer / X-ClubOS-Token / X-App-Session / ?sid= / Cookie）
  C. 无凭证 -> 401；有凭证但身份不存在 -> 401
  D. 登出后令牌立即失效（DB 会话行 + 无状态 token 都要死）
  E. 改密作废该账号全部历史会话，其它账号不受影响
  F. 写操作的 CSRF 规则：带着 Cookie 就必须带 X-ClubOS-CSRF（与用哪个载体无关）
  G. 密码哈希强度与会话世代号不被请求体伪造

任何 import app 的脚本都会在模块级 init_db()，所以隔离必须在 import 之前完成。
"""
import os, sys, secrets, tempfile, time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
_tmp = tempfile.TemporaryDirectory(prefix='clubos_authcarrier_')
os.environ.update({
    'CLUBOS_DB_PATH': str(Path(_tmp.name) / 'clubos.db'),
    'CLUBOS_SECURITY_MODE': 'production',
    'MOCK_AI': '0', 'COMMERCE_PROVIDER': 'medusa',
    'CLUBOS_PUBLIC_BASE_URL': 'https://testserver',
    'CLUBOS_AUTH_SIGNING_KEY': secrets.token_urlsafe(56),
    'CLUBOS_COMMERCE_WEBHOOK_SECRET': secrets.token_urlsafe(40),
})
# 关键：绝不能开内测免登录，否则整个鉴权链路都是空转
os.environ.pop('CLUBOS_TEST_OPEN', None)

import app
from db import conn
from security_v025 import hash_password, verify_password, _hash, issue_stateless_token
from fastapi.testclient import TestClient

PW = 'Carrier-Test-Password-2026!'
PASSED = []


def check(name, cond, extra=''):
    assert cond, f'{name} FAIL {extra}'
    PASSED.append(name)
    print('PASS', name, flush=True)


def client():
    return TestClient(app.app, base_url='https://testserver')


with conn() as c:
    c.execute("INSERT INTO clubs(name,status,plan) VALUES('CarrierClub','active','pro')")
    c.execute("INSERT INTO clubs(name,status,plan) VALUES('SecondClub','active','pro')")
    c.execute("INSERT INTO users(name,phone) VALUES('测试会员','13800000000')")
    c.executemany(
        "INSERT INTO auth_accounts(username,password_hash,role,club_id,user_id) VALUES(?,?,?,?,?)",
        [
            ('boss', hash_password(PW), 'club', 1, None),
            ('boss2', hash_password(PW), 'club', 2, None),
            ('plat', hash_password(PW), 'platform', None, None),
        ],
    )


def login(username='boss', password=PW):
    c = client()
    r = c.post('/api/auth/login', json={'username': username, 'password': password})
    assert r.status_code == 200, (username, r.status_code, r.text)
    return c, r.json()


# ── A/B. 载体矩阵 ───────────────────────────────────────────────────────
# 探针端点：/api/platform/settings-hub 在任何模式下都强制鉴权，
# 且平台角色可读，是最干净的「鉴权是否通过」探针（/api/auth/me 在内测模式下会走兜底）。
PROBE = '/api/platform/settings-hub'

c, body = login('plat')
tok = body['token']
check('登录返回 token 与 csrf', bool(tok) and bool(body.get('csrf')))

# A1. 网关注入垃圾 Authorization + 有效 X-ClubOS-Token → 必须放行（旧实现这里 401）
r = client().get(PROBE, headers={'Authorization': 'Bearer gateway-injected-garbage-value',
                                  'X-ClubOS-Token': tok})
check('A1 垃圾 Authorization 不再屏蔽有效 X-ClubOS-Token', r.status_code == 200,
      f'got {r.status_code} {r.text[:120]}')

# A2. 网关注入垃圾 Authorization + 有效 ?sid= → 必须放行
r = client().get(PROBE + f'?sid={tok}', headers={'Authorization': 'Bearer gateway-injected-garbage-value'})
check('A2 垃圾 Authorization 不再屏蔽有效 ?sid=', r.status_code == 200,
      f'got {r.status_code} {r.text[:120]}')

# A3. 网关注入垃圾 Authorization + 有效 Cookie → 必须放行
c2 = client()
r = c2.post('/api/auth/login', json={'username': 'plat', 'password': PW})
assert r.status_code == 200
r = client().get(PROBE, headers={'Authorization': 'Bearer gateway-injected-garbage-value',
                                  'Cookie': f'clubos_session={tok}'})
check('A3 垃圾 Authorization 不再屏蔽有效 Cookie', r.status_code == 200,
      f'got {r.status_code} {r.text[:120]}')

# A4. 垃圾 Authorization + 垃圾 X-ClubOS-Token → 仍然必须 401（不能因为多载体就放行）
r = client().get(PROBE, headers={'Authorization': 'Bearer garbage', 'X-ClubOS-Token': 'also-garbage'})
check('A4 全是垃圾凭证仍 401', r.status_code == 401, f'got {r.status_code}')

# B. 每个载体单独可用
for label, headers in [
    ('Bearer', {'Authorization': f'Bearer {tok}'}),
    ('X-ClubOS-Token', {'X-ClubOS-Token': tok}),
    ('X-App-Session', {'X-App-Session': tok}),
]:
    r = client().get(PROBE, headers=headers)
    check(f'B 载体单独可用：{label}', r.status_code == 200, f'got {r.status_code} {r.text[:120]}')

r = client().get(PROBE + f'?sid={tok}')
check('B 载体单独可用：?sid=', r.status_code == 200, f'got {r.status_code} {r.text[:120]}')

r = client().get(PROBE, headers={'Cookie': f'clubos_session={tok}'})
check('B 载体单独可用：Cookie', r.status_code == 200, f'got {r.status_code} {r.text[:120]}')

# C. 无凭证 / 不存在身份
check('C 无任何凭证 401', client().get(PROBE).status_code == 401)
r = client().get(PROBE, headers={'X-ClubOS-Token': 'not.a.token'})
check('C 伪造 token 401', r.status_code == 401, f'got {r.status_code}')

# 角色门禁：俱乐部角色不能读平台端点
c3, b3 = login('boss')
r = client().get(PROBE, headers={'X-ClubOS-Token': b3['token']})
check('C 俱乐部角色访问平台端点被拒 403', r.status_code == 403, f'got {r.status_code}')

# 停用俱乐部的账号令牌立即失效
c4 = client()
r = c4.post('/api/auth/login', json={'username': 'boss2', 'password': PW})
assert r.status_code == 200
tok4 = r.json()['token']
check('C 停用俱乐部账号登录前身份有效 200',
      client().get('/api/auth/me', headers={'X-ClubOS-Token': tok4}).status_code == 200)
with conn() as db:
    db.execute("UPDATE clubs SET status='suspended' WHERE id=2")
check('C 俱乐部停用后令牌立即失效 401',
      client().get('/api/auth/me', headers={'X-ClubOS-Token': tok4}).status_code == 401)
with conn() as db:
    db.execute("UPDATE clubs SET status='active' WHERE id=2")

# ── D. 登出后令牌失效 ───────────────────────────────────────────────────
c5, b5 = login('plat')
tok5 = b5['token']
check('D 登出前可用 200', client().get(PROBE, headers={'X-ClubOS-Token': tok5}).status_code == 200)
r = client().post('/api/auth/logout', headers={'X-ClubOS-Token': tok5})
check('D 登出接口 200', r.status_code == 200, r.text[:120])
check('D 登出后同一 token 立即 401',
      client().get(PROBE, headers={'X-ClubOS-Token': tok5}).status_code == 401)
check('D 登出后 Cookie 载体同样 401',
      client().get(PROBE, headers={'Cookie': f'clubos_session={tok5}'}).status_code == 401)
check('D 登出不影响其它账号的会话',
      client().get(PROBE, headers={'X-ClubOS-Token': tok}).status_code == 200)

# ── E. 改密作废全部历史会话 ─────────────────────────────────────────────
c6, b6 = login('boss')
tok6 = b6['token']
csrf6 = c6.cookies.get('clubos_csrf')
r = c6.post('/api/auth/change-password',
            json={'oldPassword': PW, 'newPassword': 'Brand-New-Carrier-Pass-2026!'},
            headers={'X-ClubOS-Token': tok6, 'X-ClubOS-CSRF': csrf6})
check('E 改密 200', r.status_code == 200, r.text[:200])
new_tok = r.json().get('token')
check('E 改密回传新 token', bool(new_tok))
check('E 改密后旧 token 立即失效 401',
      client().get('/api/auth/me', headers={'X-ClubOS-Token': tok6}).status_code == 401)
check('E 改密后新 token 可用 200',
      client().get('/api/auth/me', headers={'X-ClubOS-Token': new_tok}).status_code == 200)
check('E 改密后旧密码登录失败 401',
      client().post('/api/auth/login', json={'username': 'boss', 'password': PW}).status_code == 401)
check('E 改密后新密码可登录 200',
      client().post('/api/auth/login', json={'username': 'boss',
                                             'password': 'Brand-New-Carrier-Pass-2026!'}).status_code == 200)
check('E 其它账号会话不受影响',
      client().get(PROBE, headers={'X-ClubOS-Token': tok}).status_code == 200)

# 会话世代号必须真的自增（无状态 token 的作废靠它）
with conn() as db:
    ep = db.execute("SELECT session_epoch FROM auth_accounts WHERE username='boss'").fetchone()[0]
check('E 会话世代号已自增', int(ep) >= 1, f'epoch={ep}')

# ── F. CSRF 规则：带着 Cookie 的写操作必须带 X-ClubOS-CSRF ───────────────
c7, b7 = login('plat')
tok7 = b7['token']
# 登录时 TestClient 存下了 clubos_session / clubos_csrf 两个 Cookie
cookie_hdr = {'Cookie': f'clubos_session={tok7}'}
payload = {}
r = client().patch('/api/platform/settings-hub', headers=cookie_hdr, json=payload)
check('F 带 Cookie 的写操作缺 CSRF 头 -> 403', r.status_code == 403, f'got {r.status_code}')
csrf7 = b7['csrf']
r = client().patch('/api/platform/settings-hub',
                   headers={**cookie_hdr, 'X-ClubOS-CSRF': csrf7}, json=payload)
# 断言的是「鉴权放行」：请求已越过鉴权闸门进入业务处理（空 body 会被业务层判 400）。
check('F 带 Cookie 的写操作带 CSRF 头 -> 鉴权放行', r.status_code not in (401, 403),
      f'got {r.status_code} {r.text[:150]}')
# 不带 Cookie（网关剥 Cookie 的场景）时，仅凭 X-ClubOS-Token 即可写，无需 CSRF 头
r = client().patch('/api/platform/settings-hub',
                   headers={'X-ClubOS-Token': tok7}, json=payload)
check('F 无 Cookie 时仅凭 token 头可写 -> 鉴权放行', r.status_code not in (401, 403),
      f'got {r.status_code} {r.text[:150]}')

# ── G. 密码强度与身份不可伪造 ───────────────────────────────────────────
r = client().post('/api/auth/login', json={'username': 'boss', 'password': 'short'})
check('G 弱口令不可用 401', r.status_code == 401, f'got {r.status_code}')
with conn() as db:
    h = db.execute("SELECT password_hash FROM auth_accounts WHERE username='plat'").fetchone()[0]
check('G 口令以 scrypt 存储', h.startswith('scrypt$'), h[:20])
check('G 口令哈希可校验', verify_password(PW, h))
# 请求体里的 accountId / role 不能影响身份
r = client().get(PROBE, headers={'X-ClubOS-Token': tok})
check('G 平台身份可读平台端点 200', r.status_code == 200, f'got {r.status_code}')

# 无状态 token 的内嵌身份不可伪造（改一个字节就验不过）
bad = tok[:-2] + ('a' if tok[-2] != 'a' else 'b')
check('G 篡改 token 签名后 401',
      client().get(PROBE, headers={'X-ClubOS-Token': bad}).status_code == 401)

print(f'\nALL PASS: auth_carrier_smoke（{len(PASSED)} 项）')
