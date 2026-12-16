"""自助修改后台登录密码回归（2026-12-16）。

自带隔离库 + production 模式，覆盖：
  1. 未登录调用 -> 401
  2. 旧密码错误 -> 400，且密码未被改动
  3. 新密码太短 -> 400
  4. 两次一致 + 正确旧密码 -> 200，随后旧密码失效、新密码可登录
  5. 只改当前登录账号，不影响其它账号（无越权）
  6. 受限员工也能改自己的密码
  7. token-header 载体（线上网关穿透同款）同样可用

任何 import app 的脚本都会在模块级 init_db()，所以隔离必须在 import 之前完成。
"""
import os, sys, secrets, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
_tmp = tempfile.TemporaryDirectory(prefix='clubos_chpwd_')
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

PW = 'Secure-Test-Password-2026!'
NEW = 'BrandNew-Password-2026!!!'

with conn() as c:
    c.execute("INSERT INTO clubs(name,status,plan) VALUES('PwdClub','active','pro')")
    c.execute("INSERT INTO clubs(name,status,plan) VALUES('OtherClub','active','pro')")
    c.executemany(
        "INSERT INTO auth_accounts(username,password_hash,role,club_id,staff_perms_json) VALUES(?,?,'club',?,?)",
        [
            ('boss1', hash_password(PW), 1, None),
            ('staff1', hash_password(PW), 1, '{"views":["settings"]}'),
            ('boss2', hash_password(PW), 2, None),
        ],
    )


def fresh():
    c = TestClient(app.app, base_url='https://testserver')
    r = c.post('/api/auth/login', json={'username': 'boss1', 'password': PW})
    assert r.status_code == 200, (r.status_code, r.text)
    return c, r.json()


def check(name, cond, extra=''):
    assert cond, f'{name} FAIL {extra}'
    print('PASS', name)


# 1) 未登录
anon = TestClient(app.app, base_url='https://testserver')
r = anon.post('/api/auth/change-password', json={'oldPassword': PW, 'newPassword': NEW})
check('未登录改密被拒 401', r.status_code == 401, r.text)

# 2) 旧密码错误
c, body = fresh()
csrf = c.cookies.get('clubos_csrf')
r = c.post('/api/auth/change-password', json={'oldPassword': 'Wrong-Old-Password-2026!', 'newPassword': NEW},
           headers={'x-clubos-csrf': csrf})
check('旧密码错误被拒 400', r.status_code == 400, r.text)
with conn() as db:
    h = db.execute("SELECT password_hash FROM auth_accounts WHERE username='boss1'").fetchone()[0]
check('旧密码错误时密码未改动', verify_password(PW, h))

# 3) 新密码太短
r = c.post('/api/auth/change-password', json={'oldPassword': PW, 'newPassword': 'short'},
           headers={'x-clubos-csrf': csrf})
check('新密码太短被拒 400', r.status_code == 400, r.text)

# 4) 成功改密：cookie + CSRF 载体
r = c.post('/api/auth/change-password', json={'oldPassword': PW, 'newPassword': NEW},
           headers={'x-clubos-csrf': csrf})
check('正确旧密码改密成功 200', r.status_code == 200, r.text)
check('旧密码登录失败 401',
      TestClient(app.app, base_url='https://testserver').post(
          '/api/auth/login', json={'username': 'boss1', 'password': PW}).status_code == 401)
check('新密码登录成功 200',
      TestClient(app.app, base_url='https://testserver').post(
          '/api/auth/login', json={'username': 'boss1', 'password': NEW}).status_code == 200)

# 5) 只改当前账号：boss2 仍用原密码
check('其它俱乐部账号密码未受影响',
      TestClient(app.app, base_url='https://testserver').post(
          '/api/auth/login', json={'username': 'boss2', 'password': PW}).status_code == 200)

# 6) 受限员工也能改自己的密码（token-header 载体）
c2 = TestClient(app.app, base_url='https://testserver')
r = c2.post('/api/auth/login', json={'username': 'staff1', 'password': PW})
assert r.status_code == 200
tok = r.json()['token']
c2.cookies.clear()  # 清掉 cookie，模拟网关剥离 Cookie 后仅靠 token 头穿透的场景
r = c2.post('/api/auth/change-password', json={'oldPassword': PW, 'newPassword': NEW},
            headers={'X-ClubOS-Token': tok})
check('员工自助改密成功（token-header 载体）', r.status_code == 200, r.text)
check('员工新密码可登录',
      TestClient(app.app, base_url='https://testserver').post(
          '/api/auth/login', json={'username': 'staff1', 'password': NEW}).status_code == 200)

# 7) 新密码与旧密码相同被拒（用新密码登录后尝试改成同一个）
c3 = TestClient(app.app, base_url='https://testserver')
r = c3.post('/api/auth/login', json={'username': 'boss1', 'password': NEW})
csrf3 = c3.cookies.get('clubos_csrf')
r = c3.post('/api/auth/change-password', json={'oldPassword': NEW, 'newPassword': NEW},
            headers={'x-clubos-csrf': csrf3})
check('新旧密码相同被拒 400', r.status_code == 400, r.text)

print('\nALL PASS: change_password_smoke')
