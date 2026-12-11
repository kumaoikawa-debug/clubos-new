"""公众号长图（2026-12-11 v2）：不调用模型，把活动详情页的**全部内容**编排成长图。

需求（老板 2026-12-11 反馈 v1 不达标）：「我是让你直接生成活动详情里面的内容……
是把这些（C 端活动详情页整页）全部整理成一份有逻辑的宣传长图」——

v1 只拼了摘要+清单+价格，把详情页里最出彩的**杂志式叙事章节**（lead/narrative/
gallery/bigimage/numbercards 等已写好的章节标题+正文+大图）全丢了，行程也没读到
（master.itinerary 真实形状是 {day, schedule:[{time,text}]}，v1 按 time/content 读）。

v2 的信息架构（与 C 端详情页一一对应）：
  首屏 → 开篇（lead）→ 叙事章节（narrative/imagetext + 大图 + 图集 + 数字卡）
  → 关键信息速览（facts）→ 三日节奏一览（详情 timeline）→ 详细行程（master itinerary）
  → 费用说明（included/excluded）→ 出行清单（checklistGroups）→ 带队阵容（领队名册）
  → 团期与价格（团期 × 套餐）→ 报名与退改规则（与 C 端同源的产品固定文案）→ 注意事项
  → 收尾报名卡。

实现：
· 数据源 = activities 的 master/detail JSON + build_fact_pack（团期/领队/费用/清单）
          + 活动套餐表/领队名册（自有查询，失败静默降级）
· 版式   = 完全复用 longpic_template 的固定组件（代码侧排版，同一套 CSS），
           因为排版权在代码侧是 2026-10-08 定案（见 longpic_template.py 头注），不许反转。
· 不调模型 → 不产生 AI Credits 计费；产物 HTML 与 longpic 同构
  （{{media:ref}} 占位符），前端预览 / 下载 2 倍图 / 复制图文的管线原样复用。

每个字段都做「缺了就不渲染那一块」的容错，宁可少一块也不要编一个字。
"""
from __future__ import annotations

import re as _re
from typing import Any

import longpic_template as T
from longpic import build_fact_pack

# 注意事项用产品固定文案（与 C 端活动详情 noticesHtml 同源的标准条款，不是编造）。
_NOTICES = [
    '报名前请确认自身身体状况适合本次户外活动；如有心脑血管疾病、高血压、糖尿病、哮喘、癫痫、孕期等不宜剧烈运动的情形，请勿报名，隐瞒健康状况参加所产生的一切后果由参加人自行承担。',
    '活动期间请听从领队安排，不擅自离队、不进入未开放区域；因个人原因脱离队伍或违反安全指引造成的伤害、迷路、延误等，组织方不承担责任。',
    '如遇恶劣天气、地质灾害、政府管制或人数不足等不可抗力导致活动取消或改期，组织方将提前通知并协商退款或改期，不承担由此产生的额外交通、住宿等间接损失。',
    '户外环境存在固有风险（滑坠、落石、失温、野生动物等），请依清单准备装备，并自行确认或购买保险；组织方已尽合理提示与保障义务。',
    '请保持通讯畅通，出发前留意订单内的集合时间、地点与联络方式；迟到错过集合视为自动放弃，费用不退。',
    '保护自然环境，不乱扔垃圾、不破坏植被，请配合无痕山林（Leave No Trace）原则。',
]


def _clean_list(x: Any) -> list[str]:
    if not isinstance(x, (list, tuple)):
        return []
    out = []
    for it in x:
        s = str(it or '').strip()
        if s:
            out.append(s)
    return out


def _hero_lines(title: str) -> str:
    """首屏标题的确定性断行：优先在「｜」处分段；**只对含英文单词的段**在空格处二分
    （绝不让英文单词被硬切成两半）；纯中文段整段保留——模板的 wrap_title
    会在「× / ·」附近的空格处干净折行。"""
    out = []
    for seg in (title or '').split('｜'):
        seg = seg.strip()
        if not seg:
            continue
        if len(seg) <= 10 or not _re.search(r'[A-Za-z]{3,}', seg):
            out.append(seg)
        elif ' ' in seg:
            sp = [i for i, ch in enumerate(seg) if ch == ' ']
            mid = len(seg) // 2
            best = min(sp, key=lambda i: abs(i - mid))
            out += [seg[:best].strip(), seg[best:].strip()]
        else:
            out.append(seg)
    return '\n'.join(out[:3]) or title


