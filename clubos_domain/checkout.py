from __future__ import annotations
import json, uuid, logging
from dataclasses import dataclass
from datetime import datetime
from typing import Any
from clubos_domain import stock_control as sc
from clubos_domain.product_stock import variant_of, write_variant_stock
from .points_redeem_rate import resolve as resolve_club_points_redeem_rate

logger = logging.getLogger("checkout")

def occurrence_start_deadline(raw):
    """把团期出发时间解析成 datetime。

    只写了日期没写时刻的团期（如 '2026-09-19'）按当天 23:59:59 计 —— 当天还能报名，
    不该被当成过期；写了时刻的就按时刻算。解析不出来返回 None（无法判断就放行，
    交给人工兜底，而不是把正常团期误杀）。
    """
    s=str(raw or '').strip()
    if not s: return None
    s=s.replace('T',' ')
    for fmt in ('%Y-%m-%d %H:%M:%S','%Y-%m-%d %H:%M','%Y-%m-%d'):
        try:
            d=datetime.strptime(s,fmt)
            if fmt=='%Y-%m-%d': return d.replace(hour=23,minute=59,second=59)
            return d
        except ValueError:
            continue
    try: return datetime.fromisoformat(str(raw).strip())
    except Exception: return None

def occurrence_expired(occurrence,now=None):
    """团期是否已经出发。名额之外必须再校验时间 ——

    之前只校验剩余名额：一场 9 月出发的团期到 10 月仍然能下单付款，
    顾客付完钱立刻看到「活动已开始，不可退款」：钱付了、活动错过了、还退不了。
    这是一条真金白银的漏斗，不是显示问题。
    """
    d=occurrence_start_deadline((occurrence or {}).get('start_at'))
    if d is None: return False
    return d < (now or datetime.now())

@dataclass
class CheckoutIntent:
    id: str
    kind: str
    status: str
    original_amount: float
    cash_amount: float
    club_points_reserved: int
    gear_points_reserved: int
    club_point_discount: float
    platform_point_subsidy: float

