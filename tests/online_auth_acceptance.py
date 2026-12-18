"""线上验收：一次跑完「发版取证 + 鉴权链路判定」。

用途
----
发版后用它回答两个问题：
  1. 新代码确实上线了吗？（通用发版取证：五端 200 / 源码不外泄 / openapi / ai-mode）
  2. 鉴权修好了吗？（令牌载体能不能穿过网关注入的 Authorization？登出后令牌死没死？）

设计约束
--------
* **只读**：除「登录 / 登出」外不写任何业务数据；探针端点一律用 GET。
  登出只作废本次登录签发的那张令牌，不会影响其它设备（新代码登录不再踢同账号其它会话）。
* **不打印口令 / 令牌**：只打印长度与前缀摘要。
* **阶段自适应**：脚本先探测「登录门」当前是开是关，再按实际状态给判定，
  免得「关免登录前跑一遍全红」被误读成故障。
  （登录门关着时 /openapi.json、/app.py 会被鉴权层挡成 401，而不是 200/404 —— 这是对的。）

用法
----
    # 第 1 步发版后（免登录仍开）
    python3 tests/online_auth_acceptance.py \
        --base https://clubos-backend.app.workbuddy.host \
        --sharecode TMMVIUMR36 \
        --user admin --pass '新口令' --role platform

    # 第 3 步关免登录后（同一命令重跑，自动按新状态判定）
    # 口令也可走环境变量，避免进 shell 历史：
    #   CLUBOS_ACCEPT_USER / CLUBOS_ACCEPT_PASS
"""
import argparse
import json
import os
import sys
import urllib.error
import urllib.request

GATEWAY = 'Bearer gateway-injected-garbage-value'


class NoRedirect(urllib.request.HTTPRedirectHandler):
    """不跟随 3xx：用于「未登录访问后台页」这类要看原始状态码的判定。"""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def request(url, headers=None, method='GET', body=None, follow=True, timeout=20):
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(url, data=data, method=method)
    r.add_header('Content-Type', 'application/json')
    for k, v in (headers or {}).items():
        r.add_header(k, v)
    opener = urllib.request.build_opener() if follow else urllib.request.build_opener(NoRedirect)
    try:
        with opener.open(r, timeout=timeout) as resp:
            return resp.status, resp.read().decode('utf-8', 'replace')
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode('utf-8', 'replace')
    except Exception as e:
        return -1, str(e)


class Report:
    def __init__(self):
        self.fail = 0
        self.info = 0

    def check(self, label, ok, detail=''):
        if not ok:
            self.fail += 1
        print(f'{"PASS" if ok else "FAIL"} {label}' + (f'  —— {detail}' if detail else ''))
        return ok

    def note(self, label, detail):
        self.info += 1
        print(f'INFO {label}  —— {detail}')

    def section(self, title):
        print(f'\n=== {title} ===')

    def summary(self):
        print(f'\n{"ALL PASS" if self.fail == 0 else "FAIL=" + str(self.fail)}：'
              f'判定项 {self.fail + self.info}（FAIL {self.fail} / INFO {self.info}）')
        return 0 if self.fail == 0 else 1


