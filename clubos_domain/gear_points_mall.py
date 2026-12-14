"""装备积分兑换商城（2026-12-10）。

由**总平台**统一经营管理，C 端用「装备积分」兑换 实物/服务，兑换后生成核销码，
平台核销履约。与俱乐部活动积分商城（points_mall.PointsMallEngine）同构，
差异点：

- 无 club_id：平台是唯一经营者，商品全局一份；
- 扣的是 gear_point_accounts.balance（总平台补贴积分），写 gear_point_ledger；
- 类型只有 goods/service（平台没有俱乐部优惠券与俱乐部活动，coupon/activity 不适用）；
- 兑换是固定积分标价，不受 gear_points_redeem_rate 与装备抵用总开关影响
  （口径同 ACTIVITY_POINTS_POLICY.md：积分商城标价不按比例折现金）。

并发安全：余额校验下沉进条件 UPDATE（同 #892 points_mall.redeem 的做法），
库存扣减同样带 rowcount 校验，避免并发超兑/负余额。
"""

from __future__ import annotations

import secrets
from typing import Any

__all__ = ["GearPointsMallEngine", "ITEM_TYPES", "ITEM_TYPE_CN"]

ITEM_TYPES = ('goods', 'service')
ITEM_TYPE_CN = {'goods': '实物', 'service': '服务'}

# 2026-12-10 参考截图改版：与 points_mall 同口径的字段 helper（额外价格/每人限购/领取方式）
from clubos_domain.points_mall import _extra_price, _per_user_limit, _pickup_flag  # noqa: E402