def _price_value(x: Any) -> str:
    try:
        f = float(x)
    except (TypeError, ValueError):
        return ''
    return ('%g' % f) if f > 0 else ''


def _body(x: Any, cap: int = 900) -> str:
    """叙事正文照抄详情页，只做超长截断保护。"""
    return str(x or '').strip()[:cap]


# ────────────────────────── 附加数据（套餐 / 领队名册） ──────────────────────────

def _load_extra(club_id: int, activity_id: int) -> dict:
    """套餐名 + 领队名册（含专长/年限），失败静默降级为空。"""
    out: dict[str, Any] = {'packages': {}, 'leaders': []}
    try:
        from db import conn as _dbconn, rows as _dbrows  # 延迟导入：避免模块环
        with _dbconn() as c:
            for p in _dbrows(c.execute(
                    'SELECT id,name,note FROM activity_packages '
                    'WHERE activity_id=? AND club_id=?', (activity_id, club_id))):
                out['packages'][int(p.get('id') or 0)] = (
                    str(p.get('name') or '').strip(), str(p.get('note') or '').strip())
            seen: set[str] = set()
            for l in _dbrows(c.execute(
                    'SELECT ol.name AS ol_name, ol.role AS ol_role, '
                    'cl.role AS cl_role, cl.specialties, cl.years_exp '
                    'FROM occurrence_leaders ol '
                    'LEFT JOIN club_leaders cl ON cl.id=ol.leader_id '
                    'JOIN activity_occurrences ao ON ao.id=ol.occurrence_id '
                    'WHERE ao.activity_id=? AND ol.club_id=? '
                    'ORDER BY ao.start_at, ol.id', (activity_id, club_id))):
                nm = str(l.get('ol_name') or '').strip()
                if not nm or nm in seen:
                    continue
                seen.add(nm)
                role = str(l.get('ol_role') or l.get('cl_role') or '领队').strip()
                spec = _clean_list(l.get('specialties') if isinstance(l.get('specialties'), list)
                                   else [s.strip() for s in str(l.get('specialties') or '').replace('，', ',').split(',') if s.strip()])
                bits = [role]
                if spec:
                    bits.append(' / '.join(spec[:4]))
                try:
                    yr = int(l.get('years_exp') or 0)
                    if yr > 0:
                        bits.append('%d 年经验' % yr)
                except (TypeError, ValueError):
                    pass
                out['leaders'].append({'name': nm, 'role': ' · '.join(bits)})
    except Exception:
        pass
    return out


# ────────────────────────── 详情页叙事章节 → 长图版块 ──────────────────────────