def main():
    ap = argparse.ArgumentParser(description='ClubOS 线上鉴权验收')
    ap.add_argument('--base', default='https://clubos-backend.app.workbuddy.host')
    ap.add_argument('--sharecode', default='TMMVIUMR36')
    ap.add_argument('--user', default=os.getenv('CLUBOS_ACCEPT_USER', ''))
    ap.add_argument('--pass', dest='pwd', default=os.getenv('CLUBOS_ACCEPT_PASS', ''))
    ap.add_argument('--role', choices=['platform', 'club'], default='platform',
                    help='验收账号角色，决定用哪个探针端点（platform→settings-hub，club→club settings）')
    ap.add_argument('--club-id', default='1')
    ap.add_argument('--expect-version', default='0.25.1',
                    help='/api/health 版本串期望前缀 —— 用来证明「线上跑的是这版代码」')
    args = ap.parse_args()

    base = args.base.rstrip('/')
    sc = args.sharecode
    q = f'?sharecode={sc}'
    R = Report()
    # 网关门禁只在托管托管网关后面才存在；本地实例没有网关
    has_gateway = 'workbuddy.host' in base

    print(f'目标：{base}    账号：{args.user or "(未提供)"}    角色：{args.role}')

    # ---------- 0. 阶段探测（匿名，无需凭据） ----------
    R.section('0. 阶段探测（登录门开关）')
    st, _ = request(f'{base}/api/club/{args.club_id}/settings{q}')
    if st == 200:
        gate = 'open'
        R.note('当前登录门', '开着（免登录生效）—— 第 1 步发版后的状态')
    elif st == 401:
        gate = 'closed'
        R.note('当前登录门', '已关闭 —— 第 3 步已达成')
    else:
        gate = 'unknown'
        R.check('登录门状态可判定', False, f'匿名探针返回 {st}')

    # ---------- A. 通用发版取证 ----------
    R.section('A. 通用发版取证（代码确实上线了吗）')
    st, txt = request(f'{base}/api/health{q}')
    R.check('A1 /api/health 200', st == 200, f'got {st}')
    if st == 200:
        try:
            ver = json.loads(txt).get('version', '')
            R.check(f'A2 版本串是 {args.expect_version}（证明线上跑的是这版代码）',
                    ver.startswith(args.expect_version), f'got {ver!r}')
        except Exception:
            R.check('A2 版本串可解析', False, txt[:100])

    # 登录门开着 → 静态/文档路径由应用直接处理（openapi 200、.py 404）；
    # 登录门关着 → 这些路径先被鉴权层挡成 401（同样说明源码没外泄）。
    st, _ = request(f'{base}/openapi.json{q}')
    if gate == 'open':
        R.check('A3 /openapi.json 200（登录门开着时公开可读）', st == 200, f'got {st}')
    else:
        R.check('A3 /openapi.json 被鉴权层拦下（401/404，源码不外泄）',
                st in (401, 404), f'got {st}')

    st, _ = request(f'{base}/app.py{q}')
    R.check('A4 /app.py 源码不外泄（401/403/404 皆可）',
            st in (401, 403, 404), f'got {st}')

    for path in ('/web', '/club', '/platform', '/leader', '/home'):
        st, _ = request(f'{base}{path}{q}')
        R.check(f'A5 五端页面壳 {path} 200', st == 200, f'got {st}')

    if has_gateway:
        st, _ = request(f'{base}/api/health')  # 不带 sharecode
        R.check('A6 无 sharecode 被网关门禁拦下（401/403）', st in (401, 403), f'got {st}')
    else:
        R.note('A6 无 sharecode 网关门禁', '跳过（本地实例没有网关，该门禁只在线上存在）')

    st, txt = request(f'{base}/api/club/{args.club_id}/ai-mode{q}')
    R.check('A7 ai-mode 可读（确认 MOCK_AI 生效）', st == 200, f'got {st}')
    if st == 200:
        R.note('A8 AI 模式', txt.strip()[:120])

    # ---------- B. 鉴权链路（本次修复的核心） ----------
    R.section('B. 鉴权链路（本次修复的核心判据）')
    if not args.user or not args.pwd:
        R.check('B0 已提供验收账号', False, '缺 --user/--pass（或 CLUBOS_ACCEPT_USER/PASS）')
        return R.summary()

    st, txt = request(f'{base}/api/auth/login{q}', method='POST',
                      body={'username': args.user, 'password': args.pwd})
    if not R.check('B1 登录 200', st == 200, f'got {st} {txt[:120]}'):
        return R.summary()
    try:
        tok = json.loads(txt)['token']
    except Exception:
        R.check('B2 登录响应含 token', False, txt[:120])
        return R.summary()
    R.check('B2 登录响应含 token', True, f'长度 {len(tok)} 字节')

    probe = (f'{base}/api/platform/settings-hub{q}' if args.role == 'platform'
             else f'{base}/api/club/{args.club_id}/settings{q}')
    R.note('B3 探针端点', probe.split('?')[0])

    # 该探针端点在免登录模式下也强制鉴权 → 是唯一可信的鉴权探针
    st, _ = request(probe)
    R.check('B4 无凭证 401（探针端点始终强制鉴权）', st == 401, f'got {st}')
    st, _ = request(probe, {'Authorization': GATEWAY, 'X-ClubOS-Token': 'garbage'})
    R.check('B5 全垃圾凭证 401', st == 401, f'got {st}')

    # ★ 核心判据：修复前必然 401（网关注入的 Authorization 屏蔽了令牌载体）
    st, _ = request(probe, {'X-ClubOS-Token': tok})
    R.check('B6 ★ X-ClubOS-Token 载体生效（修复前 401）', st == 200, f'got {st}')

    st, _ = request(probe, {'Authorization': 'Bearer ' + tok})
    if has_gateway:
        # 托管网关会**覆盖**客户端的 Authorization 头（自己注入平台级凭证），
        # 所以 Bearer 通道在网关上根本到不了后端 —— 这不是后端 bug。
        # 判定实验（同一张离线签发、经验证有效的令牌）：
        #   X-ClubOS-Token → 200；X-App-Session → 200；Authorization → 401。
        # 本地无网关实例上 Bearer 是通的，故此处降级为 INFO 并说明。
        R.note('B7 Bearer 载体（网关上被覆盖，属预期限制）', f'got {st} —— 经网关时 Authorization 头被替换；'
              '对外 API 请用 X-ClubOS-Token')
    else:
        R.check('B7 Bearer 载体生效', st == 200, f'got {st}')

    st, _ = request(probe, {'Authorization': GATEWAY, 'X-ClubOS-Token': tok})
    R.check('B8 ★ 网关注入垃圾 Authorization 不再屏蔽令牌载体', st == 200, f'got {st}')

    st, _ = request(f'{probe}&sid={tok}', {'Authorization': GATEWAY})
    R.check('B9 ?sid= 查询参数载体生效', st == 200, f'got {st}')

    st, _ = request(probe, {'Authorization': GATEWAY, 'X-App-Session': tok})
    R.check('B10 X-App-Session 中性头载体生效', st == 200, f'got {st}')

    st, _ = request(probe, {'Authorization': GATEWAY, 'Cookie': f'clubos_session={tok}'})
    R.check('B11 Cookie 载体生效', st == 200, f'got {st}')

    st, txt = request(probe, {'X-ClubOS-Token': tok})
    R.check('B12 响应体不含令牌明文', st == 200 and tok not in txt, f'got {st}')

    # ---------- C. 撤销 ----------
    R.section('C. 撤销（登出后令牌必须立即失效）')
    st, _ = request(f'{base}/api/auth/logout{q}', {'X-ClubOS-Token': tok}, method='POST')
    R.check('C1 登出接口 200', st == 200, f'got {st}')
    st, _ = request(probe, {'X-ClubOS-Token': tok})
    R.check('C2 ★ 登出后同一令牌 401（撤销生效）', st == 401, f'got {st}')

    # ---------- D. 阶段判定结论 ----------
    R.section('D. 阶段结论')
    # 注意：demo 模式下**后台页壳本来就返回 200**（后端不拦页壳，由前端拿
    # /api/auth/me 的 401 去跳登录页）。所以「登录门是否关着」的真判据是
    # /api/auth/me：关着 → 401；开着 → 200 且返回内测兜底身份。
    st_me, txt_me = request(f'{base}/api/auth/me{q}')
    if gate == 'closed':
        R.check('D1 匿名 /api/auth/me 401（前端据此跳登录）', st_me == 401, f'got {st_me}')
        R.check('D2 响应不含内测兜底身份', '"accountId"' not in txt_me, txt_me[:100])
        st2, _ = request(f'{base}/club{q}', follow=False)
        R.note('D3 后台页壳', f'{st2}（demo 不拦页壳属预期；真正拦的是管理接口）')
        R.note('D4 下一步', '第 3 步已达成；第 4 步（切 production 模式）见上线方案第三节')
    elif gate == 'open':
        R.check('D1 匿名 /api/auth/me 返回内测兜底身份（说明免登录仍开）',
                st_me == 200, f'got {st_me}')
        R.note('D2 下一步', '小程序发版后，再去掉 startCmd 里的 CLUBOS_TEST_OPEN=1 重发，即第 3 步')
    return R.summary()


if __name__ == '__main__':
    sys.exit(main())