class GearPointsMallEngine:
    """Platform-scoped gear-points mall: items / redeem / verify."""

    # ── 平台端：商品管理 ────────────────────────────────────────────────
    def list_items(self, c, *, include_inactive: bool = True) -> list[dict[str, Any]]:
        q = 'SELECT * FROM gear_mall_items'
        if not include_inactive:
            q += " WHERE status='active'"
        q += ' ORDER BY sort ASC, id DESC'
        items = [dict(r) for r in c.execute(q).fetchall()]
        for it in items:
            it['typeName'] = ITEM_TYPE_CN.get(it['item_type'], it['item_type'])
        return items

    def create_item(self, c, *, payload: dict[str, Any]) -> int:
        title = str(payload.get('title') or '').strip()
        if not title:
            raise ValueError('兑换商品名称不能为空')
        item_type = str(payload.get('itemType') or 'goods').strip().lower()
        if item_type not in ITEM_TYPES:
            raise ValueError('兑换类型只能是 实物/服务')
        points = int(payload.get('gearPointsCost') or payload.get('pointsCost') or 0)
        if points <= 0:
            raise ValueError('所需装备积分必须大于 0')
        stock = payload.get('stock')
        stock = None if stock in (None, '') else max(0, int(stock))
        c.execute('''INSERT INTO gear_mall_items(item_type,title,description,image_url,
                     gear_points_cost,stock,status,sort,
                     extra_price,per_user_limit,pickup_self,pickup_mail,detail_html)
                     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)''',
                  (item_type, title, payload.get('description'), payload.get('imageUrl'),
                   points, stock, payload.get('status') or 'active',
                   max(0, int(payload.get('sort') or 0)),
                   _extra_price(payload), _per_user_limit(payload),
                   _pickup_flag(payload, 'pickupSelf', True), _pickup_flag(payload, 'pickupMail', True),
                   payload.get('detailHtml') or None))
        return int(c.execute('SELECT last_insert_rowid()').fetchone()[0])

    def update_item(self, c, *, item_id: int, payload: dict[str, Any]) -> None:
        row = c.execute('SELECT * FROM gear_mall_items WHERE id=?', (int(item_id),)).fetchone()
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
        if 'gearPointsCost' in payload or 'pointsCost' in payload:
            points = int(payload.get('gearPointsCost') or payload.get('pointsCost') or 0)
            if points <= 0:
                raise ValueError('所需装备积分必须大于 0')
            sets['gear_points_cost'] = points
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
        c.execute(f'UPDATE gear_mall_items SET {cols},updated_at=CURRENT_TIMESTAMP WHERE id=?',
                  (*sets.values(), int(item_id)))

    def delete_item(self, c, *, item_id: int) -> None:
        c.execute('DELETE FROM gear_mall_items WHERE id=?', (int(item_id),))

    # ── C 端：兑换 ────────────────────────────────────────────────────────
    def precheck(self, c, *, item_id: int, user_id: int, club_id: int | None = None,
                 ship_name=None, ship_phone=None, ship_address=None,
                 pickup=None) -> dict[str, Any]:
        """建支付单前的只读校验：商品/库存/限购/领取方式/地址/积分余额。不产生任何写入。"""
        it = c.execute('SELECT * FROM gear_mall_items WHERE id=? AND status="active"',
                       (int(item_id),)).fetchone()
        if not it:
            raise LookupError('兑换商品不存在或已下架')
        it = dict(it)
        if it['stock'] is not None and int(it['stock']) <= 0:
            raise OverflowError('该兑换商品已被兑完')
        if it.get('per_user_limit'):
            n = c.execute('SELECT COUNT(*) FROM gear_mall_redemptions WHERE item_id=? AND user_id=?',
                          (it['id'], int(user_id))).fetchone()[0]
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
        bal = c.execute('SELECT balance FROM gear_point_accounts WHERE user_id=?', (int(user_id),)).fetchone()
        if not bal or int(bal[0]) < int(it['gear_points_cost'] or 0):
            raise ValueError('装备积分余额不足')
        return {'points': int(it['gear_points_cost'] or 0), 'extra_price': float(it.get('extra_price') or 0),
                'item': it}

    def redeem(self, c, *, item_id: int, user_id: int,
               ship_name: str | None = None, ship_phone: str | None = None,
               ship_address: str | None = None,
               pickup: str | None = None,
               skip_points: bool = False,
               checkout_id: str | None = None) -> dict[str, Any]:
        """兑换实物/服务/券。skip_points=True 时不再扣积分——用于「积分已随支付单冻结」的
        额外付费路径：支付成功回调里 consume_holds 后调用本方法，只发码/扣库存/落兑换记录。
        """
        it = c.execute('SELECT * FROM gear_mall_items WHERE id=? AND status="active"',
                       (int(item_id),)).fetchone()
        if not it:
            raise LookupError('兑换商品不存在或已下架')
        it = dict(it)
        if it['stock'] is not None and int(it['stock']) <= 0:
            raise OverflowError('该兑换商品已被兑完')
        # 2026-12-10 实物邮寄：goods 类兑换必须留收货地址（平台据此邮寄）；
        # 地址在兑换时快照进记录，事后改地址簿不影响历史单。
        sn = sp = sa = None
        pickup_m = None
        # 每人限购（2026-12-10 参考截图改版）
        if it.get('per_user_limit'):
            n = c.execute('SELECT COUNT(*) FROM gear_mall_redemptions WHERE item_id=? AND user_id=?',
                          (it['id'], int(user_id))).fetchone()[0]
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
                pickup_m = 'mail'
            elif p == 'self':
                if not self_ok:
                    raise ValueError('该商品不支持上门自取，请选择邮寄并填写收货地址')
                pickup_m = 'self'
            else:
                if sn or sp or sa:
                    if not mail_ok:
                        raise ValueError('该商品仅支持上门自取，无需填写收货地址')
                    if not sn or not sp or not sa:
                        raise ValueError('邮寄兑换请先填写收货人、联系电话与收货地址')
                    pickup_m = 'mail'
                elif self_ok:
                    pickup_m = 'self'
                else:
                    raise ValueError('该商品仅支持邮寄，请填写收货人、联系电话与收货地址')
        points = int(it['gear_points_cost'] or 0)
        if not skip_points:
            c.execute('INSERT OR IGNORE INTO gear_point_accounts(user_id,balance) VALUES(?,0)', (int(user_id),))
            # 余额校验下沉进条件 UPDATE：并发下第二个请求 rowcount≠1 直接失败，不会扣成负数。
            cur = c.execute('UPDATE gear_point_accounts SET balance=balance-? '
                            'WHERE user_id=? AND balance>=?',
                            (points, int(user_id), points))
            if cur.rowcount != 1:
                raise ValueError('装备积分不足或并发冲突，请重试')
            c.execute('''INSERT INTO gear_point_ledger(user_id,type,amount,source_type,source_id,note)
                         VALUES(?,?,?,?,?,?)''',
                      (int(user_id), 'gear_mall_redeem', -points, 'gear_mall_item', str(it['id']),
                       f"装备积分商城兑换「{it['title']}」"))
        code = 'GM-' + secrets.token_hex(4).upper()
        if it['stock'] is not None:
            cur = c.execute('UPDATE gear_mall_items SET stock=stock-1,updated_at=CURRENT_TIMESTAMP '
                            'WHERE id=? AND stock>0', (it['id'],))
            if cur.rowcount != 1:
                raise OverflowError('该兑换商品已被兑完')
        c.execute('''INSERT INTO gear_mall_redemptions(item_id,item_title,item_type,user_id,points_spent,code,status,ship_name,ship_phone,ship_address,pickup,extra_price,checkout_id)
                     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)''',
                  (it['id'], it['title'], it['item_type'], int(user_id), points, code, 'issued', sn, sp, sa,
                   pickup_m, float(it.get('extra_price') or 0), checkout_id))
        rid = int(c.execute('SELECT last_insert_rowid()').fetchone()[0])
        return {'redemptionId': rid, 'title': it['title'], 'itemType': it['item_type'],
                'typeName': ITEM_TYPE_CN.get(it['item_type'], it['item_type']),
                'pointsSpent': points, 'code': code,
                'pickup': pickup_m, 'extraPrice': float(it.get('extra_price') or 0)}

    def my_redemptions(self, c, *, user_id: int) -> list[dict[str, Any]]:
        return [dict(r) for r in c.execute(
            '''SELECT * FROM gear_mall_redemptions WHERE user_id=? ORDER BY id DESC LIMIT 50''',
            (int(user_id),)).fetchall()]

    # ── 平台端：核销 / 兑换记录 ───────────────────────────────────────────
    def verify(self, c, *, code: str, operator: str = 'platform') -> dict[str, Any]:
        code = str(code or '').strip().upper()
        if not code:
            raise ValueError('请输入核销码')
        row = c.execute('SELECT * FROM gear_mall_redemptions WHERE code=?', (code,)).fetchone()
        if not row:
            raise LookupError('核销码不存在')
        r = dict(row)
        if r['status'] == 'verified':
            raise ValueError(f'该核销码已于 {str(r["verified_at"] or "")[:16]} 核销')
        cur = c.execute('''UPDATE gear_mall_redemptions SET status='verified',
                     verified_at=CURRENT_TIMESTAMP,verified_by=?
                     WHERE id=? AND status!='verified' ''', (operator, r['id']))
        if cur.rowcount != 1:
            raise ValueError('该核销码已被核销，请刷新后重试')
        r = dict(c.execute('SELECT * FROM gear_mall_redemptions WHERE id=?', (r['id'],)).fetchone())
        return r

    def ship(self, c, *, redemption_id: int, tracking_no: str, operator: str = 'platform') -> dict[str, Any]:
        """实物邮寄发货登记（2026-12-14 履约闭环）：填物流单号 → status='shipped'，
        C 端兑换详情同步可见物流信息。仅 issued 态可发货（核销后不可再改）。"""
        row = c.execute('SELECT * FROM gear_mall_redemptions WHERE id=?', (int(redemption_id),)).fetchone()
        if not row:
            raise LookupError('兑换记录不存在')
        r = dict(row)
        if r['status'] == 'verified':
            raise ValueError('该记录已核销，无需发货')
        if r['status'] == 'shipped':
            raise ValueError(f'该记录已于 {str(r.get("shipped_at") or "")[:16]} 发货')
        tn = str(tracking_no or '').strip()
        if not tn:
            raise ValueError('请填写物流单号')
        cur = c.execute('''UPDATE gear_mall_redemptions SET status='shipped',tracking_no=?,
                     shipped_at=CURRENT_TIMESTAMP WHERE id=? AND status='issued' ''',
                     (tn, int(redemption_id)))
        if cur.rowcount != 1:
            raise ValueError('发货失败：记录状态已变化，请刷新后重试')
        return dict(c.execute('SELECT * FROM gear_mall_redemptions WHERE id=?', (int(redemption_id),)).fetchone())

    def redemption_records(self, c) -> list[dict[str, Any]]:
        return [dict(r) for r in c.execute(
            '''SELECT m.*, u.name user_name, u.phone user_phone
               FROM gear_mall_redemptions m JOIN users u ON u.id=m.user_id
               ORDER BY m.id DESC LIMIT 200''').fetchall()]
