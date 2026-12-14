#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
# v0.8-v0.24 demo fixtures remain isolated from the independent production-mode security test.
export CLUBOS_SECURITY_MODE=demo MOCK_AI=1 COMMERCE_PROVIDER=local
# Portable expansion (works on macOS bash 3.2 and Linux bash 4+; brace {08..24}
# zero-pads only on bash 4+, so use explicit globs to target smoke_v08..v24).
for t in tests/smoke.py tests/smoke_v0[89].py tests/smoke_v1[0-9].py tests/smoke_v2[0-4].py; do
  echo "[v0.25 regression] $t"
  python "$t"
done
# Uses a fresh temp SQLite, production mode and synthetic roles; no third-party provider is faked as deployed.
python tests/smoke_v25.py
# 积分抵扣的「报价上限」与「下单实扣」必须同源（C 端报名页由顾客填写改为系统算好上限 + 顾客确认）。
# 该测试自带临时库隔离，不需要 CLUBOS_DB_PATH。
python tests/points_max_redeemable_smoke.py
# 积分现金换算比例（X 积分 = ¥1）：等级 > 俱乐部 > 平台的优先级、先换算再按 % 抵的
# 现金闸门不变、报价与下单同源、装备积分不受影响、老库缺列回退。自带临时库隔离。
python tests/points_redeem_rate_smoke.py
# 2026-12-02 资产边界：装备积分只买装备（比例仍由总平台按俱乐部设定），
# 活动/营地只用俱乐部活动积分；活动级会员优惠 / 优惠券开关报价与下单同判据。
# 自带临时库隔离。
python tests/gear_points_split_smoke.py
# 2026-12-14 积分商城额外付费支付：账户分账路由（活动积分→俱乐部 / 装备积分→总平台）、
# 建单冻结→支付成功发码→重复确认幂等、直接兑换绕过拦截。自带临时库隔离。
python tests/mall_extra_pay_smoke.py