def _story_sections(master: dict, detail: dict, allowed: set[str],
                    stats_pool: list) -> list[dict[str, Any]]:
    """detail.blocks（AI 杂志章节）→ 长图 sections。返回 [ {section, tag} ]。

    hero 块的首图在 build_doc 里单独处理；这里负责 lead / narrative / imagetext /
    gallery / bigimage / media / numbercards / facts / timeline。
    gallery、bigimage、media 这类纯图块**挂进前一个叙事章节**，不单独开节。
    """
    out: list[dict[str, Any]] = []
    cur: dict[str, Any] | None = None  # 当前可追加图片块的章节

    def _refs(b: dict, limit: int = 3) -> list[str]:
        rs = []
        for r in (b.get('mediaRefs') or []):
            r = str(r or '').strip()
            if r in allowed and r not in rs:
                rs.append(r)
            if len(rs) >= limit:
                break
        return rs

    def _photo_block(rs: list[str]) -> dict | None:
        if not rs:
            return None
        return {'type': 'photos', 'items': [{'ref': r, 'size': 'full'} for r in rs]}

    def _push(section: dict, tag: str):
        nonlocal cur
        out.append({'section': section, 'tag': tag})
        cur = section

    for b in (detail.get('blocks') or []):
        if not isinstance(b, dict):
            continue
        bt = str(b.get('type') or '').strip().lower()
        if bt == 'lead':
            head = str(b.get('headline') or '').strip()
            body = _body(b.get('body'))
            if not (head or body):
                continue
            _push({'title': head or '活动导语', 'lead': body, 'blocks': []}, 'PROLOGUE')
        elif bt in ('narrative', 'imagetext'):
            head = str(b.get('headline') or '').strip()
            body = _body(b.get('body'))
            pull = str(b.get('pull') or '').strip()
            if not (head or body):
                continue
            blocks: list[dict[str, Any]] = []
            if pull:
                blocks.append({'type': 'quote', 'text': pull})
            pb = _photo_block(_refs(b, 2))
            if pb:
                blocks.append(pb)
            _push({'title': head, 'lead': body, 'blocks': blocks}, 'STORY')
        elif bt == 'bigimage':
            pb = _photo_block(_refs(b, 1))
            if pb and cur is not None:
                cur.setdefault('blocks', []).append(pb)
        elif bt == 'gallery':
            pb = _photo_block(_refs(b, 3))
            if pb and cur is not None:
                cur.setdefault('blocks', []).append(pb)
        elif bt == 'media':
            pb = _photo_block(_refs(b, 2))
            if pb and cur is not None:
                cur.setdefault('blocks', []).append(pb)
        elif bt == 'numbercards':
            items = []
            for it in (b.get('items') or [])[:4]:
                if not isinstance(it, dict):
                    continue
                v = ''.join([str(it.get('value') or '').strip(),
                             (' ' + str(it.get('unit') or '').strip())
                             if str(it.get('unit') or '').strip() else '']).strip()
                k = str(it.get('label') or '').strip()
                if v or k:
                    items.append({'v': v, 'k': k})
            if items:
                blk = {'type': 'stats', 'items': items}
                if cur is not None:
                    cur.setdefault('blocks', []).append(blk)
                else:
                    stats_pool.append(blk)
        elif bt == 'facts':
            rows = []
            for it in _clean_list(b.get('items'))[:8]:
                if '：' in it:
                    k, v = it.split('：', 1)
                elif ':' in it:
                    k, v = it.split(':', 1)
                else:
                    k, v = '', it
                rows.append({'k': k.strip(), 'v': v.strip()})
            if rows:
                _push({'title': str(b.get('headline') or '').strip() or '关键信息速览',
                       'blocks': [{'type': 'params', 'items': rows}]}, 'INFO')
        elif bt == 'timeline':
            items = []
            for it in (b.get('items') or [])[:6]:
                if not isinstance(it, dict):
                    continue
                what = str(it.get('text') or it.get('what') or '').strip()
                if not what:
                    continue
                items.append({'time': str(it.get('time') or '').strip(),
                              'what': what,
                              'note': ' · '.join(_clean_list(it.get('meta'))[:2])})
            if items:
                blocks = [{'type': 'timeline', 'items': items}]
                lead = _body(b.get('text') or b.get('body'), 400)
                _push({'title': str(b.get('headline') or '').strip() or '行程节奏',
                       'lead': lead, 'blocks': blocks}, 'RHYTHM')
    return out