class CheckoutEngine:
    """Transactional seam between ClubOS domain rules and an external commerce engine.

    Medusa owns cart/order/payment/fulfillment primitives. ClubOS owns activity occurrences,
    two points systems, vouchers/benefits, funding owners, registration/member records,
    commission attribution and AI-credit rewards.
    """
    def __init__(self, points_engine, wallet_snapshot, setting_getter, activity_points_policy,
                 membership_engine=None, benefit_engine=None, participant_service=None, inventory_engine=None, ai_credit_engine=None,
                 gear_points_policy=None, commission_rate=None, points_mall_engine=None, gear_mall_engine=None):
        # 2026-12-14 额外付费支付：两个商城引擎用于建单预检与支付成功后的发码
        self.points_mall = points_mall_engine
        self.gear_mall = gear_mall_engine
        self.points = points_engine
        self.wallet_snapshot = wallet_snapshot
        self.setting = setting_getter
        self.activity_points_policy = activity_points_policy
        self.membership = membership_engine
        self.benefits = benefit_engine
        self.participants = participant_service
        self.inventory = inventory_engine
        self.ai_credits = ai_credit_engine
        #: 总平台的装备积分规则服务（GearPointsPolicyService）。没有它 → 装备积分一律不可用。
        self.gear_points_policy = gear_points_policy
        #: 总平台按俱乐部设定的佣金率服务（ClubCommissionRateService，2026-10-24）。
        #: 没有它 → 退回商品默认费率（老行为）。
        self.commission_rate = commission_rate

    def _new_id(self):
        return "chk_" + uuid.uuid4().hex

    def _member_gear_discount(self,c,*,club_id:int,user_id:int,gross:float=0.0):
        """返回 (折扣率, 折扣金额)。

        装备折扣是平台资产（2026-10-23 起）：由该俱乐部**订阅的套餐**决定
        （ai_credit_plans.gear_discount，总平台控制），会员等级不再参与。
        只有本俱乐部会员才享受；查不到会员、查不到套餐或值非法，一律按原价 ——
        宁可不打折，也不能自己造一个折扣出来。
        """
        try:
            member=c.execute('SELECT 1 FROM club_members WHERE club_id=? AND user_id=?',(club_id,user_id)).fetchone()
            if member is None:
                return 1.0,0.0
            rate=self.ai_credits.plan_gear_rate(c,club_id)[0] if self.ai_credits else 1.0
            gross=float(gross or 0.0)
            return rate,(round(gross*(1.0-rate),2) if rate<1 else 0.0)
        except Exception as e:
            logger.warning("member gear discount lookup failed (club=%s user=%s): %s",club_id,user_id,e)
            return 1.0,0.0

    def _member_activity_discount(self,c,*,activity:dict,user_id:int,amount:float):
        """会员等级活动折扣（2026-10-26）：生效前提是「双闸」——
        ① 活动开启 member_discount_enabled（活动是前提条件）；
        ② 用户当前等级配了 activity_discount_percent（1~99，90=9折）。
        返回 (立减金额, 折扣率)，任一条件不满足返回 (0.0, 0.0)。"""
        try:
            if not int(activity.get('member_discount_enabled') or 0):
                return 0.0, 0.0
            if not self.membership:
                return 0.0, 0.0
            m=c.execute('SELECT current_tier_id FROM club_members WHERE club_id=? AND user_id=?',
                        (int(activity['club_id']),user_id)).fetchone()
            if not m or not m['current_tier_id']:
                return 0.0, 0.0
            t=c.execute('SELECT activity_discount_percent FROM club_member_tiers WHERE id=? AND club_id=?',
                        (int(m['current_tier_id']),int(activity['club_id']))).fetchone()
            if not t:
                return 0.0, 0.0
            rate=float(t['activity_discount_percent'] or 0)
            if not (1.0 <= rate < 100.0):
                return 0.0, 0.0
            amt=round(max(0.0,float(amount or 0)),2)
            return min(amt, round(amt*(100.0-rate)/100.0, 2)), rate
        except Exception as e:
            logger.warning("member activity discount lookup failed (activity=%s user=%s): %s",activity.get('id'),user_id,e)
            return 0.0, 0.0

    def create_activity_intent(self, c, *, activity:dict, occurrence:dict, user_id:int,
                               requested_club_points:int=0, requested_gear_points:int=0,
                               voucher_codes:list[str]|None=None, participants:list[dict]|None=None,
                               participant_policy:dict|None=None):
        participants = list(participants or [])
        participant_count = max(1, len(participants))
        if occurrence_expired(occurrence):
            raise ValueError("该团期已出发，无法再报名；请选择其他团期或联系俱乐部")
        if int(occurrence['sold']) + participant_count > int(occurrence['capacity']):
            raise OverflowError(f"该团期剩余名额不足，当前需要 {participant_count} 个名额")
        wallet = self.wallet_snapshot(c, user_id, int(activity['club_id']))
        # 装备积分的准入与上限由总平台按「套餐资格 + 按俱乐部的比例」决定（2026-10-24）。
        # 活动自己那份开关不再参与 —— 同一套权益在不同俱乐部不能一个能抵一个不能抵。
        gp = None
        if self.gear_points_policy is not None:
            try:
                gp = self.gear_points_policy.resolve(c, int(activity['club_id']))
            except Exception:
                gp = None
        policy = self.activity_points_policy.from_activity(activity, gp)
        original_amount = float(occurrence['price']) * participant_count
        # 2026-11-05：与 BookingEngine._quote_with_policy 用同一个 resolver、同一组参数，
        # 「页面报价」与「真实下单实扣」因此永远用同一个 X 积分 = ¥1。
        # 装备商城的 create_gear_intent 不走这里（装备积分仍按平台全局比例）。
        redeem_rate = resolve_club_points_redeem_rate(
            c, club_id=int(activity['club_id']), user_id=user_id,
            setting=self.points.setting)
        quote = self.points.quote(
            amount=original_amount,
            club_points_balance=wallet['clubPoints'],
            gear_points_balance=wallet['gearPoints'],
            requested_club_points=requested_club_points,
            requested_gear_points=requested_gear_points,
            allow_club_points=policy.effective_accept_club_points,
            club_points_max_discount_percent=policy.club_points_max_discount_percent,
            allow_gear_points=policy.effective_accept_gear_points,
            gear_points_max_discount_percent=policy.effective_gear_points_percent,
            club_points_redeem_rate=redeem_rate,
        )
        # 会员等级活动折扣（2026-10-26）：先于券计算 —— 券基于「会员折后金额」判断门槛与抵扣。
        member_discount, member_rate = self._member_activity_discount(
            c, activity=activity, user_id=user_id, amount=quote.payable)
        if member_discount > 0:
            quote.payable = round(float(quote.payable) - member_discount, 2)
        # 2026-11-14 · P0-3/V3：报价与成交发放共用同一份营销上下文快照。
        # 在「会员折后、券折前」这个和 price-quote 完全相同的基数上求值，把 payable、
        # 适用范围 ID、活动折扣与赠品明细一起冻结进结算单 payload。成交回调按快照兑现，
        # 不再用 registrations.amount 另算一遍；活动在下单后下架/改动也不会少发。
        campaign_context = None
        campaign_discount = 0.0
        try:
            from .campaign_engine import CampaignEngine, build_campaign_context
            _camp = CampaignEngine().evaluate(
                c, club_id=int(activity['club_id']), user_id=int(user_id),
                payable=float(quote.payable), activity_ids=[int(activity['id'])])
            campaign_discount = round(min(float(_camp.get('discount') or 0), float(quote.payable)), 2)
            campaign_context = build_campaign_context(
                club_id=int(activity['club_id']), user_id=int(user_id),
                payable=float(quote.payable), kind='activity',
                activity_ids=[int(activity['id'])],
                discount=campaign_discount,
                applied=_camp.get('applied') or [], gifts=_camp.get('gifts') or [])
        except Exception as e:
            logger.warning('campaign context snapshot failed (activity=%s): %s', activity.get('id'), e)
            campaign_context = None
            campaign_discount = 0.0
        # 2026-12-02 活动级券开关：利润薄的活动可关闭优惠券，后端硬闸门 ——
        # 即便 C 端误传券码也不得抵扣（与 price-quote 同判据，杜绝「显示能抵、下单不抵」）。
        if not policy.accept_voucher:
            voucher_codes = []
        intent_id=self._new_id()
        benefit_quote={'clubDiscount':0.0,'platformSubsidy':0.0,'totalDiscount':0.0,'applied':[]}
        if self.benefits and voucher_codes:
            benefit_quote=self.benefits.hold_vouchers(
                c,intent_id=intent_id,voucher_codes=voucher_codes,user_id=user_id,
                club_id=int(activity['club_id']),kind='activity',amount_available=quote.payable,
                # #860 指定活动的券必须真的命中这场活动（与 price-quote 同一判据）
                context={'activityId':int(activity['id'])})
        # 口径与 price-quote 的 out['payable'] 完全一致：会员折后 → 券折 → 活动折扣。
        cash_amount=max(0.0,round(float(quote.payable)-float(benefit_quote['totalDiscount'])-campaign_discount,2))
        # 成交时生效的换算比例进快照：以后运营改比例，历史订单仍能解释「当时几分抵一块」。
        policy_snapshot={**policy.as_dict(),'pointsRedeemRate':redeem_rate}
        participant_policy = participant_policy or (self.participants.from_activity(activity).as_dict() if self.participants else {})
        payload={'activityId':int(activity['id']),'occurrenceId':int(occurrence['id']),'participants':participants}
        if campaign_context:
            payload['campaignContext']=campaign_context
        redemption_ids=[x['redemptionId'] for x in benefit_quote['applied']]
        c.execute("""INSERT INTO checkout_intents(
          id,kind,user_id,club_id,status,original_amount,cash_amount,club_points_reserved,
          gear_points_reserved,club_point_discount,platform_point_subsidy,club_benefit_discount,
          platform_benefit_subsidy,member_discount,member_discount_rate,benefit_redemption_ids_json,payload_json,points_policy_snapshot_json,
          participant_count,participant_policy_snapshot_json)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",(
            intent_id,'activity',user_id,int(activity['club_id']),'pending_payment',
            original_amount,cash_amount,quote.club_points_used,quote.gear_points_used,
            quote.club_point_discount,quote.platform_point_subsidy,benefit_quote['clubDiscount'],
            benefit_quote['platformSubsidy'],member_discount,member_rate,
            json.dumps(redemption_ids),json.dumps(payload,ensure_ascii=False),
            json.dumps(policy_snapshot,ensure_ascii=False),participant_count,json.dumps(participant_policy,ensure_ascii=False)))
        self.points.hold_points(c,intent_id=intent_id,user_id=user_id,club_id=int(activity['club_id']),
                               club_points=quote.club_points_used,gear_points=quote.gear_points_used)
        quote.payable=cash_amount
        quote.club_funding_cost=float(quote.club_funding_cost)+float(benefit_quote['clubDiscount'])
        quote.platform_funding_cost=float(quote.platform_funding_cost)+float(benefit_quote['platformSubsidy'])
        return intent_id, quote, policy_snapshot, benefit_quote

    def create_gear_intent(self,c,*,club_id:int,user_id:int,items:list[dict],resolved_products:list[tuple[dict,int]],
                           requested_gear_points:int=0,voucher_codes:list[str]|None=None,address:dict|None=None):
        combined={}
        for p,q in resolved_products:
            sc.owned(c,p['id']);key=p.get('_variantId')
            if key in combined:combined[key]=(p,combined[key][1]+q)
            else:combined[key]=(p,q)
        resolved_products=list(combined.values())
        original=sum(float(p['price'])*q for p,q in resolved_products)
        # 会员装备折扣：由俱乐部订阅的套餐决定（平台控制，会员等级不参与）。
        # 之前这里根本没读它 —— C 端会员中心白纸黑字写着「装备商城 9.5 折」、
        # 商品页也写着「会员折扣自动生效」，结算却按原价收钱，
        # 等于向顾客承诺了一个并不存在的价格。折扣先于积分抵扣生效：
        # 先按会员价降价，再在会员价上抵积分，否则「先抵积分再打折」会少折一份。
        rate,member_discount=self._member_gear_discount(c,club_id=club_id,user_id=user_id,gross=original)
        original=round(original-member_discount,2)
        wallet=self.wallet_snapshot(c,user_id,club_id)
        # 2026-12-02 用户规则：装备积分只能买装备，且比例仍由总平台按每家 SaaS 用户设定。
        # 这里把平台解析出的「套餐资格 + 按俱乐部比例」接到装备报价上 —— 活动/营地侧
        # 同样的服务在 ActivityPointsPolicy 里被强制置 0，两边共用同一个规则源、互不串用。
        gear_pol=None
        if self.gear_points_policy is not None:
            gear_pol=self.gear_points_policy.resolve(c,int(club_id))
        gear_allowed=bool(gear_pol.allowed) if gear_pol is not None else True
        gear_pct=(max(0.0,min(100.0,float(gear_pol.redeem_percent)))
                  if gear_pol is not None else None)
        # Club Points never pay for platform gear. Gear Points are platform funded.
        quote=self.points.quote(amount=original,club_points_balance=0,gear_points_balance=wallet['gearPoints'],
                                requested_club_points=0,requested_gear_points=requested_gear_points,
                                allow_club_points=False,allow_gear_points=gear_allowed,
                                gear_points_max_discount_percent=gear_pct)
        max_redeemable=self.points.max_redeemable(
            amount=original,club_points_balance=0,gear_points_balance=wallet['gearPoints'],
            allow_club_points=False,allow_gear_points=gear_allowed,
            gear_points_max_discount_percent=gear_pct)
        intent_id=self._new_id()
        benefit_quote={'clubDiscount':0.0,'platformSubsidy':0.0,'totalDiscount':0.0,'applied':[],
                       # C 端结算明细据此解释「为什么最多只能用这些积分」，与真实扣减同源。
                       'gearPointsPolicy':(gear_pol.as_dict() if gear_pol is not None
                                           else {'allowed':True,'redeemPercent':100.0}),
                       'maxRedeemable':max_redeemable,
                       # 套餐装备折扣由平台承担：装备订单本来就禁止用「俱乐部承担」的福利券
                       # （见下面的 clubDiscount 校验），俱乐部佣金仍按商品原价计提，
                       # 俱乐部改不了折扣（那是平台按套餐定的），更不会因此做到亏本。
                       # 单独列出来是为了让 C 端把它显示成一行「会员折扣」，而不是混在券里说不清。
                       'memberGearDiscount':member_discount,'memberGearDiscountRate':rate,
                       'grossAmount':round(original+member_discount,2)}
        if self.benefits and voucher_codes:
            benefit_quote=self.benefits.hold_vouchers(
                c,intent_id=intent_id,voucher_codes=voucher_codes,user_id=user_id,
                club_id=club_id,kind='gear',amount_available=quote.payable,
                # #860 指定商品/分类的券必须真的命中购物车里的商品或其分类
                context={'productIds':[int(p['id']) for p,_ in resolved_products],
                         'categoryIds':[int(p['category_id']) for p,_ in resolved_products
                                        if p.get('category_id') not in (None,'')]})
        if benefit_quote['clubDiscount']:
            raise ValueError('装备订单不能使用俱乐部承担的福利券')
        cash_amount=max(0.0,float(quote.payable)-float(benefit_quote['platformSubsidy']))
        payload={'items':[{'productId':int(p['id']),'quantity':int(q),'unitPrice':float(p['price']),
                           'variantId':p.get('_variantId'),'variantName':p.get('_variantName'),
                           'commerceVariantId':p.get('commerce_variant_id'),
                           'commissionRate':self.commission_rate.rate_for_product(c,club_id,float(p['commission_rate'])) if self.commission_rate else float(p['commission_rate']),
                           'unitCost':float((variant_of(c,product_id=p['id'],variant_id=p.get('_variantId')) or {}).get('purchase_cost') or p.get('average_cost') or 0)} for p,q in resolved_products]}
        # 收货信息快照进结算单 payload：装备是实物，付款后平台仓库要按它发货。
        # 存快照而不是只存 addressId —— 用户之后改地址簿，历史订单的收件信息不能跟着变。
        if address: payload['address']={'consignee':str(address.get('consignee') or ''),'phone':str(address.get('phone') or ''),
                                        'province':str(address.get('province') or ''),'city':str(address.get('city') or ''),
                                        'district':str(address.get('district') or ''),'detail':str(address.get('detail') or '')}
        redemption_ids=[x['redemptionId'] for x in benefit_quote['applied']]
        c.execute('''INSERT INTO checkout_intents(
          id,kind,user_id,club_id,status,original_amount,cash_amount,club_points_reserved,
          gear_points_reserved,club_point_discount,platform_point_subsidy,club_benefit_discount,
          platform_benefit_subsidy,benefit_redemption_ids_json,payload_json)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)''',(
            intent_id,'gear',user_id,club_id,'pending_payment',original,cash_amount,0,quote.gear_points_used,
            0,quote.platform_point_subsidy,0,benefit_quote['platformSubsidy'],json.dumps(redemption_ids),
            json.dumps(payload,ensure_ascii=False)))
        for p,q in resolved_products:
            v=sc.sku(c,p['id'],p.get('_variantId'));sc.reserve(c,p['id'],v['id'],q,checkout_id=intent_id)
        self.points.hold_points(c,intent_id=intent_id,user_id=user_id,club_id=None,club_points=0,gear_points=quote.gear_points_used)
        quote.payable=cash_amount
        quote.platform_funding_cost=float(quote.platform_funding_cost)+float(benefit_quote['platformSubsidy'])
        return intent_id,quote,payload,benefit_quote

    def create_mall_intent(self, c, *, kind: str, item: dict, user_id: int, club_id: int | None,
                           ship_name=None, ship_phone=None, ship_address=None, pickup=None) -> tuple[str, float]:
        """为「积分 + 额外现金」兑换建支付结算单。

        kind: 'mall_club'(活动积分商城→俱乐部收款) / 'mall_gear'(装备积分商城→平台收款)。
        积分在建单时冻结（hold_points），支付成功 confirm 时 consume_holds + 发码；取消/过期释放。
        返回 (intent_id, cash_amount)。cash_amount 就是商品的额外价格。
        校验（库存/限购/地址/积分）复用商城引擎的 _precheck，避免与直接兑换分叉。
        """
        if kind not in ('mall_club', 'mall_gear'):
            raise ValueError('unknown mall checkout kind')
        engine = self.points_mall if kind == 'mall_club' else self.gear_mall
        if engine is None:
            raise ValueError('商城兑换引擎不可用')
        club_id = int(club_id or 0)
        # 用引擎的统一预检；extra_price<=0 不属于本路径（前端直接走原 redeem）
        pre = engine.precheck(c, item_id=int(item['id']), user_id=int(user_id),
                              club_id=club_id if kind == 'mall_club' else None,
                              ship_name=ship_name, ship_phone=ship_phone,
                              ship_address=ship_address, pickup=pickup)
        extra = float(pre.get('extra_price') or 0)
        if extra <= 0:
            raise ValueError('该商品无需额外付费，请直接兑换')
        points = int(pre['points'])
        intent_id = self._new_id()
        payload = {'mallKind': kind, 'itemId': int(item['id']), 'clubId': club_id,
                   'shipName': ship_name, 'shipPhone': ship_phone, 'shipAddress': ship_address,
                   'pickup': pickup, 'pointsCost': points, 'extraPrice': extra,
                   'itemTitle': str(item.get('title') or '')}
        c.execute("""INSERT INTO checkout_intents(
          id,kind,user_id,club_id,status,original_amount,cash_amount,club_points_reserved,
          gear_points_reserved,payload_json)
          VALUES(?,?,?,?,?,?,?,?,?,?)""",
          (intent_id, kind, int(user_id), club_id if kind == 'mall_club' else None,
           'pending_payment', extra, extra,
           points if kind == 'mall_club' else 0,
           points if kind == 'mall_gear' else 0,
           json.dumps(payload, ensure_ascii=False)))
        # 冻结积分：活动积分商城冻结 club_points，装备积分商城冻结 gear_points
        self.points.hold_points(c, intent_id=intent_id, user_id=int(user_id),
                                club_id=club_id if kind == 'mall_club' else None,
                                club_points=points if kind == 'mall_club' else 0,
                                gear_points=points if kind == 'mall_gear' else 0)
        return intent_id, extra

    def expire_gear(self,c):
        # 额外付费商城结算单同样惰性过期（30 分钟未支付），释放冻结积分
        for r in c.execute("SELECT id FROM checkout_intents WHERE kind IN ('gear','mall_club','mall_gear') AND status='pending_payment' AND created_at<datetime('now','-30 minutes') AND payment_status NOT IN ('succeeded','processing')").fetchall():
            self.cancel_intent(c,intent_id=r['id'],reason='expired')
        for r in c.execute("SELECT id FROM checkout_intents WHERE kind='gear' AND status='pending_payment' AND created_at<datetime('now','-30 minutes') AND payment_status NOT IN ('succeeded','processing')").fetchall():
            self.cancel_intent(c,intent_id=r['id'],reason='expired')

    def attach_commerce(self,c,*,intent_id:str,cart_id:str|None=None,order_id:str|None=None):
        c.execute('UPDATE checkout_intents SET commerce_cart_id=COALESCE(?,commerce_cart_id), commerce_order_id=COALESCE(?,commerce_order_id), updated_at=CURRENT_TIMESTAMP WHERE id=?',
                  (cart_id,order_id,intent_id))

    def cancel_intent(self,c,*,intent_id:str,reason='cancelled'):
        intent=c.execute('SELECT * FROM checkout_intents WHERE id=?',(intent_id,)).fetchone()
        if not intent: raise LookupError('结算单不存在')
        intent=dict(intent)
        if intent['status'] in ('cancelled','expired'):
            return {'ok':True,'alreadyCancelled':True}
        if intent['status']=='paid':
            raise ValueError('已支付结算单应走退款流程')
        for r in c.execute("SELECT * FROM warehouse_sku_reservations WHERE checkout_id=? AND order_id IS NULL AND status='reserved'",(intent_id,)).fetchall():
            sc.release(c,dict(r))
        self.points.release_holds(c,intent_id=intent_id)
        if self.benefits:
            self.benefits.release_vouchers(c,intent_id=intent_id)
        c.execute("UPDATE checkout_intents SET status=?,payment_status='cancelled',cancelled_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=?",(reason,intent_id))
        return {'ok':True,'checkoutId':intent_id,'status':reason}

    def confirm(self,c,*,intent_id:str,commerce_order_id:str|None=None):
        intent=c.execute('SELECT * FROM checkout_intents WHERE id=?',(intent_id,)).fetchone()
        if not intent: raise LookupError('结算单不存在')
        intent=dict(intent)
        if intent['status']=='paid':
            return self._result_from_paid(c,intent)
        if intent['status']!='pending_payment':
            raise ValueError(f"当前状态不能确认支付: {intent['status']}")
        payload=json.loads(intent['payload_json'] or '{}')
        self.points.consume_holds(c,intent_id=intent_id)
        if intent['kind']=='activity':
            result=self._finalize_activity(c,intent,payload,commerce_order_id)
        elif intent['kind']=='gear':
            result=self._finalize_gear(c,intent,payload,commerce_order_id)
        elif intent['kind'] in ('mall_club','mall_gear'):
            result=self._finalize_mall(c,intent,payload,commerce_order_id)
        else:
            raise ValueError('unknown checkout kind')
        c.execute("UPDATE checkout_intents SET status='paid',payment_status='succeeded',paid_at=COALESCE(paid_at,CURRENT_TIMESTAMP), commerce_order_id=COALESCE(?,commerce_order_id), updated_at=CURRENT_TIMESTAMP WHERE id=?",
                  (commerce_order_id,intent_id))
        return result

    def _finalize_activity(self,c,intent,payload,commerce_order_id):
        occ=c.execute('SELECT * FROM activity_occurrences WHERE id=? AND status="open"',(int(payload['occurrenceId']),)).fetchone()
        activity=c.execute('SELECT * FROM activities WHERE id=? AND status="published"',(int(payload['activityId']),)).fetchone()
        if not occ or not activity: raise ValueError('活动或团期已不可售')
        occ=dict(occ); activity=dict(activity)
        # 建单到付款之间可能跨过出发时间（结算单不会自动过期），这里再拦一次。
        if occurrence_expired(occ): raise ValueError('该团期已出发，无法完成报名；请联系俱乐部处理')
        participant_count=max(1,int(intent.get('participant_count') or len(payload.get('participants') or []) or 1))
        if int(occ['sold']) + participant_count > int(occ['capacity']): raise OverflowError('该团期剩余名额不足')

        policy_snapshot=json.loads(intent.get('points_policy_snapshot_json') or '{}')
        if not policy_snapshot:
            policy_snapshot=self.activity_points_policy.from_activity(activity).as_dict()
        participant_policy_snapshot=json.loads(intent.get('participant_policy_snapshot_json') or '{}')
        if not participant_policy_snapshot and self.participants:
            participant_policy_snapshot=self.participants.from_activity(activity).as_dict()
        effective=policy_snapshot.get('effective') or {}
        c.execute("""INSERT INTO registrations(activity_id,occurrence_id,club_id,user_id,status,original_amount,
                     club_point_discount,platform_point_subsidy,club_benefit_discount,platform_benefit_subsidy,
                     benefit_redemption_ids_json,amount,commerce_order_id,booking_ref,points_policy_snapshot_json,payment_status,
                     participant_count,participant_policy_snapshot_json)
                     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",(
            activity['id'],occ['id'],activity['club_id'],intent['user_id'],'paid',intent['original_amount'],
            intent['club_point_discount'],intent['platform_point_subsidy'],intent.get('club_benefit_discount',0),
            intent.get('platform_benefit_subsidy',0),intent.get('benefit_redemption_ids_json') or '[]',
            intent['cash_amount'],commerce_order_id,intent['id'],json.dumps(policy_snapshot,ensure_ascii=False),'succeeded',
            participant_count,json.dumps(participant_policy_snapshot,ensure_ascii=False)))
        rid=int(c.execute('SELECT last_insert_rowid()').fetchone()[0])
        c.execute('UPDATE activity_occurrences SET sold=sold+? WHERE id=?',(participant_count,occ['id']))
        participant_ids=[]
        if self.participants:
            participant_ids=self.participants.create_for_registration(
                c,registration_id=rid,activity=activity,occurrence=occ,participants=payload.get('participants') or [],
                payer_user_id=int(intent['user_id']))
        # 保险自动化：支付成功后自动向保险方投保（失败只置 failed + 写审计，不阻断主流程）
        if self.participants and participant_ids:
            try:
                from clubos_domain.insurance import InsuranceOrchestrator
                InsuranceOrchestrator().enroll_pending_for_registration(
                    c, registration_id=rid, occurrence=occ, activity=activity)
            except Exception as _e:
                logger.warning("auto-enroll insurance failed registration=%s: %s", rid, _e)
        self.points.materialize_redemptions(c,intent_id=intent['id'],order_kind='activity',order_id=rid,club_id=int(activity['club_id']))
        if self.benefits:
            self.benefits.consume_vouchers(c,intent_id=intent['id'],order_kind='activity',order_id=rid)
        earned=self.points.earn_activity_points(
            c, club_id=int(activity['club_id']), user_id=int(intent['user_id']), registration_id=rid,
            cash_paid=float(intent['cash_amount']), enabled=bool(effective.get('earnClubPoints', False)),
            rate_override=policy_snapshot.get('clubPointsEarnRateOverride'),
        )
        if self.participants and participant_ids:
            reg_alloc=c.execute('SELECT * FROM registrations WHERE id=?',(rid,)).fetchone()
            self.participants.create_financial_allocations(
                c,registration_id=rid,participant_ids=participant_ids,registration=dict(reg_alloc),
                club_points_used=int(intent.get('club_points_reserved') or 0),gear_points_used=int(intent.get('gear_points_reserved') or 0),
                club_points_earned=earned)
        member=None
        if self.membership:
            member=self.membership.refresh_member(c,club_id=int(activity['club_id']),user_id=int(intent['user_id']))
        # 消费送券（2026-10-26）：单笔活动实付达到俱乐部设定的门槛后自动赠送优惠券。
        # 赠券异常绝不阻断支付主流程 —— 券没库存等情况下规则静默跳过。
        coupon_gifts=[]
        if self.benefits:
            try:
                coupon_gifts=self.benefits.process_coupon_gifts(
                    c,club_id=int(activity['club_id']),user_id=int(intent['user_id']),
                    cash_paid=float(intent['cash_amount']))
            except Exception as _ge:
                logger.warning("coupon gift failed checkout=%s: %s", intent['id'], _ge)
        # 总平台「消费送券」（2026-11-15）：平台规则对所有成交订单生效，与俱乐部
        # 规则并列触发；两者送的是不同归属主体的券，成本各自承担，异常都不阻断支付。
        if self.benefits:
            try:
                from . import platform_marketing
                coupon_gifts += platform_marketing.process_coupon_gifts(
                    c, benefits=self.benefits, user_id=int(intent['user_id']),
                    cash_paid=float(intent['cash_amount']), club_id=int(activity['club_id']))
            except Exception as _ge:
                logger.warning('platform coupon gift failed checkout=%s: %s', intent['id'], type(_ge).__name__)
        c.execute('UPDATE checkout_intents SET result_id=? WHERE id=?',(str(rid),intent['id']))
        result={'ok':True,'kind':'activity','checkoutId':intent['id'],'registrationId':rid,'clubPointsEarned':earned,
                'cashPaid':intent['cash_amount'],'commerceOrderId':commerce_order_id,'pointsPolicy':policy_snapshot,
                'clubBenefitDiscount':float(intent.get('club_benefit_discount') or 0),
                'platformBenefitSubsidy':float(intent.get('platform_benefit_subsidy') or 0),
                'memberDiscount':float(intent.get('member_discount') or 0),
                'memberDiscountRate':float(intent.get('member_discount_rate') or 0),
                'memberLevel':(member.level if member else None),'participantCount':participant_count,'participantIds':participant_ids,
                'couponGifts':coupon_gifts}
        # Persist the confirmed result so async payment polling (get_checkout) can hand back the
        # same receipt shape the synchronous /pay path returns.
        c.execute('UPDATE checkout_intents SET result_json=? WHERE id=?',(json.dumps(result,ensure_ascii=False),intent['id']))
        return result

    def _finalize_gear(self,c,intent,payload,commerce_order_id):
        resolved=[]; commission=0.0
        for item in payload.get('items',[]):
            p=c.execute('SELECT * FROM products WHERE id=?',(int(item['productId']),)).fetchone()
            if not p: raise ValueError('商品已不可售')
            p=dict(p); q=max(1,int(item['quantity']))
            # 下单时选定的规格要一路跟到落库：价格按规格价记，库存按规格扣。
            # 不跟的话顾客选了贵一档的规格、订单和佣金却按商品基础价记账。
            vid=item.get('variantId')
            v=c.execute('SELECT * FROM product_variants WHERE id=? AND product_id=?',(int(vid),int(item['productId']))).fetchone() if vid else \
              c.execute('SELECT * FROM product_variants WHERE product_id=? AND status="active" ORDER BY is_default DESC,sort,id LIMIT 1',(int(item['productId']),)).fetchone()
            if v:
                p['_variantId']=int(v['id']); p['_variantName']=v['name']
                if v['price'] is not None: p['price']=float(v['price'])
                stock=int(v['stock'] or 0)
            else:
                stock=int(p['stock'] or 0)
            hold=c.execute("SELECT quantity FROM warehouse_sku_reservations WHERE checkout_id=? AND variant_id=? AND status='reserved'",(intent['id'],vid)).fetchone()
            if hold:stock+=hold['quantity']
            p['price']=float(item.get('unitPrice',p['price']))
            p['_cost']=float(item.get('unitCost',p.get('average_cost') or 0))
            sc.owned(c,p['id'])
            if stock<q: raise OverflowError(f"{p['name']}{(' · '+p['_variantName']) if p.get('_variantName') else ''} 库存不足")
            # 佣金率是「总平台按俱乐部设定」的（2026-10-24）：俱乐部专属费率优先，
            # 没有单独设定才沿用商品默认费率。费率按件记进快照，
            # 退款冲回时用成交当时的费率，不能重读商品当前值。
            prate=float(p['commission_rate'])
            if self.commission_rate is not None:
                prate=self.commission_rate.rate_for_product(c,int(intent['club_id']),prate)
            prate=float(item.get('commissionRate',prate))
            p['_commissionRate']=prate
            commission += float(p['price'])*q*prate
            resolved.append((p,q))
        addr=payload.get('address') or {}
        c.execute('''INSERT INTO gear_orders(user_id,source_club_id,total,cash_paid,platform_point_subsidy,
                     gear_points_used,gear_point_rate,platform_benefit_subsidy,benefit_redemption_ids_json,
                     status,club_commission,commerce_order_id,payment_status,
                     shipping_consignee,shipping_phone,shipping_address)
                     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)''',
                  (intent['user_id'],intent['club_id'],intent['original_amount'],intent['cash_amount'],intent['platform_point_subsidy'],
                   int(intent.get('gear_points_reserved') or 0),
                   max(1,int(self.setting('gear_points_redeem_rate',100))),
                   intent.get('platform_benefit_subsidy',0),intent.get('benefit_redemption_ids_json') or '[]',
                   'paid',commission,commerce_order_id,'succeeded',
                   addr.get('consignee') or None,addr.get('phone') or None,
                   ' '.join([str(addr.get(k) or '') for k in ('province','city','district','detail') if addr.get(k)]) or None))
        oid=int(c.execute('SELECT last_insert_rowid()').fetchone()[0])
        c.execute("UPDATE warehouse_sku_reservations SET order_id=? WHERE checkout_id=? AND order_id IS NULL AND status='reserved'",(oid,intent['id']))
        for p,q in resolved:
            c.execute('INSERT INTO gear_order_items(order_id,product_id,variant_id,variant_name,quantity,unit_price,unit_cost_snapshot,commission_rate_snapshot) VALUES(?,?,?,?,?,?,?,?)',(oid,p['id'],p.get('_variantId'),p.get('_variantName'),q,p['price'],float(p.get('_cost') or 0),float(p.get('_commissionRate') or 0)))
            if self.inventory:
                self.inventory.sale_outbound(c,product_id=int(p['id']),quantity=q,order_id=oid,actor_type='checkout',variant_id=p.get('_variantId'))
            else:
                # 兜底分支也写规格层：products.stock 已是冗余字段，只改它会被下一次汇总重算抹掉
                _v=variant_of(c,product_id=int(p['id']),variant_id=p.get('_variantId'))
                if _v: write_variant_stock(c,product_id=int(p['id']),variant_id=int(_v['id']),new_stock=max(0,int(_v['stock'] or 0)-q))
                else: c.execute('UPDATE products SET stock=stock-? WHERE id=?',(q,p['id']))
        self.points.materialize_redemptions(c,intent_id=intent['id'],order_kind='gear',order_id=oid,club_id=int(intent['club_id']))
        if self.benefits:
            self.benefits.consume_vouchers(c,intent_id=intent['id'],order_kind='gear',order_id=oid)
        # 总平台「消费送券」（2026-11-15）：装备商城订单也参与平台送券规则。
        platform_coupon_gifts=[]
        if self.benefits:
            try:
                from . import platform_marketing
                platform_coupon_gifts=platform_marketing.process_coupon_gifts(
                    c, benefits=self.benefits, user_id=int(intent['user_id']),
                    cash_paid=float(intent['cash_amount']), club_id=int(intent['club_id']))
            except Exception as _ge:
                logger.warning('platform coupon gift failed gear checkout=%s: %s', intent['id'], type(_ge).__name__)
        c.execute('INSERT INTO commission_ledger(club_id,order_id,amount,status) VALUES(?,?,?,?)',(intent['club_id'],oid,commission,'pending'))
        # 外部履约桥（2026-11-06）：含外部品牌（PEAKTRACE 镜像）明细的订单在这里挂
        # 履约记录 —— 只落库，推送上游交给 auto loop / 手动同步，网络调用绝不进支付事务。
        try:
            from . import external_fulfillment
            external_fulfillment.create_for_gear_order(c, oid)
        except Exception:
            logger.warning('external fulfillment record failed for gear order %s', oid, exc_info=True)
        earned=self.points.earn_gear_points(c,user_id=int(intent['user_id']),gear_order_id=oid,cash_paid=float(intent['cash_amount']))
        reward=int(float(intent['cash_amount'])/1000*int(self.setting('mall_ai_reward_per_1000_gmv',20)))
        if reward>0:
            if self.ai_credits:
                self.ai_credits.grant(c,club_id=int(intent['club_id']),amount=reward,ledger_type='mall_reward',source_type='gear_order',source_id=str(oid),note='装备商城销售奖励')
            else:
                c.execute('UPDATE ai_credit_accounts SET balance=balance+? WHERE club_id=?',(reward,intent['club_id']))
                c.execute('INSERT INTO ai_credit_ledger(club_id,type,amount,source_type,source_id,note) VALUES(?,?,?,?,?,?)',
                          (intent['club_id'],'mall_reward',reward,'gear_order',str(oid),'装备商城销售奖励'))
        c.execute('UPDATE checkout_intents SET result_id=? WHERE id=?',(str(oid),intent['id']))
        # 会员折扣回传给 C 端：顾客在小票上要看到「原价多少、会员省了多少、实付多少」，
        # 否则九折打了等于没打 —— 他只会看到一个数字，不知道自己占到了会员的便宜。
        gross=round(sum(float(p['price'])*q for p,q in resolved),2)
        member_cut=round(max(0.0,gross-float(intent['original_amount'] or 0)),2)
        result={'ok':True,'kind':'gear','checkoutId':intent['id'],'orderId':oid,'gearPointsEarned':earned,
                'clubCommission':round(commission,2),'clubAIReward':reward,'cashPaid':intent['cash_amount'],
                'grossAmount':gross,'memberGearDiscount':member_cut,
                'platformPointSubsidy':intent['platform_point_subsidy'],
                'platformBenefitSubsidy':float(intent.get('platform_benefit_subsidy') or 0),
                'commerceOrderId':commerce_order_id,
                'platformCouponGifts':platform_coupon_gifts}
        # Persist the confirmed result so async payment polling (get_checkout) can hand back the
        # same receipt shape the synchronous /pay path returns.
        c.execute('UPDATE checkout_intents SET result_json=? WHERE id=?',(json.dumps(result,ensure_ascii=False),intent['id']))
        return result

    def _finalize_mall(self,c,intent,payload,commerce_order_id):
        """额外付费兑换支付成功后履约：积分已在建单时冻结并 consume_holds，
        这里只发码/扣库存/落兑换记录（skip_points=True），把结果写进 result_json 供轮询收据。
        """
        kind = intent['kind']
        engine = self.points_mall if kind == 'mall_club' else self.gear_mall
        if engine is None:
            raise ValueError('商城兑换引擎不可用')
        # 幂等锚点：同一结算单只可能履约一次（confirm 的 status='paid' 短路 + checkout_id 审计）
        cid = str(intent['id'])
        kw = dict(item_id=int(payload['itemId']), user_id=int(intent['user_id']),
                  ship_name=payload.get('shipName'), ship_phone=payload.get('shipPhone'),
                  ship_address=payload.get('shipAddress'), pickup=payload.get('pickup'),
                  skip_points=True, checkout_id=cid)
        if kind == 'mall_club':
            kw['club_id'] = int(intent['club_id'] or 0)
        redeemed = engine.redeem(c, **kw)
        result = {'ok': True, 'kind': kind, 'checkoutId': cid, **redeemed,
                  'cashPaid': float(intent['cash_amount']),
                  'commerceOrderId': commerce_order_id}
        c.execute('UPDATE checkout_intents SET status=?,result_id=?,result_json=?,payment_status=?,paid_at=COALESCE(paid_at,CURRENT_TIMESTAMP),updated_at=CURRENT_TIMESTAMP WHERE id=?',
                  ('paid', str(redeemed.get('redemptionId') or ''),
                   json.dumps(result, ensure_ascii=False), 'succeeded', cid))
        return result

    def _result_from_paid(self,c,intent):
        base = {'ok':True,'checkoutId':intent['id'],'kind':intent['kind'],'status':'paid','resultId':intent.get('result_id'),
                'commerceOrderId':intent.get('commerce_order_id'),'idempotent':True}
        # 额外付费商城：已支付结算单重复确认时回带同一份收据（含核销码），避免前端拿到空壳
        if intent['kind'] in ('mall_club','mall_gear') and intent.get('result_json'):
            try:
                saved = json.loads(intent['result_json'])
                if isinstance(saved, dict):
                    return {**base, **saved}
            except (ValueError, TypeError):
                pass
        return base