# 未计费失败用量记录清理：只删 status=error 且 credits_charged=0 的本俱乐部记录，
# 成功/已扣费/pending 一律不动（计费审计链完整），并守住 club.js 版本号。自带临时库隔离。
python tests/ai_usage_cleanup_smoke.py
# 删除活动的报名护栏：只有「未取消且未退款」的报名才拦得住（refunded 已全额退款，不该再拦）。
# 自带临时库隔离，不需要 CLUBOS_DB_PATH。
python tests/registration_delete_smoke.py
# 俱乐部提交的「装备上下架」申请必须真的改到 C 端商城的可见性：
# products 表没有 club 归属列，俱乐部无权直接改 products.status，只能申请，
# 由总平台批准时改。这条链断在哪一环，这个测试都会红。
# 自带临时库隔离，不需要 CLUBOS_DB_PATH。
python tests/product_visibility_smoke.py
# C 端活动详情的「带队领队」：只下发已指派的人、绝不下发手机号与推荐名单、
# 头像必须走 C 端可访问的公开代理、生产白名单必须放行 leaders。
# 自带临时库隔离，不需要 CLUBOS_DB_PATH。
python tests/public_leaders_smoke.py
# C 端从首页点进活动详情必须真的看得见：openAct 要先把视图切到 #wactivities，
# 否则详情被写进一个 display:none 的 section，用户看到的是「点了没反应」。
# 纯静态断言（只读 static/web/*），不建库不碰真库。
python tests/web_act_view_guard.py
# AI 生成的活动必须自带封面：cover 字段此前只有「上传封面」接口会写，AI 生成从不碰它，
# 于是素材里几十张照片、列表却挂「未设封面」。落版补空 + 手动接口 + 绝不覆盖人工封面。
# 自带临时库隔离，不需要 CLUBOS_DB_PATH。
python tests/auto_cover_smoke.py
# AI 宣传长图/详情的「极简画报」版式（2026-10-21 对照样张定稿）：主题存在性、零圆角零卡片、
# 满幅照片、用图密度下限 min(N, max(8, round(0.6N)))、提示词占位符接线。
# 纯函数 + 本地渲染，不联网不调模型。
python tests/longpic_minimal_smoke.py
# 详情「风格家族」守门（2026-10-22 用户反馈「所有详情长得一样」后引入）：五个家族到底色不同、
# 题材→家族映射确定、同一场稳定复现、promoHtml 图片封顶 + 用图密度闸门。不联网不调模型。
python tests/detail_style_smoke.py
# 执行页领队资源库指派 + C 端「出行指引」同步（2026-10-22 用户反馈两件事）：
# ①「活动执行里的领队应该跟资源库同步、直接选、也可以增加」——按 leaderId 指派回填名册、
#    重复/不存在指派被拒、撤下后 C 端带队人清空；
# ②「分车、活动通知保存之后能同步到 C 端用户吗」——order-center 的 trip 下发
#    （集合/应急/带队/sent 通知/分车），草稿通知与领队手机号、内部备注不下发。
# 需要 CLUBOS_TEST_OPEN=1（俱乐部写接口在 demo 模式仍要求登录，由调用方环境提供）。
python tests/execution_trip_smoke.py
# 会员深度管理（2026-10-22 用户截图反馈「点进会员要看全量信息 + 调积分 + 赠券」）：
# 详情聚合（个人信息/订单/券/流水）、积分手工增减（负数/越界/非法入参/流水落账）、
# 赠券（零积分、俱乐部承担、库存扣减、售罄/平台券/非会员被拒）、赠券立刻进 C 端可用券。
# 需要 CLUBOS_TEST_OPEN=1（俱乐部写接口在 demo 模式仍要求登录，由调用方环境提供）。
python tests/member_manage_smoke.py
# 商城佣金日期搜索 + 俱乐部结算账户（2026-10-22 用户截图反馈两件事）：
# 订单/佣金流水 date_from/date_to 过滤（UTC+8 本地日期对齐、from>to 与非法格式 400）；
# 结算账户法人卡/对公账户建档（脱敏、非法入参 400、upsert），平台无账户结算 409、
# 有账户才放行并回带打款账户摘要，结算幂等，记录可核对打到了哪张卡。
# 需要 CLUBOS_TEST_OPEN=1（俱乐部写接口在 demo 模式仍要求登录，由调用方环境提供）。
python tests/mall_commission_search_settlement_smoke.py
# 城市维度（2026-10-23 用户反馈：SaaS 面向全国，后台新建活动选城市、C 端按城市筛选 + 定位默认当前城市）：
# 手工新建/编辑写入 city、俱乐部与公开活动列表带 city、老活动（无 city）兜底为空；
# 另含 node 校验 clubos-cities.js 的 location 兜底推导与定位最近城市。自带临时库隔离。
python tests/city_dimension_smoke.py
# AI Credits 账本 / 用量明细的日期筛选 + 区间汇总 + 分页（2026-10-23 用户反馈）：
# /credits/ledger 与 /ai/usage 支持 date_from/date_to/limit/offset，
# /ai/usage/summary 按 task_type 拆分；旧 /credits 端点与 /ai/usage 旧 list 契约保留。
# 自带临时库隔离（CLUBOS_DB_PATH 指到 clubos_ledger_test.db），不需要外部传入。
python tests/ledger_date_filter_smoke.py
# 装备折扣归属迁移 + 积分权限边界（2026-10-23 用户反馈两件事）：
# ① 装备折扣从俱乐部会员等级迁到平台订阅套餐（ai_credit_plans.gear_discount），
#    结算/会员中心/只读端点全部按套餐口径，等级接口收到 gearDiscount 一律忽略；
# ② 俱乐部调积分只允许活动积分，kind=gear 一律 403（装备积分只能由总平台调整）。
# 自带临时库隔离（CLUBOS_DB_PATH 指到 clubos_plan_gear_test.db），不需要外部传入。
python tests/plan_gear_discount_smoke.py
python tests/commission_request_smoke.py
# C 端「我的」页文案（联系我们 / 关于俱乐部）由俱乐部自定义（2026-10-23）：
# 没填的字段不下发（不编造营业时间）、局部更新不清空另一块、脏输入清洗、内部列不泄漏。
# 自带临时库隔离（clubos_cprofile_test.db），不需要外部传入。
python tests/cprofile_smoke.py

