"""平台手动设置俱乐部后台账户名/密码 + 手机号账户名回归（2026-12-16）。

覆盖：
  1. 审核通过时账户名取联系人手机号（非随机 club{id}）
  2. 平台改账户名成功，旧名失效、新名可登录
  3. 平台改密码成功，返回明文、旧密码失效、新密码可登录
  4. 账户名全局重复被拒 409，且不改动
  5. 密码 <14 位被拒 400
  6. 未登录 / 俱乐部角色越权调用平台接口被拒
  7. 只作用于目标俱乐部账户，不影响其它账号
  8. 老俱乐部（无账户）用 /account 补建并采用指定账户名

隔离库 + production 模式；任何 import app 前完成环境隔离。
"""
import os, sys, secrets, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
_tmp = tempfile.TemporaryDirectory(prefix='clubos_platacct_')
os.environ.update({
    'CLUBOS_DB_PATH': str(Path(_tmp.name) / 'clubos.db'),
    'CLUBOS_SECURITY_MODE': 'production',
    'MOCK_AI': '0', 'COMMERCE_PROVIDER': 'medusa',
    'CLUBOS_PUBLIC_BASE_URL': 'https://testserver',
    'CLUBOS_AUTH_SIGNING_KEY': secrets.token_urlsafe(56),
    'CLUBOS_COMMERCE_WEBHOOK_SECRET': secrets.token_urlsafe(40),
})

import app
from db import conn
from security_v025 import hash_password, verify_password
from fastapi.testclient import TestClient

PLAT_PW = 'Platform-Admin-Pass-2026!'
B = 'https://testserver'


def check(name, cond, extra=''):
    assert cond, f'{name} FAIL {extra}'
    print('PASS', name)


def cli():
    return TestClient(app.app, base_url=B)


def login(c, username, password):
    r = c.post('/api/auth/login', json={'username': username, 'password': password})
    assert r.status_code == 200, (username, r.status_code, r.text)
    return c.cookies.get('clubos_csrf')


def acct(username):
    with conn() as db:
        return db.execute("SELECT * FROM auth_accounts WHERE username=?", (username,)).fetchone()


# ---- 播种：平台管理员 + 两个俱乐部（一个待审核、一个已有账户） ----
with conn() as c:
    c.execute("INSERT INTO auth_accounts(username,password_hash,role,status,platform_department) VALUES(?,?,'platform','active','all')",
              ('platadmin', hash_password(PLAT_PW)))
    c.execute("INSERT INTO clubs(name,status,plan,contact_phone) VALUES('NewClub','pending','pro','13800138000')")
    c.execute("INSERT INTO clubs(name,status,plan,contact_phone) VALUES('OldClub','active','pro','13900139000')")
    c.execute("INSERT INTO clubs(name,status,plan,contact_phone) VALUES('NoAcctClub','active','pro','13500135000')")
    c.execute("INSERT INTO auth_accounts(username,password_hash,role,club_id,status) VALUES('boss_old',?,'club',2,'active')",
              (hash_password('Old-Club-Password-2026!'),))

# ---- 1) 审核通过：账户名取手机号 ----
c = cli(); csrf = login(c, 'platadmin', PLAT_PW)
r = c.patch('/api/platform/clubs/1/status',
            json={'status': 'active', 'assignTrial': True},
            headers={'x-clubos-csrf': csrf})
check('审核通过 200', r.status_code == 200, r.text)
acc = r.json().get('account', {})
check('账户名=联系人手机号（非 club1）', acc.get('username') == '13800138000', acc)
check('开通返回一次性明文密码', bool(acc.get('password')), acc)
check('手机号账户真实落库', acct('13800138000') is not None)

# ---- 2) 平台改账户名（手机号 -> 新手机号） ----
r = c.patch('/api/platform/clubs/1/account', json={'username': '13700137000'},
            headers={'x-clubos-csrf': csrf})
check('改账户名 200', r.status_code == 200, r.text)
check('返回新账户名', r.json()['account']['username'] == '13700137000')
check('旧账户名已不存在', acct('13800138000') is None)
check('新账户名可登录', login(cli(), '13700137000', acc['password']) is not None)

# ---- 3) 平台改密码 ----
NEWPWD = 'Platform-Set-NewPass-2026!'
r = c.patch('/api/platform/clubs/1/account', json={'password': NEWPWD},
            headers={'x-clubos-csrf': csrf})
check('改密码 200', r.status_code == 200, r.text)
check('返回明文新密码', r.json()['account']['password'] == NEWPWD)
check('旧密码失效 401',
      cli().post('/api/auth/login', json={'username': '13700137000', 'password': acc['password']}).status_code == 401)
check('新密码可登录',
      cli().post('/api/auth/login', json={'username': '13700137000', 'password': NEWPWD}).status_code == 200)

# ---- 4) 账户名重复被拒 ----
r = c.patch('/api/platform/clubs/1/account', json={'username': 'boss_old'},
            headers={'x-clubos-csrf': csrf})
check('重复账户名 409', r.status_code == 409, r.text)
check('重复被拒后原账户名未变', acct('13700137000') is not None)

# ---- 5) 密码太短被拒 ----
r = c.patch('/api/platform/clubs/1/account', json={'password': 'short'},
            headers={'x-clubos-csrf': csrf})
check('密码太短 400', r.status_code == 400, r.text)

# ---- 6) 越权：未登录 + 俱乐部角色 ----
check('未登录 401',
      cli().patch('/api/platform/clubs/1/account', json={'username': 'x'}).status_code == 401)
club_c = cli(); login(club_c, 'boss_old', 'Old-Club-Password-2026!')
check('俱乐部角色越权 403',
      club_c.patch('/api/platform/clubs/1/account', json={'username': 'x'}).status_code == 403)

# ---- 7) 不影响其它俱乐部账户 ----
check('其它俱乐部账户仍在', acct('boss_old') is not None)
check('其它俱乐部密码未变',
      cli().post('/api/auth/login', json={'username': 'boss_old', 'password': 'Old-Club-Password-2026!'}).status_code == 200)

# ---- 8) 无账户俱乐部经 /account 补建并采用指定名 ----
r = c.patch('/api/platform/clubs/3/account', json={'username': '13600136000'},
            headers={'x-clubos-csrf': csrf})
check('补建账户 200', r.status_code == 200, r.text)
check('补建采用指定账户名', acct('13600136000') is not None)
check('补建未触碰其它俱乐部 boss_old', acct('boss_old') is not None)
print('\nALL PASS: platform_club_account_smoke')
