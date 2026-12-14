from __future__ import annotations
import secrets
from typing import Any

# 积分商城（2026-10-26）：俱乐部用「活动积分」上架可兑换商品。
# 文档口径：积分兑换商品可以是活动 / 一次服务 / 实物，也可以是优惠券
# （优惠券需提前在优惠券中设计好）。100 积分 = ¥1。
ITEM_TYPES = ('coupon', 'activity', 'service', 'goods')
ITEM_TYPE_CN = {'coupon': '优惠券', 'activity': '活动', 'service': '服务', 'goods': '实物'}


def _extra_price(payload: dict[str, Any]) -> float:
    """额外价格（元）：积分外需另付的现金部分，≥0；留空/非法一律 0。"""
    try:
        v = float(payload.get('extraPrice') or 0)
    except (TypeError, ValueError):
        v = 0.0
    return max(0.0, round(v, 2))


def _per_user_limit(payload: dict[str, Any]) -> int | None:
    """每人限购件数：留空 = 不限；0 视为不限。"""
    v = payload.get('perUserLimit')
    if v in (None, '', 0):
        return None
    try:
        return max(1, int(v))
    except (TypeError, ValueError):
        return None


def _pickup_flag(payload: dict[str, Any], key: str, default: bool) -> int:
    """领取方式开关：仅传 false/0/'0'/'' 时关掉，其余按默认开。"""
    v = payload.get(key)
    if v is None:
        return 1 if default else 0
    return 0 if str(v).lower() in ('false', '0', '', 'off') else 1


