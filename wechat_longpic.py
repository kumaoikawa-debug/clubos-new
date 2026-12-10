"""公众号长图（2026-12-10）：不调用模型，直接把活动详情的全部信息排版成长图。

需求（老板 2026-12-10）：「智能生成公众号图文」不再单独让 AI 重写一遍内容，
而是直接把活动详情里的所有信息（活动内容、行程、费用说明、出行清单、领队、
团期、价格、注意事项）按长图的形式设计排版出来。

实现：
· 数据源 = activities 的 master/detail JSON + build_fact_pack（团期/领队/费用/清单）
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
    '报名前请确认自身身体状况适合本次户外活动，如有不宜剧烈运动的情形请勿报名',
    '请按「出行清单」自备装备，并全程听从领队安排，不得擅自离队',
    '户外活动受天气等不可控因素影响，极端天气可能调整或取消行程，以出发前通知为准',
    '请爱护自然环境，不留下垃圾，不伤害野生动植物',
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


def _fee_rows(fees: dict) -> list[dict]:
    """fees 兼容两种真实形态：{newCustomer,member,note} 与 {包含:[],不含:[]}。"""
    rows: list[dict] = []
    for k, label in (('newCustomer', '新客价'), ('member', '会员价')):
        v = str(fees.get(k) or '').strip()
        if v:
            rows.append({'k': label, 'v': v})
    note = str(fees.get('note') or '').strip()
    if note:
        rows.append({'k': '说明', 'v': note})
    return rows


def _pick_photos(master: dict, limit: int = 6) -> list[str]:
    refs = []
    for m in (master.get('media') or []):
        if isinstance(m, dict):
            r = str(m.get('ref') or '').strip()
            if r and r not in refs:
                refs.append(r)
    return refs[:limit]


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


def build_doc(club_name: str, master: dict, detail: dict, pack: dict) -> dict:
    master = master if isinstance(master, dict) else {}
    detail = detail if isinstance(detail, dict) else {}
    pack = pack if isinstance(pack, dict) else {}
    pf = master.get('publicFacts') if isinstance(master.get('publicFacts'), dict) else {}

    title = str(master.get('title') or '').strip() or '活动长图'
    location = str(master.get('location') or pf.get('location') or '').strip()
    services = _clean_list(master.get('services'))
    checklist = _clean_list(pack.get('checklist') or master.get('checklist'))
    refs = _pick_photos(master)
    allowed = set(refs)

    # ---- 首屏 ----
    sub_lines = []
    if services:
        sub_lines.append(' × '.join(services[:3]))
    if location:
        sub_lines.append(location)
    meta_lines = []
    for k in ('distance', 'team', 'transport'):
        v = str(pf.get(k) or '').strip()
        if v:
            meta_lines.append(v)
    hero: dict[str, Any] = {
        'brand': club_name or '',
        'chip': (' · '.join([x for x in [location, '户外活动'] if x]))[:24],
        'title': _hero_lines(title),
        'sub': '\n'.join(sub_lines),
        'date': str(pf.get('date') or master.get('date') or '')[:10],
        'meta': '\n'.join(meta_lines[:2]),
        'media': refs[0] if refs else '',
    }

    # ---- 各版块（顺序即老板点名的信息顺序）----
    sections: list[dict[str, Any]] = []

    # 1 活动内容：优先用 AI 详情里已写好的一句理解，绝不自己创作。
    lead = ''
    for k in ('activityUnderstanding', 'coreSellingIdea'):
        v = str(detail.get(k) or '').strip()
        if v:
            lead = v
            break
    if not lead:
        lead = ' · '.join([x for x in [location, ' / '.join(services[:3])] if x]) or title
    s1_blocks: list[dict[str, Any]] = []
    if services:
        s1_blocks.append({'type': 'chips', 'items': services[:6]})
    if len(refs) >= 2:
        s1_blocks.append({'type': 'photos', 'items': [
            {'ref': r, 'size': sz} for r, sz in zip(refs[1:4], ('wide', 'full', 'tall'))]})
    sections.append({'eyebrow': '01 — OVERVIEW', 'title': '活动内容',
                     'lead': lead, 'blocks': s1_blocks})

    # 2 行程安排：master.itinerary（time + content），时刻照抄真值。
    it = master.get('itinerary') if isinstance(master.get('itinerary'), list) else []
    tl = []
    for x in it:
        if not isinstance(x, dict):
            continue
        what = str(x.get('content') or x.get('what') or '').strip()
        if not what:
            continue
        tl.append({'time': str(x.get('time') or '').strip(), 'what': what})
    if tl:
        sections.append({'eyebrow': '02 — ITINERARY', 'title': '行程安排',
                         'blocks': [{'type': 'timeline', 'items': tl[:12]},
                                    {'type': 'photos', 'items': [
                                        {'ref': r, 'size': 'full'} for r in refs[4:5]]}]
                         if len(refs) >= 5 else [{'type': 'timeline', 'items': tl[:12]}]})

    # 3 费用说明：fees 有 包含/不含 就用 fee 双栏；否则把价格行排成 params。
    fee = pack.get('fees') or {}
    inc = _clean_list(fee.get('inc'))
    exc = _clean_list(fee.get('exc'))
    rows = _fee_rows(master.get('fees') if isinstance(master.get('fees'), dict) else {})
    s3_blocks: list[dict[str, Any]] = []
    if inc or exc:
        s3_blocks.append({'type': 'fee', 'inc': inc, 'exc': exc})
    if rows:
        s3_blocks.append({'type': 'params', 'items': rows})
    if s3_blocks:
        sections.append({'eyebrow': '03 — FEE', 'title': '费用说明',
                         'lead': '费用以报名页最终展示为准。' if not inc else '',
                         'blocks': s3_blocks})

    # 4 出行清单：checklist 照抄不改写。
    if checklist:
        sections.append({'eyebrow': '04 — KIT', 'title': '出行清单',
                         'blocks': [{'type': 'kit', 'title': '自备装备',
                                     'items': checklist[:14]}]})

    # 5 带队阵容：occurrence_leaders 的真实名单；没有名单就只写人数配置。
    leaders = [l for l in (pack.get('leaders') or [])
               if isinstance(l, dict) and str(l.get('name') or '').strip()]
    staff = str(pack.get('staffRatio') or '').strip()
    if leaders:
        sections.append({'eyebrow': '05 — TEAM', 'title': '带队阵容',
                         'blocks': [{'type': 'team', 'items': [
                             {'name': str(l.get('name')).strip(),
                              'role': str(l.get('role') or '领队').strip()}
                             for l in leaders[:8]]}]})
    elif staff or services:
        s5_blocks: list[dict[str, Any]] = []
        if staff:
            s5_blocks.append({'type': 'params', 'items': [{'k': '人员配置', 'v': staff}]})
        if services:
            s5_blocks.append({'type': 'params', 'items': [{'k': '服务保障', 'v': ' · '.join(services)}]})
        if s5_blocks:
            sections.append({'eyebrow': '05 — TEAM', 'title': '带队阵容', 'blocks': s5_blocks})

    # 6 团期与价格：prices 组件逐个列 open 状态的团期；没有团期就退回 master 价格。
    occ = [o for o in (pack.get('occurrences') or []) if isinstance(o, dict)]
    price_items = []
    for o in occ:
        label = ' '.join(x for x in [str(o.get('label') or ''), str(o.get('date') or '')] if x) or '团期'
        item: dict[str, Any] = {'label': label}
        p = _price_value(o.get('price'))
        if p:
            item['price'] = p
            item['unit'] = '/ 人'
        cap = int(o.get('capacity') or 0)
        if cap > 0:
            left = max(cap - int(o.get('sold') or 0), 0)
            item['note'] = '名额 %d 人 · 余 %d 位' % (cap, left)
        price_items.append(item)
    if not price_items:
        p = _price_value(master.get('price'))
        if p:
            price_items = [{'label': '活动价格', 'price': p, 'unit': '/ 人'}]
    if price_items:
        sections.append({'eyebrow': '06 — PRICE', 'title': '团期与价格',
                         'blocks': [{'type': 'prices', 'items': price_items[:8]}]})

    # 7 注意事项：固定标准条款。
    sections.append({'eyebrow': '07 — NOTICE', 'title': '注意事项',
                     'blocks': [{'type': 'params', 'items': [
                         {'k': '0%d' % (i + 1), 'v': t} for i, t in enumerate(_NOTICES)]}]})

    # ---- 收尾报名 ----
    form = []
    date = str(pf.get('date') or master.get('date') or '').strip()
    if date:
        form.append({'k': '时间', 'v': date})
    if location:
        form.append({'k': '地点', 'v': location})
    cap = master.get('capacity')
    if cap and int(cap or 0) > 0:
        form.append({'k': '名额', 'v': '%d 人' % int(cap)})
    signup: dict[str, Any] = {
        'enRoll': 'JOIN US',
        'title': title,
        'sub': ' · '.join([x for x in [date, location] if x]),
        'form': form,
        'footBrand': club_name or '',
    }
    p = _price_value(master.get('price'))
    if not p and occ:
        p = _price_value(occ[0].get('price'))
    if p:
        signup['product'] = {'price': p, 'unit': '/ 人',
                             'inc': inc or services[:6],
                             'media': refs[-2:] if len(refs) >= 2 else []}

    return {'title': title, 'theme': 'minimal', 'hero': hero,
            'sections': sections, 'signup': signup}


def render(club_id: int, activity_id: int, master: dict, detail: dict,
           cover_url: str | None = None, seed: int = 0) -> tuple[str, dict]:
    """组内容 JSON 并渲染成长图 HTML。返回 (html, doc)。不调模型、不计费。"""
    pack = build_fact_pack(club_id, activity_id, master)
    club_name = str(pack.get('club') or '').strip()
    doc = build_doc(club_name, master, detail, pack)
    refs = _pick_photos(master)
    html = T.render(doc, set(refs), cover_url, seed, refs)
    return html, doc