# 出行清单两区 UI + 费用极性（2026-10-23 用户截图反馈三件事）：
# ① notIncluded 负向键不再裸奔/不再被打成 ✓（含 "includ" 的否定式先判负向）；
# ② 装备卡上商城真实产品图（imageUrl）与商城介绍（description），裂图退 emoji 有 parentNode 守卫；
# ③ 「N 件装备」与「商城可配 X 项」口径可对、平替 chip 只挂小徽标、自备区是 soft pills。
# node 真实执行 shared.js 渲染函数（只读），python 侧用推荐引擎算真实匹配，不碰业务库。
python tests/pack_ui_smoke.py
# 总平台端三件事（2026-10-23 用户截图反馈）：
# ①「俱乐部入驻」显示俱乐部 logo（平台专属代理，只有平台角色能取）+ 手动增减 AI Credits；
# ②「分配套餐」由下拉改卡片平铺（前端形态断言，后端契约不变）；
# ③ AI 套餐可增删（被订阅占用的套餐必须拒绝硬删）。
# 附带守住「套餐/账单列表 DOM 少一个 </div> 导致文字竖排」的渲染 bug。
# 自带临时库与临时 uploads 隔离（app.UPLOAD 改写），不碰项目真库与真 uploads。
python tests/platform_plans_smoke.py

# 装备积分抵用资格与比例（2026-10-24 用户设计纠正）：准入权归总平台 —— 套餐决定有没有权益
# （Starter 无 / Pro / Enterprise 有），比例由总平台按俱乐部单独设定（套餐自带比例是权益上限，
# 平台不能凭空放大）；活动级 accept_gear_points 与金额上限彻底退出判定；
# C 端 / 俱乐部端 / 平台端三处下发的比例必须同源。
# 自带临时库隔离，不需要 CLUBOS_DB_PATH。
python tests/gear_points_plan_policy_smoke.py

# 俱乐部佣金率（2026-10-24 用户反馈「每个俱乐部的佣金不一样，需要在俱乐部管理那里可以调整」）：
# 佣金率原先只有商品级一个维度（products.commission_rate，默认 8%），所有俱乐部同比例。
# 现在总平台按俱乐部单独设定：俱乐部专属费率优先，没有单独设定才沿用商品默认费率。
# 成交当时的费率快照进 gear_order_items.commission_rate_snapshot ——
# 改费率不追溯历史订单，退款冲回也不会漂移。
# 自带临时库隔离，不需要 CLUBOS_DB_PATH。
python tests/club_commission_rate_smoke.py

# 商品域多品牌化（2026-10-24 用户需求：后台商品管理要考虑多品牌，展示
# 品牌 / 品类 / 尺码 / 颜色 / 男/女款 等服饰电商标准模式）：
# 维度进字典表 + 老数据回填；SKU 按「品牌-品类-商品-颜色-尺码」自动生成；
# 库存真源在规格层（汇总随动）；「默认」占位规格的退场/补回与库存转移；
# 三维筛选走后端 SQL；CSV 一行一个 SKU 按货号归组、单行容错；
# 前端形态（筛选条 / 字典管理 / 矩阵弹层 / C 端两级选择器 / 版本号同批）。
# 自带临时库隔离，不需要 CLUBOS_DB_PATH。
python tests/product_catalog_smoke.py

# 优惠券体系（2026-10-24 用户需求：总平台发券 / 定向投放 / 券图 / 分享）：
# 两种用途（活动券 / 装备券）× 两种形态（直接抵 / 满减）× 四种投放范围
# （全部俱乐部 / 全部用户 / 指定俱乐部 / 指定城市）；领取限领与库存、群发、
# 门槛校验、平台承担成本、跨俱乐部可用、定向券不外溢、注册城市设置。
# 自带临时库隔离，不需要 CLUBOS_DB_PATH。
python tests/coupon_smoke.py

# 生成详情（promoHtml iframe）不得横向溢出 / 字图错排（2026-10-26 用户截图：
# C 端详情能左右拖动、大数字被裁成一串）。模型直出的任意 CSS 里，4 个大数字的
# .stat-row{display:flex} 在 ~316px 窄容器里子项缩不下去 → 撑出右侧。
# 守住：html/body 一起锁宽、*{min-width:0}、媒体限宽、iframe scrolling="no"、
# 溢出 flex 行自动换行 + 同档大字号统一缩小 + 纯数字不拆行；四端 shared.js 版本一致。
# 纯静态断言（只读 static/*），不建库不碰真库。
python tests/promo_responsive_smoke.py