def build_doc(club_name: str, master: dict, detail: dict, pack: dict,
              extra: dict | None = None) -> dict:
    master = master if isinstance(master, dict) else {}
    detail = detail if isinstance(detail, dict) else {}
    pack = pack if isinstance(pack, dict) else {}
    extra = extra if isinstance(extra, dict) else {}
    pf = master.get('publicFacts') if isinstance(master.get('publicFacts'), dict) else {}

    title = str(master.get('title') or '').strip() or '活动长图'
    location = str(master.get('location') or pf.get('location') or '').strip()
    services = _clean_list(master.get('services'))

    # ---- 素材引用：全部详情页用到的照片都允许（不再截到前 6 张）----
    all_refs: list[str] = []
    for m in (master.get('media') or []):
        if isinstance(m, dict):
            r = str(m.get('ref') or '').strip()
            if r and r not in all_refs:
                all_refs.append(r)
    allowed = set(all_refs)

    # ---- 首屏：封面用详情 hero 块指定的那张，其余照旧 ----
    cover_ref = ''
    for b in (detail.get('blocks') or []):
        if isinstance(b, dict) and str(b.get('type') or '').lower() == 'hero':
            for r in (b.get('mediaRefs') or []):
                if str(r or '').strip() in allowed:
                    cover_ref = str(r).strip()
                    break
            if cover_ref:
                break
    if not cover_ref and all_refs:
        cover_ref = all_refs[0]

    lead_blk = next((b for b in (detail.get('blocks') or [])
                     if isinstance(b, dict) and str(b.get('type') or '').lower() == 'lead'), {})
    sub_lines = []
    if str(lead_blk.get('eyebrow') or '').strip():
        sub_lines.append(str(lead_blk['eyebrow']).strip())
    if services:
        sub_lines.append(' × '.join(services[:3]))
    meta_lines = []
    for k in ('duration', 'groupSize'):
        v = str(pf.get(k) or '').strip()
        if v:
            meta_lines.append(v)
    hero: dict[str, Any] = {
        'brand': club_name or '',
        'chip': (' · '.join([x for x in [location, '户外活动'] if x]))[:24],
        'title': _hero_lines(title),
        'sub': '\n'.join(sub_lines[:2]),
        'date': str(pf.get('date') or master.get('date') or '')[:10],
        'meta': '\n'.join(meta_lines[:2]),
        'media': cover_ref,
    }

    # ---- 章节序号在收尾统一编号 ----
    numbered: list[dict[str, Any]] = []

    def _emit(section: dict, tag: str):
        if section.get('blocks') or section.get('lead') or section.get('title'):
            numbered.append({'section': section, 'tag': tag})

    # 1) 详情页叙事章节（开篇 → 叙事/图集/数字卡 → 速览 → 节奏一览）
    stats_pool: list = []
    for item in _story_sections(master, detail, allowed, stats_pool):
        _emit(item['section'], item['tag'])
    if stats_pool:  # 极端情况：数字卡没有挂靠章节
        _emit({'title': '数据速览', 'blocks': stats_pool}, 'INFO')

    # 2) 详细行程：master.itinerary —— 兼容两种真实形状：
    #    ① 分组 {day, schedule:[{time,text}]}（新详情）② 扁平 [{time, content}]（旧活动）
    it = master.get('itinerary') if isinstance(master.get('itinerary'), list) else []
    flat_rows: list[dict[str, Any]] = []
    for x in it:
        if not isinstance(x, dict):
            continue
        day = str(x.get('day') or x.get('title') or '').strip()
        sched = x.get('schedule') if isinstance(x.get('schedule'), list) else \
            (x.get('items') if isinstance(x.get('items'), list) else None)
        if day and sched is not None:
            rows = []
            for s in sched:
                if not isinstance(s, dict):
                    continue
                what = str(s.get('text') or s.get('what') or s.get('content') or '').strip()
                if not what:
                    continue
                rows.append({'time': str(s.get('time') or '').strip(), 'what': what[:80]})
            if rows:
                _emit({'title': ('详细行程 · %s' % day) if day else '详细行程',
                       'blocks': [{'type': 'timeline', 'items': rows[:8]}]}, 'ITINERARY')
        else:
            what = str(x.get('text') or x.get('what') or x.get('content') or '').strip()
            if what:
                flat_rows.append({'time': str(x.get('time') or '').strip(), 'what': what[:80]})
    if flat_rows:
        _emit({'title': '详细行程',
               'blocks': [{'type': 'timeline', 'items': flat_rows[:12]}]}, 'ITINERARY')

    # 3) 费用说明：master.fees（included/excluded 为主，兼容中文键）
    fees = master.get('fees') if isinstance(master.get('fees'), dict) else {}
    inc = (_clean_list(fees.get('included')) or _clean_list(fees.get('包含'))
           or _clean_list(pack.get('fees', {}).get('inc')))
    exc = (_clean_list(fees.get('excluded')) or _clean_list(fees.get('不含'))
           or _clean_list(pack.get('fees', {}).get('exc')))
    if inc or exc:
        _emit({'title': '费用说明',
               'lead': '费用以报名页最终展示为准。' if not inc else '',
               'blocks': [{'type': 'fee', 'inc': inc, 'exc': exc}]}, 'FEE')

    # 4) 出行清单：checklistGroups 分组照抄，退化到平铺 checklist
    cg = master.get('checklistGroups') if isinstance(master.get('checklistGroups'), dict) else {}
    kit_blocks = []
    for key, label in (('required', '必备物品'), ('suggested', '建议携带'), ('public', '俱乐部提供')):
        items = _clean_list(cg.get(key))[:14]
        if items:
            kit_blocks.append({'type': 'kit', 'title': label, 'items': items})
    if not kit_blocks:
        flat = _clean_list(pack.get('checklist') or master.get('checklist'))[:14]
        if flat:
            kit_blocks.append({'type': 'kit', 'title': '自备装备', 'items': flat})
    if kit_blocks:
        _emit({'title': '出行清单', 'blocks': kit_blocks}, 'KIT')

    # 5) 带队阵容：真实派单领队（名册含专长/年限），没有名单就写服务配置
    leaders = [l for l in (extra.get('leaders') or pack.get('leaders') or [])
               if isinstance(l, dict) and str(l.get('name') or '').strip()]
    staff = str(pack.get('staffRatio') or '').strip()
    if leaders:
        _emit({'title': '带队阵容',
               'blocks': [{'type': 'team', 'items': leaders[:8]}]}, 'TEAM')
    elif staff or services:
        blk: list[dict[str, Any]] = []
        if staff:
            blk.append({'type': 'params', 'items': [{'k': '人员配置', 'v': staff}]})
        if services:
            blk.append({'type': 'params', 'items': [{'k': '服务保障', 'v': ' · '.join(services)}]})
        _emit({'title': '带队阵容', 'blocks': blk}, 'TEAM')

    # 6) 团期与价格：open 团期 × 套餐名（真值照抄）
    occ = [o for o in (pack.get('occurrences') or []) if isinstance(o, dict)]
    pkgs = extra.get('packages') if isinstance(extra.get('packages'), dict) else {}
    price_items = []
    for o in occ[:8]:
        label = str(o.get('label') or '').strip()
        date = str(o.get('date') or '').strip()
        if label and date and not _re.search(r'\d{1,2}月', label):
            label = (label + ' ' + date).strip()
        label = label or date or '团期'
        item: dict[str, Any] = {'label': label}
        p = _price_value(o.get('price'))
        if p:
            item['price'] = p
            item['unit'] = '/ 人'
        notes = []
        pk = pkgs.get(int(o.get('package_id') or 0)) if isinstance(o.get('package_id'), int) else None
        if pk and pk[0]:
            notes.append('套餐「%s」' % pk[0])
            if pk[1]:
                notes.append(pk[1])
        cap = int(o.get('capacity') or 0)
        if cap > 0:
            notes.append('名额 %d 人 · 余 %d 位' % (cap, max(cap - int(o.get('sold') or 0), 0)))
        if notes:
            item['note'] = ' · '.join(notes)
        price_items.append(item)
    if not price_items:
        p = _price_value(master.get('priceFrom') or master.get('price'))
        if p:
            price_items = [{'label': '活动价格', 'price': p, 'unit': '/ 人'}]
    if price_items:
        _emit({'title': '团期与价格', 'blocks': [{'type': 'prices', 'items': price_items}]}, 'PRICE')

    # 7) 报名与退改规则：refund_policy / participant_policy 与 C 端同源（extra 由 render 注入）
    pol = extra.get('policy') if isinstance(extra.get('policy'), dict) else {}
    rp = pol.get('refund') if isinstance(pol.get('refund'), dict) else {}
    pp = pol.get('participant') if isinstance(pol.get('participant'), dict) else {}
    pol_blocks: list[dict[str, Any]] = []
    if rp.get('enabled'):
        rows = [{'k': str(r.get('label') or ('出发前 %s 小时以上' % int(r.get('minHoursBefore') or 0))).strip(),
                 'v': '现金退款 %d%%' % int(r.get('cashRefundPercent') or 0)}
                for r in (rp.get('rules') or []) if isinstance(r, dict)]
        if rp.get('afterStartCashRefundPercent') is not None:
            rows.append({'k': '活动开始后', 'v': ('现金退款 %d%%' % int(rp['afterStartCashRefundPercent']))
                         if int(rp['afterStartCashRefundPercent'] or 0) > 0 else '不退现金'})
        if rows:
            pol_blocks.append({'type': 'params', 'items': rows[:8]})
    if pp:
        lines = []
        try:
            mx = int(pp.get('maxParticipantsPerOrder') or 8)
            lines.append('单笔最多报名 %d 人；每位参加人占 1 个名额。' % mx)
        except (TypeError, ValueError):
            pass
        lines.append('证件类型与证件号码为必填，付款前必须填写；紧急联系人等资料可在「我的订单」后补。'
                     if pp.get('allowIncompleteAtCheckout') is not False
                     else '本活动要求支付前完成全部报名资料（姓名、手机号、证件、紧急联系人）。')
        if pp.get('insuranceRequired'):
            bearer = str(pp.get('insuranceBearer') or '').strip()
            lines.append('本活动需要保险资料，报名后请在订单中心维护投保信息。'
                         + ('（保险由俱乐部承担）' if bearer == 'club' else ''))
        if pp.get('allowParticipantReplacement'):
            try:
                lines.append('出发前至少 %d 小时，允许自助转让名额给其他人。'
                             % int(pp.get('replacementCutoffHours') or 0))
            except (TypeError, ValueError):
                pass
        if lines:
            pol_blocks.append({'type': 'params', 'items': [{'k': '报名', 'v': t} for t in lines[:8]]})
    if pol_blocks:
        _emit({'title': '报名与退改规则', 'blocks': pol_blocks}, 'POLICY')

    # 8) 注意事项：产品固定条款（与 C 端一致）
    _emit({'title': '注意事项', 'blocks': [{'type': 'params', 'items': [
        {'k': '0%d' % (i + 1), 'v': t} for i, t in enumerate(_NOTICES)]}]}, 'NOTICE')

    # ---- 收尾报名 ----
    form = []
    date = str(pf.get('date') or master.get('date') or '').strip()
    if date:
        form.append({'k': '时间', 'v': date})
    if location:
        form.append({'k': '地点', 'v': location})
    if meta_lines:
        form.append({'k': '规模', 'v': meta_lines[0]})
    signup: dict[str, Any] = {
        'enRoll': 'JOIN US',
        'title': title,
        'sub': ' · '.join([x for x in [date, location] if x]),
        'form': form,
        'footBrand': club_name or '',
    }
    p = _price_value(master.get('priceFrom') or master.get('price'))
    if not p and occ:
        p = _price_value(occ[0].get('price'))
    if p:
        tail_refs = [r for r in all_refs if r != cover_ref]
        signup['product'] = {'price': p, 'unit': '/ 人',
                             'inc': inc or services[:6],
                             'media': tail_refs[-2:]}
    doc: dict[str, Any] = {'title': title, 'theme': 'minimal', 'hero': hero, 'signup': signup}

    # ---- 统一编号 eyebrow ----
    sections = []
    for i, item in enumerate(numbered, 1):
        sec = item['section']
        sec['eyebrow'] = '%02d — %s' % (i, item['tag'])
        sections.append(sec)
    doc['sections'] = sections
    return doc