class PointsMallEngine:
    """Points mall: club-scoped items redeemable with Club Points.

    - coupon 类：兑换即把关联的俱乐部活动券发进用户券包（复用 BenefitEngine._issue）；
    - activity / service / goods 类：生成核销码，俱乐部扫码或输码核销履约。
    扣积分与余额判定同 BenefitEngine.redeem：只动 club_members.club_points_balance。
    """

    def __init__(self, benefit_engine=None):
        self.benefits = benefit_engine

    # ── 俱乐部端：商品管理 ────────────────────────────────────────────────
    def list_items(self, c, *, club_id: int, include_inactive: bool = True) -> list[dict[str, Any]]:
        q = 'SELECT * FROM points_mall_items WHERE club_id=?'
        if not include_inactive:
            q += " AND status='active'"
        q += ' ORDER BY sort ASC, id DESC'
        items = [dict(r) for r in c.execute(q, (club_id,)).fetchall()]
        for it in items:
            it['typeName'] = ITEM_TYPE_CN.get(it['item_type'], it['item_type'])
            if it['item_type'] == 'coupon' and it['ref_id']:
                b = c.execute('SELECT title,cash_value,discount_percent,mode,threshold_amount,stock FROM member_benefits WHERE id=?',
                              (int(it['ref_id']),)).fetchone()
                if b:
                    it['refTitle'] = b['title']
                    it['refMode'] = b['mode']
                    it['refCashValue'] = float(b['cash_value'] or 0)
                    it['refDiscountPercent'] = float(b['discount_percent'] or 0)
        return items

    def create_item(self, c, *, club_id: int, payload: dict[str, Any]) -> int:
        title = str(payload.get('title') or '').strip()
        if not title:
            raise ValueError('兑换商品名称不能为空')
        item_type = str(payload.get('itemType') or 'goods').strip().lower()
        if item_type not in ITEM_TYPES:
            raise ValueError('兑换类型只能是优惠券/活动/服务/实物')
        points = int(payload.get('pointsCost') or 0)
        if points <= 0:
            raise ValueError('所需积分必须大于 0')
        stock = payload.get('stock')
        stock = None if stock in (None, '') else max(0, int(stock))
        ref_id = payload.get('refId')
        ref_id = int(ref_id) if ref_id not in (None, '') else None
        if item_type == 'coupon':
            if not ref_id:
                raise ValueError('优惠券兑换必须关联一张本俱乐部已设计好的活动券')
            b = c.execute('SELECT * FROM member_benefits WHERE id=?', (ref_id,)).fetchone()
            if not b:
                raise LookupError('关联的优惠券不存在')
            b = dict(b)
            if b['owner_type'] != 'CLUB' or int(b['owner_club_id']) != int(club_id) or b['benefit_type'] != 'activity_coupon':
                raise ValueError('只能关联本俱乐部创建的活动优惠券')
            if str(b.get('status') or 'active') != 'active':
                raise ValueError('关联的优惠券已下架')
        c.execute('''INSERT INTO points_mall_items(club_id,item_type,title,description,image_url,points_cost,stock,ref_type,ref_id,status,sort,
                     extra_price,per_user_limit,pickup_self,pickup_mail,detail_html)
                     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)''',
                  (club_id, item_type, title, payload.get('description'), payload.get('imageUrl'),
                   points, stock, (item_type if item_type == 'coupon' else None), ref_id,
                   payload.get('status') or 'active', max(0, int(payload.get('sort') or 0)),
                   _extra_price(payload), _per_user_limit(payload),
                   _pickup_flag(payload, 'pickupSelf', True), _pickup_flag(payload, 'pickupMail', True),
                   payload.get('detailHtml') or None))
        return int(c.execute('SELECT last_insert_rowid()').fetchone()[0])

    def update_item(self, c, *, club_id: int, item_id: int, payload: dict[str, Any]) -> None:
        row = c.execute('SELECT * FROM points_mall_items WHERE id=? AND club_id=?', (int(item_id), club_id)).fetchone()
        if not row:
            raise LookupError('兑换商品不存在')
        sets: dict[str, Any] = {}
        if 'title' in payload:
            title = str(payload.get('title') or '').strip()
            if not title:
                raise ValueError('兑换商品名称不能为空')
            sets['title'] = title
        if 'description' in payload: sets['description'] = payload.get('description')
        if 'imageUrl' in payload: sets['image_url'] = payload.get('imageUrl')
        if 'pointsCost' in payload:
            points = int(payload.get('pointsCost') or 0)
            if points <= 0:
                raise ValueError('所需积分必须大于 0')
            sets['points_cost'] = points
        if 'stock' in payload:
            stock = payload.get('stock')
            sets['stock'] = None if stock in (None, '') else max(0, int(stock))
        if 'sort' in payload: sets['sort'] = max(0, int(payload.get('sort') or 0))
        if 'extraPrice' in payload: sets['extra_price'] = _extra_price(payload)
        if 'perUserLimit' in payload: sets['per_user_limit'] = _per_user_limit(payload)
        if 'pickupSelf' in payload: sets['pickup_self'] = _pickup_flag(payload, 'pickupSelf', False)
        if 'pickupMail' in payload: sets['pickup_mail'] = _pickup_flag(payload, 'pickupMail', False)
        if 'detailHtml' in payload: sets['detail_html'] = payload.get('detailHtml') or None
        if 'status' in payload:
            st = str(payload.get('status') or 'active')
            if st not in ('active', 'inactive'):
                raise ValueError('状态只能是 active / inactive')
            sets['status'] = st
        if not sets:
            return
        cols = ','.join(f'{k}=?' for k in sets)
        c.execute(f'UPDATE points_mall_items SET {cols},updated_at=CURRENT_TIMESTAMP WHERE id=? AND club_id=?',
                  (*sets.values(), int(item_id), club_id))

    def delete_item(self, c, *, club_id: int, item_id: int) -> None:
        c.execute('DELETE FROM points_mall_items WHERE id=? AND club_id=?', (int(item_id), club_id))

    # ── C 端：兑换 ────────────────────────────────────────────────────────
    def precheck(self, c, *, club_id: int | None, item_id: int, user_id: int,
                 ship_name=None, ship_phone=None, ship_address=None,
                 pickup=None) -> dict[str, Any]:
        """建支付单前的只读校验：商品/库存/限购/领取方式/地址/积分余额。不产生任何写入。"""
        it = c.execute('SELECT * FROM points_mall_items WHERE id=? AND club_id=? AND status="active"',
                       (int(item_id), int(club_id or 0))).fetchone()
        if not it:
            raise LookupError('兑换商品不存在或已下架')
        it = dict(it)
        if it['stock'] is not None and int(it['stock']) <= 0:
            raise OverflowError('该兑换商品已被兑完')
        if it.get('per_user_limit'):
            n = c.execute('SELECT COUNT(*) FROM points_mall_redemptions WHERE item_id=? AND user_id=? AND club_id=?',
                          (it['id'], int(user_id), int(club_id or 0))).fetchone()[0]
            if n >= int(it['per_user_limit']):
                raise ValueError(f'该商品每人限购 {int(it["per_user_limit"])} 件，你已兑换 {int(n)} 件')
        if it['item_type'] == 'goods':
            mail_ok = bool(int(it.get('pickup_mail') or 0))
            self_ok = bool(int(it.get('pickup_self') or 0))
            sn, sp, sa = str(ship_name or '').strip(), str(ship_phone or '').strip(), str(ship_address or '').strip()
            p = str(pickup or '').strip().lower()
            if p == 'mail' and (not mail_ok or not (sn and sp and sa)):
                raise ValueError('邮寄兑换请先填写收货人、联系电话与收货地址')
            if p == 'self' and not self_ok:
                raise ValueError('该商品不支持上门自取，请选择邮寄')
            if p not in ('mail', 'self'):
                raise ValueError('请选择领取方式')
        bal = c.execute('SELECT club_points_balance FROM club_members WHERE club_id=? AND user_id=?',
                        (int(club_id or 0), int(user_id))).fetchone()
        if not bal or int(bal[0]) < int(it['points_cost'] or 0):
            raise ValueError('活动积分余额不足')
        return {'points': int(it['points_cost'] or 0), 'extra_price': float(it.get('extra_price') or 0),
                'item': it}

    def redeem(self, c, *, club_id: int, item_id: int, user_id: int,
               ship_name: str | None = None, ship_phone: str | None = None,
               ship_address: str | None = None,
               pickup: str | None = None,
               skip_points: bool = False,
               checkout_id: str | None = None) -> dict[str, Any]:
        """兑换实物/服务/券。skip_points=True 时不再扣积分——用于「积分已随支付单冻结」的
        额外付费路径：支付成功回调里 consume_holds 后调用本方法，只发码/扣库存/落兑换记录。
        """
        it = c.execute('SELECT * FROM points_mall_items WHERE id=? AND club_id=? AND status="active"',
                       (int(item_id), club_id)).fetchone()
        if not it:
            raise LookupError('兑换商品不存在或已下架')
        it = dict(it)
        if it['stock'] is not None and int(it['stock']) <= 0:
            raise OverflowError('该兑换商品已被兑完')
        # 2026-12-10 实物邮寄：goods 类兑换必须留收货地址（后台据此邮寄）；
        # 地址在兑换时快照进记录，事后改地址簿不影响历史单。
        sn = sp = sa = None
        # 每人限购（2026-12-10 参考截图改版）：per_user_limit 非空时校验该用户已兑件数
        if it.get('per_user_limit'):
            n = c.execute('SELECT COUNT(*) FROM points_mall_redemptions WHERE item_id=? AND user_id=?',
                          (it['id'], user_id)).fetchone()[0]
            if n >= int(it['per_user_limit']):
                raise ValueError(f'该商品每人限购 {int(it["per_user_limit"])} 件，你已兑换 {int(n)} 件')
        if it['item_type'] == 'goods':
            mail_ok = bool(int(it.get('pickup_mail') or 0))
            self_ok = bool(int(it.get('pickup_self') or 0))
            sn = str(ship_name or '').strip()
            sp = str(ship_phone or '').strip()
            sa = str(ship_address or '').strip()
            p = str(pickup or '').strip().lower()
            if p == 'mail':
                if not mail_ok:
                    raise ValueError('该商品不支持邮寄，请选择上门自取')
                if not sn or not sp or not sa:
                    raise ValueError('邮寄兑换请先填写收货人、联系电话与收货地址')
                pickup = 'mail'
            elif p == 'self':
                if not self_ok:
                    raise ValueError('该商品不支持上门自取，请选择邮寄并填写收货地址')
                pickup = 'self'
            else:
                # 未指定领取方式：留了地址按邮寄走，否则按自取；都不行才报错
                if sn or sp or sa:
                    if not mail_ok:
                        raise ValueError('该商品仅支持上门自取，无需填写收货地址')
                    if not sn or not sp or not sa:
                        raise ValueError('邮寄兑换请先填写收货人、联系电话与收货地址')
                    pickup = 'mail'
                elif self_ok:
                    pickup = 'self'
                else:
                    raise ValueError('该商品仅支持邮寄，请填写收货人、联系电话与收货地址')
        points = int(it['points_cost'] or 0)
        if not skip_points:
            # #892：余额校验下沉进条件 UPDATE 并检查 rowcount，避免并发「先读后写」
            # 两个请求同时读到足够余额、各扣一次把余额扣成负数。
            cur = c.execute('UPDATE club_members SET club_points_balance=club_points_balance-? '
                            'WHERE club_id=? AND user_id=? AND club_points_balance>=?',
                            (points, club_id, user_id, points))
            if cur.rowcount != 1:
                raise ValueError('活动积分不足或并发冲突，请重试')
            c.execute('''INSERT INTO club_point_ledger(club_id,user_id,type,amount,source_type,source_id,note)
                         VALUES(?,?,?,?,?,?,?)''',
                      (club_id, user_id, 'mall_redeem', -points, 'points_mall_item', str(it['id']),
                       f"积分商城兑换「{it['title']}」"))
        code = None
        coupon = None
        if it['item_type'] == 'coupon' and it['ref_id'] and self.benefits is not None:
            b = c.execute('SELECT * FROM member_benefits WHERE id=?', (int(it['ref_id']),)).fetchone()
            if not b:
                raise LookupError('关联的优惠券不存在')
            coupon = self.benefits._issue(c, dict(b), user_id, club_id, funding='CLUB',
                                          note=f"积分商城兑换（{points} 积分）")
        else:
            code = 'PM-' + secrets.token_hex(4).upper()
        if it['stock'] is not None:
            cur = c.execute('UPDATE points_mall_items SET stock=stock-1,updated_at=CURRENT_TIMESTAMP '
                            'WHERE id=? AND club_id=? AND stock>0', (it['id'], club_id))
            if cur.rowcount != 1:
                raise OverflowError('该兑换商品已被兑完')
        c.execute('''INSERT INTO points_mall_redemptions(club_id,item_id,item_title,item_type,user_id,points_spent,code,status,ship_name,ship_phone,ship_address,pickup,extra_price,checkout_id)
                     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)''',
                  (club_id, it['id'], it['title'], it['item_type'], user_id, points, code, 'issued', sn, sp, sa,
                   pickup, float(it.get('extra_price') or 0), checkout_id))
        rid = int(c.execute('SELECT last_insert_rowid()').fetchone()[0])
        return {'redemptionId': rid, 'title': it['title'], 'itemType': it['item_type'],
                'pointsSpent': points, 'code': code, 'coupon': coupon,
                'pickup': pickup, 'extraPrice': float(it.get('extra_price') or 0)}

    def my_redemptions(self, c, *, club_id: int, user_id: int) -> list[dict[str, Any]]:
        return [dict(r) for r in c.execute(
            '''SELECT * FROM points_mall_redemptions WHERE club_id=? AND user_id=? ORDER BY id DESC''',
            (club_id, user_id)).fetchall()]

    # ── 俱乐部端：核销 / 兑换记录 ─────────────────────────────────────────
    def verify(self, c, *, club_id: int, code: str, operator: str = 'club') -> dict[str, Any]:
        code = str(code or '').strip().upper()
        if not code:
            raise ValueError('请输入核销码')
        row = c.execute('SELECT * FROM points_mall_redemptions WHERE code=? AND club_id=?', (code, club_id)).fetchone()
        if not row:
            raise LookupError('核销码不存在或不属于本俱乐部')
        r = dict(row)
        if r['status'] == 'verified':
            raise ValueError(f'该核销码已于 {str(r["verified_at"] or "")[:16]} 核销')
        cur = c.execute('''UPDATE points_mall_redemptions SET status='verified',verified_at=CURRENT_TIMESTAMP,verified_by=?
                     WHERE id=? AND club_id=? AND status!='verified' ''', (operator, r['id'], club_id))
        if cur.rowcount != 1:
            raise ValueError('该核销码已被核销，请刷新后重试')
        r['status'] = 'verified'
        return r

    def ship(self, c, *, club_id: int, redemption_id: int, tracking_no: str, operator: str = 'club') -> dict[str, Any]:
        """实物邮寄发货登记（2026-12-14 履约闭环）：填物流单号 → status='shipped'，
        C 端兑换详情同步可见物流信息。仅 issued 态可发货（核销后不可再改）。"""
        row = c.execute('SELECT * FROM points_mall_redemptions WHERE id=? AND club_id=?',
                        (int(redemption_id), club_id)).fetchone()
        if not row:
            raise LookupError('兑换记录不存在或不属于本俱乐部')
        r = dict(row)
        if r['status'] == 'verified':
            raise ValueError('该记录已核销，无需发货')
        if r['status'] == 'shipped':
            raise ValueError(f'该记录已于 {str(r.get("shipped_at") or "")[:16]} 发货')
        tn = str(tracking_no or '').strip()
        if not tn:
            raise ValueError('请填写物流单号')
        cur = c.execute('''UPDATE points_mall_redemptions SET status='shipped',tracking_no=?,
                     shipped_at=CURRENT_TIMESTAMP WHERE id=? AND club_id=? AND status='issued' ''',
                     (tn, int(redemption_id), club_id))
        if cur.rowcount != 1:
            raise ValueError('发货失败：记录状态已变化，请刷新后重试')
        return dict(c.execute('SELECT * FROM points_mall_redemptions WHERE id=?', (int(redemption_id),)).fetchone())

    def redemption_records(self, c, *, club_id: int) -> list[dict[str, Any]]:
        return [dict(r) for r in c.execute(
            '''SELECT m.*, u.name user_name, u.phone user_phone
               FROM points_mall_redemptions m JOIN users u ON u.id=m.user_id
               WHERE m.club_id=? ORDER BY m.id DESC LIMIT 200''', (club_id,)).fetchall()]