# 俱乐部入驻申请来源链路（2026-10-26 用户需求）：官网「申请体验」与平台手动
# 新增用 clubs.source 区分（website/platform），平台端「官网申请明细」面板。
# 守住：来源列默认值、明细接口 items/stats/筛选/排序/权限、平台端前端护栏
# （面板 DOM、筛选按钮、明细样式、platform.js/css 版本 20261026b）。
# production 模式真鉴权 + 临时库隔离，公开申请只发 1 次（线上 IP 限速 3/h）。
python tests/club_source_applications_smoke.py

# 俱乐部小程序资产管理（2026-10-26 用户需求三件套）：小程序信息（认证/授权/
# 体验者）、管理助手（员工+角色权限）、标准设置（基础/转发/支付）。
# 守住：camelCase 契约、上传与代理读、系统角色禁删/占用角色禁删、设置深合并
# 默认值与白名单、跨俱乐部 403、前端三个新 tab 与 club.js 版本 20261026b。
# production 真鉴权 + 临时库/临时 uploads。
python tests/club_miniprogram_smoke.py

# 平台端商品编辑器三件改造（2026-10-26 用户反馈）：品牌 Logo 本地上传
# （uploads/image 先拿 URL 再落库）、商品「最高佣金率」封顶俱乐部专属费率
# （resolve=min(谈判价,商品上限)，原因写明封顶）、期初库存 skuStock 按颜色×尺码
# 逐格落库自动汇总 + 仓库字段。自带临时库隔离。
python tests/platform_gear_editor_smoke.py

# 会员开通方式 / 俱乐部营销 / 积分商城（2026-10-26 用户文档需求）：
# 购买会员（等级卡定价+有效期+购买订单+俱乐部开关）、折扣券（活动专用，剩余金额打折）、
# 消费送券（满额自动送券，券须有库存）、积分商城（券/活动/服务/实物兑换+核销）。
# 自带临时库隔离。
python tests/member_coupon_mall_smoke.py

# ── 会员体系 V2（2026-10-26）：等级活动折扣（活动级开关双闸）+ 升级自动赠券（幂等防重）+
# 拉新邀请（邀请码/双方得券/幂等绑定）+ 券转赠（输码领取）+ 券面自定义（face_json 色值归一）。
# 自带临时库隔离。
python tests/member_v2_smoke.py

# 新增会员接口须在生产模式检查身份与支付边界；收据打印直接执行原处理函数。
python tests/security_membership_regression.py
node tests/receipt_smoke.cjs

# 2026-11-05 站内咨询对话 + 活动详情排版根治：
# 守住 access_token 归属闸门（无/错/跨 kind/老数据一律拒）、四端同一份时间线、
# 顾客追问→待回复红点重现、领队/后台回复→顾客未读，以及图注脱离 grid 窄列、
# 高亮块去装饰、多领队横滑/单领队专版、缓存版本号等前端静态护栏。自带临时库隔离。
python tests/inquiry_thread_smoke.py

# PEAKTRACE 销售结账单（2026-11-06 / #640）：守住「不许多付钱」的结算资格口径 ——
# 推送失败 / 未妥投 / 妥投却无发货时间（#625 串单指纹）/ 已退款 / 已冲销一律
# 不计入本期可结算；另验合计拆分、分组守恒、账单号稳定性与人民币大写。
# 自带临时库隔离，不需要 CLUBOS_DB_PATH。
python tests/pk_settlement_smoke.py

# 电商购物全链路 + 装备积分冲正固定发版门禁（2026-11-07 / BUG-001 + OBS-02/03/04）：
# 采购→入库→上架→结算→支付→履约→盘点→采购退回，加「退款/退货后积分自动增加与
# 自动扣减」五大不变量（I1 余额守恒 / I2 返回值↔流水 / I3 幂等 / I4 非负 / I5 欠账）。
# 同时守住 BUG-001（多抵扣流水全额返还）、售后金额同源口径、重复售后退款幂等 200、
# 俱乐部端只读可见装备退款，并自检本门禁未被摘除。自带临时库隔离，不需要 CLUBOS_DB_PATH。
python tests/ecommerce_gear_points_regression.py

# C 端 UX 修复护栏（2026-11-08 / BUG-CUX-001~007）：me.js 是 IIFE，模板字符串里的
# inline onclick 引用必须显式挂 window，否则用户点击静默抛 ReferenceError。
# 同时锁住活动订单出行语义 / 活动搜索 / 字段级校验 / 无封面占位 / 地址清空 / 版本 bump。
# 纯静态扫描，不 import app、不建库、不碰真库。
python tests/web_inline_handlers_guard.py

