"""线上故障场景的端到端复现（真实 HTTP，模拟托管网关注入 Authorization 头）。

用途：修复前用它复现「登录 200 → 业务请求全 401」，修复后用它证明已修复。
不是回归测试（回归测试见 tests/auth_carrier_smoke.py），是取证脚本。
"""
import json
import sys
import urllib.request
import urllib.error

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8126'
PW = 'Staging-2026-ClubOS-demo!'
GATEWAY = 'Bearer gateway-injected-garbage-value'


def req(path, headers=None, method='GET', body=None):
    url = BASE + path
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(url, data=data, method=method)
    r.add_header('Content-Type', 'application/json')
    for k, v in (headers or {}).items():
        r.add_header(k, v)
    try:
        with urllib.request.urlopen(r, timeout=15) as resp:
            return resp.status, resp.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()
    except Exception as e:
        return -1, str(e)


def row(label, status, expect):
    mark = 'PASS' if status == expect else 'FAIL'
    print(f'{mark} {label}: {status} (期望 {expect})')
    return status == expect


ok = True
print('=== 1. 登录（发放令牌）===')
st, txt = req('/api/auth/login', method='POST', body={'username': 'club1_admin', 'password': PW})
print(f'登录状态 {st}')
if st != 200:
    print('登录失败，终止：', txt)
    sys.exit(1)
tok = json.loads(txt)['token']
print(f'令牌长度 {len(tok)} 字节，前缀 {tok[:24]}…')

print('\n=== 2. 载体矩阵（平台探针 /api/platform/settings-hub，平台角色才可读）===')
st, _ = req('/api/platform/settings-hub', {'Authorization': 'Bearer ' + tok})
ok &= row('Bearer 载体', st, 403)  # 俱乐部角色读平台端点 -> 鉴权通过但角色不符 = 403
st, _ = req('/api/platform/settings-hub', {'X-ClubOS-Token': tok})
ok &= row('X-ClubOS-Token 载体', st, 403)

print('\n=== 3. ★ 核心场景：网关注入垃圾 Authorization + 有效 X-ClubOS-Token ===')
st, txt = req('/api/club/1/settings', {'Authorization': GATEWAY, 'X-ClubOS-Token': tok})
ok &= row('垃圾 Authorization 不再屏蔽 X-ClubOS-Token', st, 200)
st, txt = req('/api/club/1/settings', {'Authorization': GATEWAY, 'X-ClubOS-Token': tok})
print('   响应片段:', txt[:80])

print('\n=== 4. 其余载体在网关注入 Authorization 的前提下也必须可用 ===')
for label, headers in [
    ('?sid=', {'Authorization': GATEWAY}),
    ('Cookie', {'Authorization': GATEWAY, 'Cookie': f'clubos_session={tok}'}),
    ('X-App-Session', {'Authorization': GATEWAY, 'X-App-Session': tok}),
]:
    path = '/api/club/1/settings'
    if label == '?sid=':
        path += f'?sid={tok}'
    st, _ = req(path, headers)
    ok &= row(f'{label} 载体（带垃圾 Authorization）', st, 200)

print('\n=== 5. 无凭证必须 401（不能因为多载体就放行）===')
st, _ = req('/api/club/1/settings')
ok &= row('完全无凭证', st, 401)
st, _ = req('/api/club/1/settings', {'Authorization': GATEWAY, 'X-ClubOS-Token': 'garbage'})
ok &= row('全垃圾凭证', st, 401)

print('\n=== 6. 登出后令牌立即失效 ===')
st, _ = req('/api/auth/logout', {'X-ClubOS-Token': tok}, method='POST')
ok &= row('登出接口', st, 200)
# 注意：这里刻意不带垃圾 Authorization —— 否则旧代码会因载体短路而"假通过"，
# 测的就不是登出是否真的撤销了令牌。
st, _ = req('/api/club/1/settings', {'X-ClubOS-Token': tok})
ok &= row('登出后旧令牌（不带其它载体）', st, 401)

print('\n' + ('ALL PASS：线上故障场景已修复' if ok else 'FAIL：仍有场景不通过'))
sys.exit(0 if ok else 1)