def render(club_id: int, activity_id: int, master: dict, detail: dict,
           cover_url: str | None = None, seed: int = 0) -> tuple[str, dict]:
    """组内容 JSON 并渲染成长图 HTML。返回 (html, doc)。不调模型、不计费。"""
    pack = build_fact_pack(club_id, activity_id, master)
    club_name = str(pack.get('club') or '').strip()
    extra = _load_extra(club_id, activity_id)
    # 退改 / 报名政策在 activities 表（app.py 侧才有行对象），这里自查一次。
    try:
        from db import conn as _dbconn, rows as _dbrows
        with _dbconn() as c:
            row_ = _dbrows(c.execute(
                'SELECT refund_policy_json, participant_form_policy_json '
                'FROM activities WHERE id=? AND club_id=?', (activity_id, club_id)))
            if row_:
                import json as _json
                extra['policy'] = {
                    'refund': _json.loads(row_[0].get('refund_policy_json') or '{}') or {},
                    'participant': _json.loads(row_[0].get('participant_form_policy_json') or '{}') or {},
                }
    except Exception:
        pass
    doc = build_doc(club_name, master, detail, pack, extra)
    html = T.render(doc, set(all_refs_of(master)), cover_url, seed, all_refs_of(master))
    return html, doc


def all_refs_of(master: dict) -> list[str]:
    refs: list[str] = []
    for m in (master.get('media') or []):
        if isinstance(m, dict):
            r = str(m.get('ref') or '').strip()
            if r and r not in refs:
                refs.append(r)
    return refs