# ── 2026-11-14 · V9 营销回归覆盖盲区修复 ──────────────────────────────────────
# 营销引擎 22 例、发放闭环 15 例、真实成交链路 4 组 / 28 条断言此前都不在套件里，
# 于是「全量 PASS」并不能代表营销被回归过。三份均自带临时库隔离，不碰项目真库。
python tests/test_campaign_engine.py
python tests/test_campaign_gift_grants.py
python tests/test_campaign_checkout_e2e.py
# 第 2 批：平台活动越权 / PATCH 类型 / 时段与本地时区 / 设置中枢 probe / C 端营销明细（V4~V8）
python tests/test_marketing_p1_regression.py
# 三端导航静态护栏：断言已从「写死 10/13 个子页」改为「核心导航必须存在 + 视图容器齐全」，
# 与当前 24/23 个子页一致；顺带 node --check 全量 static/ux/*.js。
python tests/ux_smoke_v025.py

# ── 2026-11-14 · 第 3 批 V10/V11/V12 静态护栏 ────────────────────────────────
# P2-6 club 端 30+ 个 inline handler 的显式导出；P2-5 「改动文件清单 ↔ ?v=」自动比对
# （以 origin/main 基线为准，改码不 bump 会直接红）；弹层单例、字段联动、积分卡 CTA、
# 未接入类型灰显、sticky 创建条等形态断言。纯静态，不建库、不碰真库。
python tests/club_static_guard.py

# ── 2026-11-16 · PEAKTRACE 出站 sharecode 门禁 ────────────────────────────────
# 托管网关对 PEAKTRACE app 也启用了 sharecode 门禁：服务器出站不带 ?sharecode=
# 一律 403「链接不完整」页（与业务 token 鉴权无关）。此前 fetch_catalog 漏加码，
# 后台「测试连接」与商品同步全挂。用 MockTransport 锁住总目录/商品/分类/库存
# 四条出站 URL 都必须带码，不发起真实外网请求、不碰真库。
python tests/peaktrace_sharecode_gate_regression.py

# ── 2026-11-16 · 订单信息台 / 资料补全门禁 ────────────────────────────────────
# 执行端「资料待补」必须有 C 端补全入口和后台代客入口；历史订单详情要能点开；
# 经营数据下新增活动/营地两类订单列表，改价/退款/变更参加人全部留痕。
# 本脚本用全新临时库，覆盖 C 端 PATCH、后台 PATCH/POST、审计表、静态入口硬锁。
python tests/order_info_profile_regression.py

# ── 2026-12-03 · 营地改派 ↔ 用户订单日期快照 ────────────────────────────────
# 后台跨日期/跨营位改派必须同步回写 camp_order_items，否则用户「我的报名」仍是旧日期；
# 历史数据与旧调用分别由回填幂等回归 / 零副作用分支锁住。两份均自带临时库隔离。
python tests/camp_reassign_order_sync_smoke.py
python tests/camp_order_date_backfill_smoke.py

# ── 2026-12-05 · 活动宣传小程序码（可插拔：官方小程序码 / H5 降级） ─────────
# 每个活动生成宣传码，扫码直达活动详情并纳入宣传渠道 content_assets；
# 无微信凭证时降级本地二维码，配凭证后重新生成自动升级；幂等不重复调用微信接口。
python tests/activity_minicode_smoke.py

# ── 2026-12-08 · 券领取方式（后台发放/手动领取/自动弹窗） ───────────────────
# 俱乐部自建券的 claimChannel 派生 claim_mode、进 C 端可领取、owner_club_id 隔离、
# 领取成本归属俱乐部、限领幂等；自带临时库隔离，不碰项目真库。
python tests/coupon_claim_channel_smoke.py

# ── 2026-12-10 · 营地 AI 杂志式图文详情版式 ──────────────────────────────────
# AI 结构化版式（templateId / sections[].layout / mediaRefs）必须完整保留到 C 端，
# 不被手动富文本拍平覆盖；guide「场地导览」模板注册 / 配图配额 / 位置段用真实地址。
# 自带临时库隔离，不碰项目真库。
python tests/test_camp_magazine_layout.py
