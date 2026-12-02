# ClubOS Activity Points Policy · v0.9

## 目标

每场活动由俱乐部老板决定是否参与积分体系。积分规则属于 ClubOS Domain Rules，不由 Medusa / Loyalty Plugin 决定。

## 2026-12-02 资产边界（用户明确规则）

| 场景 | 可用积分 | 不可用 | 比例由谁定 |
| --- | --- | --- | --- |
| 活动报名 | 本俱乐部活动积分（Club Points） | 装备积分（Gear Points）恒不可用 | 俱乐部：活动规则 + 会员等级换算比例 |
| 营地产品 | 本俱乐部活动积分 | 装备积分恒不可用 | 营地商品级开关 + 同一积分引擎 |
| 装备商城 | 装备积分 | 活动积分不可用 | 总平台按每家 SaaS 用户（套餐资格 + 单独设定比例） |

- 装备积分是总平台补贴，只用于购买装备；活动 / 营地这类 SaaS 用户自有产品不参与。
- 收口点：`ActivityPointsPolicy.effective_accept_gear_points` 恒 `False`、比例恒 `0`；
  `GearPointsPolicyService.resolve()` 解析出的比例只接到 `CheckoutEngine.create_gear_intent()`。
- 活动详情页 / 后台规则卡不再展示装备积分抵用介绍；C 端活动报名不再提交 `gearPoints`。

## 一场活动的开关

```text
points_enabled
├─ earn_club_points
├─ accept_club_points
│  └─ club_points_max_discount_percent
├─ member_discount_enabled        ← 本场是否参加会员优惠（等级折扣）
└─ accept_voucher                 ← 本场是否接受优惠券
```

### 规则

- `points_enabled = false`：本活动不产生 Club Points，也不允许 Club Points 抵扣。
- `earn_club_points = true`：支付成功后按本次现金实付金额产生 Club Points；成本由俱乐部承担。
- `accept_club_points = true`：允许同一俱乐部的 Club Points 抵扣，可设置最高抵扣比例。
- `member_discount_enabled = false`：本活动不参与会员等级折扣，顾客端不展示会员优惠入口；
  `CheckoutEngine._member_activity_discount()` 与 `price-quote` 同判据。
- `accept_voucher = false`：本活动不接受优惠券；`price-quote` 清空券码，
  `create_activity_intent()` 也不锁券，杜绝「显示能抵、下单不抵」。
- 两个开关均为 opt-out 语义：默认 `1`，存量活动行为不变；利润薄的活动可单独关闭。

## 装备购买抵用比例（原「两级 Gear Points 权限」）

```text
总平台总开关 gear_points_activity_redeem_enabled（键名保留兼容，语义＝装备购买抵用）
              × 俱乐部套餐资格 ai_credit_plans.gear_points_redeem_percent
              × 总平台按俱乐部单独设定 club_gear_points_policies.redeem_percent
              =
装备商城单笔最多可抵订单金额的百分比（取设定值与套餐上限的较小值）
```

- 平台关闭后所有俱乐部的装备购买都不能用装备积分；活动 / 营地始终不能用。
- `GET /api/platform/points-policy` 查看各俱乐部资格与生效比例；
  `PATCH /api/platform/points-policy/clubs/{club_id}` 设定比例；
  `GET /api/public/clubs/{club_id}/gear-points-policy` 给 C 端结算页只读展示同一口径。
- 装备订单落账快照 `gear_points_used` / `gear_point_rate`，
  结算明细展示「用了多少分、几分抵 ¥1、抵了多少钱」，日后改比例不改写历史账。

## Checkout Snapshot

创建 `CheckoutIntent` 时必须保存 `points_policy_snapshot_json`。

原因：

1. 用户创建支付单时看到的是当时的价格和积分规则；
2. 老板之后修改活动积分规则，不能反向修改已经创建的支付单；
3. 支付成功后 Club Points 是否产生，也按 Checkout 当时的快照执行；
4. `Registration` 同样保存该快照，便于退款、审计和后续结算。

## 多团期

积分规则属于 Activity，所有 `ActivityOccurrence` 默认继承；暂不开放团期级覆盖。

## 积分现金换算比例 `X 积分 = ¥1`（v0.8，仍有效）

活动积分抵扣是**两步**，顺序不可颠倒：

```text
① 活动规则先算现金上限：  现金抵扣上限 = 订单金额 × club_points_max_discount_percent
② 积分按换算比例折成现金：实际抵扣现金 = 使用积分 ÷ X
                          所需积分上限 = 现金抵扣上限 × X
```

因此 **X 只决定「多少积分能抵满」，不改变「最多能抵多少钱」**。
例：¥498 的活动、最多抵 10% → 现金闸门恒为 ¥49.80；
`100:1` 需 4980 分，`50:1` 需 2490 分，`20:1` 只需 996 分，三者都只抵 ¥49.80。

### 生效优先级（仅活动积分）

```text
会员当前等级专属 (club_member_tiers.points_redeem_rate)
        ↓ 未设(0)
俱乐部默认       (clubs.points_redeem_rate)
        ↓ 未设(0)
平台全局默认     (platform_settings.club_points_redeem_rate)
        ↓ 缺失/非法
100 积分 = ¥1
```

- `0` 是「跟随上一级」，不是「0 积分 = ¥1」；合法显式值为 `1~10000`。
- 装备积分走独立的 `gear_points_redeem_rate`（平台全局，默认 100:1），不参与本优先级。
- 积分商城 `points_cost` 是固定积分标价，不按此比例折现金。

### 落点与同源

| 位置 | 职责 |
| --- | --- |
| `clubos_domain/points_redeem_rate.py` | 唯一解析口径 `resolve()` / 后台说明 `describe()` / 入参 `validate_rate()` |
| `ClubOSPointsEngine.quote()` / `max_redeemable()` | 接收可选 `club_points_redeem_rate`，两步算法在一处实现 |
| `BookingEngine._quote_with_policy()` | 报价时解析比例，同时传给 `quote()` 与 `max_redeemable()`，并写进 `pointsPolicy.pointsRedeemRate` |
| `CheckoutEngine.create_activity_intent()` | 同一个 resolver、同一组参数，并把比例写进 `points_policy_snapshot_json` |
| `CheckoutEngine.create_gear_intent()` | 装备积分唯一可用入口，比例来自 `GearPointsPolicyService` |
| `GET/PATCH /api/club/{id}/points-redeem-rate` | 俱乐部默认读写 + 各等级生效一览 |

`price-quote` 与 `create_activity_intent` 必须始终用同一个解析结果，否则会出现
「页面显示可抵 ¥30、下单按 0 抵扣」。成交快照记录 `pointsRedeemRate`，
日后运营改比例不会改写历史订单的口径。

回归：`tests/points_redeem_rate_smoke.py`（已纳入 `scripts/regression_v025.sh`）。
