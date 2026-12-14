PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS clubs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  plan TEXT NOT NULL DEFAULT 'pro',
  logo_url TEXT,
  slogan TEXT,
  contact_email TEXT NOT NULL DEFAULT '', -- 2026-11-03 官网申请必填邮箱：接收账户密码与使用说明
  biz_section_json TEXT,
  home_banners_json TEXT,
  home_template TEXT NOT NULL DEFAULT 'immersive', -- 2026-12-14 C 端首页模板：immersive=默认全屏，A/B/E/F/G=五款可选
  membership_purchase_enabled INTEGER NOT NULL DEFAULT 0, -- 2026-10-26 是否开通「购买会员」（0 关 / 1 开）
  referral_coupon_benefit_id INTEGER NOT NULL DEFAULT 0,  -- 2026-10-26 拉新：注册/邀请成功自动发放的活动券（0=未设定）
  insurance_coverage_wan REAL NOT NULL DEFAULT 0,  -- 2026-11-05 活动团期「保障」提示：专业户外运动保险保额（单位：万），俱乐部后台可配置（0=未配置）
  -- 2026-10-31 俱乐部级「新活动默认积分规则」：新建活动时显式继承这四个值。
  -- 没有它，每场新活动都会撞上 activities 表写死的默认值（全开 + 可抵 100%），
  -- 运营想全场收紧就得逐场改一遍。默认值与 activities 的历史行为保持一致，
  -- 存量俱乐部升级后表现不变，等于「以前默认什么，现在还是默认什么」。
  default_points_enabled INTEGER NOT NULL DEFAULT 1,
  default_earn_club_points INTEGER NOT NULL DEFAULT 1,
  default_accept_club_points INTEGER NOT NULL DEFAULT 1,
  default_club_points_max_discount_percent REAL NOT NULL DEFAULT 100,
  -- 2026-11-05 俱乐部级「活动积分现金换算比例」：X 积分 = ¥1。
  -- 0 = 跟随平台全局默认（platform_settings.club_points_redeem_rate，历史值 100）。
  -- 故意不写 100：否则存量库升级后会把平台曾经改过的全局比例悄悄顶掉，
  -- 破坏「存量行为零变化」。正数 = 俱乐部单独设定，覆盖平台默认。
  points_redeem_rate INTEGER NOT NULL DEFAULT 0,
  -- 2026-11-11 营地会员权益开关：营地「房间/营位、租用装备、小站商品」是否沿用原活动会员体系。
  -- 存 JSON，缺省视为全开（memberDiscountEnabled/pointsEnabled/voucherEnabled/earnPointsEnabled）。
  camp_benefits_json TEXT,
  -- 2026-11-11 #826：营地分区与图标配置（后台自定义 C 端分区宫格的小图标与名称）。
  -- 数组，每项 {key,name,target,icon,emoji,visible,order}；为空则用后端默认分区。
  camp_zones_json TEXT,
  -- #833 腾讯地图 Key（营地老板在设置里自填，用于地图选点）
  map_key TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ── 俱乐部小程序资产管理（2026-10-26）───────────────────────────────────────
-- 每个租用 ClubOS 的俱乐部都有（或将有）自己的微信小程序；认证信息、授权
-- 状态、体验者等在此登记。与微信开放平台的真实对接（授权托管、代码上传、
-- 版本发布）是后续版本；当前是「线下登记 + 后台管理」的台账模型。
CREATE TABLE IF NOT EXISTS club_miniprogram (
  club_id INTEGER PRIMARY KEY,
  appid TEXT,
  app_name TEXT,
  app_intro TEXT,
  avatar_url TEXT,
  qrcode_url TEXT,
  subject_type TEXT,
  subject_name TEXT,
  service_categories_json TEXT,
  realname_status TEXT,
  qualification_status TEXT,
  annual_review_at TEXT,
  pay_brand_name TEXT,
  pay_brand_id TEXT,
  current_version TEXT,
  privacy_status TEXT,
  geo_permission TEXT,
  record_status TEXT,
  release_status TEXT,
  authorized INTEGER NOT NULL DEFAULT 0,
  testers_json TEXT,
  updated_at TEXT
);

-- 小程序管理助手 · 角色管理（权限点清单见 app.py MP_PERMS）
-- 角色即「权限模版」：门店权限 + 页面权限（8 模块 × 查看/编辑）可复用。
CREATE TABLE IF NOT EXISTS club_mp_roles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  perms_json TEXT NOT NULL DEFAULT '[]',
  remark TEXT,
  system INTEGER NOT NULL DEFAULT 0,
  store_scope TEXT NOT NULL DEFAULT 'this_club',
  store_detail TEXT,
  page_perms_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 小程序管理助手 · 员工管理（绑定台账；员工登录体系后续接入）
-- 登录账号/密码（哈希）/账号来源：台账先行，登录体系后续接入。
-- 门店权限/页面权限：缺省继承所绑角色（store_scope/page_perms_json 为 NULL/空 = 继承）。
CREATE TABLE IF NOT EXISTS club_mp_staff (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  wxid TEXT,
  phone TEXT,
  avatar_url TEXT,
  role_id INTEGER,
  login_account TEXT,
  password TEXT,
  account_source TEXT NOT NULL DEFAULT 'manual',
  store_scope TEXT,
  store_detail TEXT,
  page_perms_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'active',
  bound_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
-- idx_mp_staff_login 唯一索引不在这里建：旧库已有旧结构的 club_mp_staff（缺 login_account），
-- executescript 在这里建索引会报「no such column」。补列 + 建索引统一走 db._run_compat_migrations。

-- 小程序标准设置（基础 / 转发 / 支付三组，JSON 归一存取）
CREATE TABLE IF NOT EXISTS club_mp_settings (
  club_id INTEGER PRIMARY KEY,
  settings_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS ai_credit_accounts (
  club_id INTEGER PRIMARY KEY,
  balance INTEGER NOT NULL DEFAULT 0,
  monthly_quota INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (club_id) REFERENCES clubs(id)
);

CREATE TABLE IF NOT EXISTS ai_credit_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  type TEXT NOT NULL,
  amount INTEGER NOT NULL,
  source_type TEXT,
  source_id TEXT,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (club_id) REFERENCES clubs(id)
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  phone TEXT,
  city TEXT,
  platform_member INTEGER NOT NULL DEFAULT 0,            -- 注册任一俱乐部会员后自动置 1（总平台会员）
  platform_member_since TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS club_members (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  level TEXT NOT NULL DEFAULT '普通会员',
  club_points_balance INTEGER NOT NULL DEFAULT 0,
  current_tier_id INTEGER,
  lifetime_activity_spend REAL NOT NULL DEFAULT 0,
  activity_count INTEGER NOT NULL DEFAULT 0,
  tier_updated_at TEXT,
  referred_by INTEGER,                         -- 2026-10-26 拉新：邀请人 user_id
  invite_code TEXT,                            -- 2026-10-26 拉新：本会员专属邀请码（惰性生成，全库唯一）
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(club_id, user_id),
  FOREIGN KEY (club_id) REFERENCES clubs(id),
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS club_point_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  type TEXT NOT NULL,
  amount INTEGER NOT NULL,
  source_type TEXT,
  source_id TEXT,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS gear_point_accounts (
  user_id INTEGER PRIMARY KEY,
  balance INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS gear_point_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  type TEXT NOT NULL,
  amount INTEGER NOT NULL,
  source_type TEXT,
  source_id TEXT,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS activities (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  event_date TEXT,
  location TEXT,
  price REAL NOT NULL DEFAULT 0,
  capacity INTEGER NOT NULL DEFAULT 0,
  points_enabled INTEGER NOT NULL DEFAULT 1,
  earn_club_points INTEGER NOT NULL DEFAULT 1,
  accept_club_points INTEGER NOT NULL DEFAULT 1,
  club_points_max_discount_percent REAL NOT NULL DEFAULT 100,
  accept_gear_points INTEGER NOT NULL DEFAULT 1,
  gear_points_max_discount_amount REAL,
  -- 2026-10-26 会员活动折扣：该活动是否参与「会员等级折扣」（前提条件，等级里还要配了折扣才生效）。
  -- 2026-11-03 起默认开启：会员等级折扣是会员卡的核心权益，购买会员卡即应对全部活动生效；
  -- 之前默认 0 且后台无开关，导致会员 9 折永远不生效。需要单独排除某场活动时再置 0（保留为可关闭的 opt-out）。
  member_discount_enabled INTEGER NOT NULL DEFAULT 1,
  -- 2026-12-02 活动级「是否接受优惠券」：利润薄的活动可关闭，顾客不可选券。
  -- 默认 1 保持存量活动行为；opt-out 才置 0。
  accept_voucher INTEGER NOT NULL DEFAULT 1,
  club_points_earn_rate_override REAL,
  refund_enabled INTEGER NOT NULL DEFAULT 1,
  refund_policy_json TEXT,
  participant_form_policy_json TEXT,
  cover TEXT,
  activity_master_json TEXT NOT NULL,
  detail_json TEXT NOT NULL,
  source_json TEXT,
  detail_version_id INTEGER,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (club_id) REFERENCES clubs(id)
);

-- 活动详情的版本历史：每次 AI 生成 / 重新生成都留一份不可变快照，
-- detail_version_id 指向当前生效的那一版，因此「恢复上一版」只是换指针，不调用 AI、不扣 Credits。
CREATE TABLE IF NOT EXISTS activity_detail_versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  activity_id INTEGER NOT NULL,
  version_no INTEGER NOT NULL,
  origin TEXT NOT NULL DEFAULT 'ai-generate',
  direction TEXT,
  facts_refreshed INTEGER NOT NULL DEFAULT 0,
  narrative TEXT,
  outline TEXT,
  detail_json TEXT NOT NULL,
  master_json TEXT,
  credits_charged INTEGER NOT NULL DEFAULT 0,
  gateway_mode TEXT,
  gateway_model TEXT,
  status TEXT NOT NULL DEFAULT 'ready',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (activity_id) REFERENCES activities(id)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_activity_detail_versions_no ON activity_detail_versions(activity_id,version_no);
-- 一场活动同时只允许有一版在生成中：并发再次触发换一版会插入失败而不是各扣一次 AI Credits。
CREATE UNIQUE INDEX IF NOT EXISTS idx_activity_detail_pending ON activity_detail_versions(activity_id) WHERE status='pending';

CREATE TABLE IF NOT EXISTS content_assets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  activity_id INTEGER,
  channel TEXT NOT NULL,
  title TEXT,
  body_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (activity_id) REFERENCES activities(id)
);

CREATE TABLE IF NOT EXISTS registrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  activity_id INTEGER NOT NULL,
  occurrence_id INTEGER,
  -- 2026-11-27 自定义活动套餐：下单时锁定所属套餐，历史报名为 NULL（兼容旧数据）。
  package_id INTEGER,
  club_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'paid',
  original_amount REAL NOT NULL DEFAULT 0,
  club_point_discount REAL NOT NULL DEFAULT 0,
  platform_point_subsidy REAL NOT NULL DEFAULT 0,
  club_benefit_discount REAL NOT NULL DEFAULT 0,
  platform_benefit_subsidy REAL NOT NULL DEFAULT 0,
  benefit_redemption_ids_json TEXT NOT NULL DEFAULT '[]',
  amount REAL NOT NULL DEFAULT 0,
  commerce_order_id TEXT,
  booking_ref TEXT,
  points_policy_snapshot_json TEXT,
  payment_status TEXT NOT NULL DEFAULT 'succeeded',
  refund_status TEXT NOT NULL DEFAULT 'none',
  refund_request_id TEXT,
  refund_cash_amount REAL NOT NULL DEFAULT 0,
  refund_percent REAL,
  retained_cash_amount REAL NOT NULL DEFAULT 0,
  refund_policy_snapshot_json TEXT,
  refunded_at TEXT,
  participant_count INTEGER NOT NULL DEFAULT 1,
  participant_policy_snapshot_json TEXT,
  partial_refund_cash_total REAL NOT NULL DEFAULT 0,
  partial_refund_retained_cash_total REAL NOT NULL DEFAULT 0,
  partial_refund_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (activity_id) REFERENCES activities(id),
  FOREIGN KEY (occurrence_id) REFERENCES activity_occurrences(id),
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS registration_participants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  registration_id INTEGER NOT NULL,
  activity_id INTEGER NOT NULL,
  occurrence_id INTEGER NOT NULL,
  club_id INTEGER NOT NULL,
  payer_user_id INTEGER NOT NULL,
  linked_user_id INTEGER,
  name TEXT NOT NULL,
  phone TEXT,
  relation_to_payer TEXT,
  id_type TEXT,
  id_number TEXT,
  emergency_contact_name TEXT,
  emergency_contact_phone TEXT,
  notes TEXT,
  form_status TEXT NOT NULL DEFAULT 'incomplete',
  insurance_status TEXT NOT NULL DEFAULT 'pending',
  insurance_provider TEXT,
  insurance_policy_no TEXT,
  insured_at TEXT,
  effective_at TEXT,
  expire_at TEXT,
  premium_amount REAL NOT NULL DEFAULT 0,
  premium_refunded REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  refund_status TEXT NOT NULL DEFAULT 'none',
  refund_request_id TEXT,
  refunded_at TEXT,
  replacement_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (registration_id) REFERENCES registrations(id),
  FOREIGN KEY (activity_id) REFERENCES activities(id),
  FOREIGN KEY (occurrence_id) REFERENCES activity_occurrences(id),
  FOREIGN KEY (payer_user_id) REFERENCES users(id),
  FOREIGN KEY (linked_user_id) REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_participants_registration ON registration_participants(registration_id);

CREATE TABLE IF NOT EXISTS insurance_jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  participant_id INTEGER NOT NULL,
  registration_id INTEGER NOT NULL,
  occurrence_id INTEGER NOT NULL,
  action TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'processing',
  effective_at TEXT,
  expire_at TEXT,
  premium_amount REAL NOT NULL DEFAULT 0,
  provider TEXT,
  policy_no TEXT,
  error TEXT,
  provider_payload_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (participant_id) REFERENCES registration_participants(id)
);
CREATE INDEX IF NOT EXISTS idx_insurance_jobs_participant ON insurance_jobs(participant_id, action, status);
CREATE INDEX IF NOT EXISTS idx_insurance_jobs_registration ON insurance_jobs(registration_id, action, status);
CREATE INDEX IF NOT EXISTS idx_participants_occurrence ON registration_participants(occurrence_id,status);
CREATE INDEX IF NOT EXISTS idx_participants_club ON registration_participants(club_id,status);

CREATE TABLE IF NOT EXISTS participant_financial_allocations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  registration_id INTEGER NOT NULL,
  participant_id INTEGER NOT NULL UNIQUE,
  original_amount REAL NOT NULL DEFAULT 0,
  cash_paid REAL NOT NULL DEFAULT 0,
  club_points_used INTEGER NOT NULL DEFAULT 0,
  club_point_discount REAL NOT NULL DEFAULT 0,
  gear_points_used INTEGER NOT NULL DEFAULT 0,
  platform_point_subsidy REAL NOT NULL DEFAULT 0,
  club_benefit_discount REAL NOT NULL DEFAULT 0,
  platform_benefit_subsidy REAL NOT NULL DEFAULT 0,
  club_points_earned INTEGER NOT NULL DEFAULT 0,
  refund_cash_amount REAL NOT NULL DEFAULT 0,
  retained_cash_amount REAL NOT NULL DEFAULT 0,
  refunded_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(registration_id) REFERENCES registrations(id),
  FOREIGN KEY(participant_id) REFERENCES registration_participants(id)
);
CREATE INDEX IF NOT EXISTS idx_participant_alloc_registration ON participant_financial_allocations(registration_id);

CREATE TABLE IF NOT EXISTS participant_change_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  participant_id INTEGER NOT NULL,
  registration_id INTEGER NOT NULL,
  action TEXT NOT NULL,
  before_json TEXT,
  after_json TEXT,
  actor_type TEXT,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (participant_id) REFERENCES registration_participants(id),
  FOREIGN KEY (registration_id) REFERENCES registrations(id)
);
CREATE INDEX IF NOT EXISTS idx_participant_changes_registration ON participant_change_logs(registration_id,created_at DESC);

CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  sku TEXT NOT NULL UNIQUE,
  price REAL NOT NULL,
  stock INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  image_url TEXT,
  description TEXT,
  category TEXT,
  commission_rate REAL NOT NULL DEFAULT 0.08,
  warehouse TEXT,
  average_cost REAL NOT NULL DEFAULT 0,
  last_purchase_cost REAL NOT NULL DEFAULT 0,
  last_inbound_at TEXT,
  reorder_point INTEGER NOT NULL DEFAULT 5,
  cover_url TEXT,
  catalog_view TEXT,                                     -- PEAKTRACE 头图裁切区 [srcW,srcH,cx,cy,cw,ch]（JSON 数组字符串，可空）
  brand_id INTEGER,
  category_id INTEGER,
  gender TEXT NOT NULL DEFAULT 'unisex',
  season TEXT,
  series TEXT,
  material TEXT,
  -- 进销存 V1（2026-10-31）：来源与库存/履约模式，外部品牌扩展地基（不写死 PEAKTRACE）
  source TEXT NOT NULL DEFAULT 'platform_self',        -- platform_self / external_api
  inventory_mode TEXT NOT NULL DEFAULT 'platform_owned', -- platform_owned / external_api
  fulfillment_mode TEXT NOT NULL DEFAULT 'platform_warehouse', -- platform_warehouse / supplier_fulfillment
  owner_id INTEGER,                                      -- 商品负责人
  is_featured INTEGER NOT NULL DEFAULT 0,                -- 主推款：仅这些商品进 C 端「本季新品」大图广告位
  commerce_product_id TEXT,
  commerce_variant_id TEXT,
  commerce_inventory_item_id TEXT,
  commerce_sync_status TEXT NOT NULL DEFAULT 'local',
  commerce_sync_error TEXT,
  last_commerce_sync_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS gear_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  source_club_id INTEGER NOT NULL,
  total REAL NOT NULL,
  cash_paid REAL NOT NULL DEFAULT 0,
  platform_point_subsidy REAL NOT NULL DEFAULT 0,
  -- 2026-12-02 装备结算明细：成交时实际用掉的装备积分与「几分抵 ¥1」快照。
  -- 只记快照不重算：总平台日后改比例不能改写历史订单的账。
  gear_points_used INTEGER NOT NULL DEFAULT 0,
  gear_point_rate INTEGER NOT NULL DEFAULT 100,
  platform_benefit_subsidy REAL NOT NULL DEFAULT 0,
  benefit_redemption_ids_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'paid',
  tracking_no TEXT,
  carrier TEXT,
  club_commission REAL NOT NULL DEFAULT 0,
  after_sales_status TEXT,
  refunded_at TEXT,
  refunded_cash_total REAL NOT NULL DEFAULT 0,
  refunded_goods_total REAL NOT NULL DEFAULT 0,
  commerce_order_id TEXT,
  commerce_cart_id TEXT,
  commerce_fulfillment_id TEXT,
  commerce_sync_status TEXT NOT NULL DEFAULT 'local',
  commerce_sync_error TEXT,
  shipped_at TEXT,
  delivered_at TEXT,
  payment_status TEXT NOT NULL DEFAULT 'succeeded',
  refund_status TEXT NOT NULL DEFAULT 'none',
  refund_request_id TEXT,
  shipping_cost REAL NOT NULL DEFAULT 0,
  packaging_cost REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (source_club_id) REFERENCES clubs(id)
);

CREATE TABLE IF NOT EXISTS gear_order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL,
  product_id INTEGER NOT NULL,
  quantity INTEGER NOT NULL,
  unit_price REAL NOT NULL,
  unit_cost_snapshot REAL NOT NULL DEFAULT 0,
  -- 成交时的佣金率快照（2026-10-24）。佣金率是「总平台按俱乐部设定」的，
  -- 会随谈判结果变动；退款冲回必须用成交当时的费率，不能重读商品当前费率，
  -- 否则平台改一次费率，历史订单的退款冲回金额就会漂移。
  commission_rate_snapshot REAL NOT NULL DEFAULT 0,
  variant_id INTEGER,            -- 下单时选定的规格
  variant_name TEXT,
  sku_id INTEGER,                -- 规格 ID（混合订单分流预埋，V1 全默认自营）
  supplier_id INTEGER,
  inventory_mode TEXT NOT NULL DEFAULT 'platform_owned',
  fulfillment_mode TEXT NOT NULL DEFAULT 'platform_warehouse',
  warehouse_id INTEGER,
  FOREIGN KEY (order_id) REFERENCES gear_orders(id),
  FOREIGN KEY (product_id) REFERENCES products(id)
);



-- v0.18 Gear after-sales / return / exchange
CREATE TABLE IF NOT EXISTS after_sales_cases (
  id TEXT PRIMARY KEY,
  order_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  source_club_id INTEGER NOT NULL,
  case_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_review',
  reason TEXT,
  evidence_json TEXT NOT NULL DEFAULT '[]',
  note TEXT,
  decision_note TEXT,
  requested_goods_amount REAL NOT NULL DEFAULT 0,
  requested_refund_amount REAL NOT NULL DEFAULT 0,
  approved_refund_amount REAL NOT NULL DEFAULT 0,
  refund_request_id TEXT,
  reviewed_by TEXT,
  reviewed_at TEXT,
  return_carrier TEXT,
  return_tracking_no TEXT,
  returned_at TEXT,
  received_at TEXT,
  exchange_carrier TEXT,
  exchange_tracking_no TEXT,
  exchange_shipped_at TEXT,
  completed_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(order_id) REFERENCES gear_orders(id),
  FOREIGN KEY(user_id) REFERENCES users(id),
  FOREIGN KEY(source_club_id) REFERENCES clubs(id)
);
CREATE INDEX IF NOT EXISTS idx_after_sales_order ON after_sales_cases(order_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_after_sales_user ON after_sales_cases(user_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_after_sales_status ON after_sales_cases(status,created_at DESC);

CREATE TABLE IF NOT EXISTS after_sales_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id TEXT NOT NULL,
  order_item_id INTEGER NOT NULL,
  quantity INTEGER NOT NULL,
  requested_amount REAL NOT NULL DEFAULT 0,
  restocked INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(case_id) REFERENCES after_sales_cases(id),
  FOREIGN KEY(order_item_id) REFERENCES gear_order_items(id)
);
CREATE INDEX IF NOT EXISTS idx_after_sales_items_case ON after_sales_items(case_id);

-- 总平台按俱乐部单独设定的佣金率（2026-10-24）。
-- 商品级 commission_rate 仍是「默认佣金率」；这里存的是「该俱乐部的谈判结果」，
-- 优先级更高。rate 为 0 且 enabled=1 视为未设定 → 回落到商品默认费率。
CREATE TABLE IF NOT EXISTS club_commission_rates (
  club_id INTEGER PRIMARY KEY,
  rate REAL NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  note TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(club_id) REFERENCES clubs(id)
);

CREATE TABLE IF NOT EXISTS commission_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  order_id INTEGER NOT NULL,
  amount REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  ledger_type TEXT NOT NULL DEFAULT 'earn',
  note TEXT,
  frozen_at TEXT,
  available_at TEXT,
  settlement_id TEXT,
  settled_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_commission_ledger_club_status ON commission_ledger(club_id,status,created_at);
CREATE INDEX IF NOT EXISTS idx_commission_ledger_order ON commission_ledger(order_id,ledger_type);

CREATE TABLE IF NOT EXISTS commission_settlements (
  id TEXT PRIMARY KEY,
  club_id INTEGER NOT NULL,
  gross_amount REAL NOT NULL DEFAULT 0,
  deduction_amount REAL NOT NULL DEFAULT 0,
  net_amount REAL NOT NULL DEFAULT 0,
  entry_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'paid',
  payment_ref TEXT NOT NULL UNIQUE,
  note TEXT,
  created_by TEXT NOT NULL DEFAULT 'platform',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  paid_at TEXT,
  FOREIGN KEY (club_id) REFERENCES clubs(id)
);
CREATE INDEX IF NOT EXISTS idx_commission_settlements_club ON commission_settlements(club_id,created_at DESC);

-- 俱乐部佣金结算账户（2026-10-22 用户反馈「结算佣金需要提供法人卡或对公账户」）：
-- 一个俱乐部一条 active 账户（club_id UNIQUE），可修改不可删——打款凭据要留痕。
-- 法人卡(legal)：holder=法人姓名、card_no=借记卡号；对公(corporate)：holder=单位名称、card_no=对公账号。
CREATE TABLE IF NOT EXISTS club_settlement_accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL UNIQUE,
  account_type TEXT NOT NULL DEFAULT 'legal',
  holder TEXT NOT NULL,
  legal_name TEXT NOT NULL,
  legal_id_no TEXT NOT NULL,
  bank_name TEXT NOT NULL,
  bank_branch TEXT,
  card_no TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  note TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (club_id) REFERENCES clubs(id)
);

CREATE TABLE IF NOT EXISTS platform_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_usage_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  task_type TEXT NOT NULL,
  request_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  status TEXT NOT NULL,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  provider_cost REAL NOT NULL DEFAULT 0,
  credits_charged INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (club_id) REFERENCES clubs(id)
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_club_created ON ai_usage_records(club_id, created_at DESC);

-- 2026-11-27 自定义活动套餐 / 项目：一场活动可设 A/B/C 多个套餐，
-- 每个套餐各有自己的团期与价格。package_id 为空的团期视为「通用团期」，
-- 老活动全部落在这类，C 端体验与改造前完全一致。
CREATE TABLE IF NOT EXISTS activity_packages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  activity_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  note TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_default INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(activity_id) REFERENCES activities(id),
  FOREIGN KEY(club_id) REFERENCES clubs(id)
);
CREATE INDEX IF NOT EXISTS idx_activity_packages_activity ON activity_packages(activity_id,sort_order,id);

CREATE TABLE IF NOT EXISTS activity_occurrences (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  activity_id INTEGER NOT NULL,
  club_id INTEGER NOT NULL,
  start_at TEXT NOT NULL,
  end_at TEXT,
  price REAL NOT NULL DEFAULT 0,
  capacity INTEGER NOT NULL DEFAULT 0,
  sold INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'open',
  label TEXT,
  -- 归属套餐；NULL = 通用团期（旧数据与「不启用套餐」的活动都走这条）
  package_id INTEGER,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(activity_id) REFERENCES activities(id),
  FOREIGN KEY(club_id) REFERENCES clubs(id)
);

CREATE TABLE IF NOT EXISTS point_redemptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  club_id INTEGER,
  order_kind TEXT NOT NULL,
  order_id INTEGER,
  point_type TEXT NOT NULL,
  points_used INTEGER NOT NULL,
  cash_value REAL NOT NULL DEFAULT 0,
  funding_owner TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);


CREATE TABLE IF NOT EXISTS point_adjustment_debt (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  club_id INTEGER,
  point_type TEXT NOT NULL,
  amount INTEGER NOT NULL,
  source_type TEXT,
  source_id TEXT,
  note TEXT,
  resolved INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS checkout_intents (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  club_id INTEGER,
  status TEXT NOT NULL DEFAULT 'pending_payment',
  original_amount REAL NOT NULL DEFAULT 0,
  cash_amount REAL NOT NULL DEFAULT 0,
  club_points_reserved INTEGER NOT NULL DEFAULT 0,
  gear_points_reserved INTEGER NOT NULL DEFAULT 0,
  club_point_discount REAL NOT NULL DEFAULT 0,
  platform_point_subsidy REAL NOT NULL DEFAULT 0,
  club_benefit_discount REAL NOT NULL DEFAULT 0,
  platform_benefit_subsidy REAL NOT NULL DEFAULT 0,
  member_discount REAL NOT NULL DEFAULT 0,      -- 2026-10-26 会员等级活动折扣立减金额（快照）
  member_discount_rate REAL NOT NULL DEFAULT 0, -- 成交当时折扣率（90=9折，0=未享折扣）
  benefit_redemption_ids_json TEXT NOT NULL DEFAULT '[]',
  commerce_cart_id TEXT,
  commerce_order_id TEXT,
  result_id TEXT,
  payload_json TEXT NOT NULL DEFAULT '{}',
  points_policy_snapshot_json TEXT,
  participant_count INTEGER NOT NULL DEFAULT 1,
  participant_policy_snapshot_json TEXT,
  payment_status TEXT NOT NULL DEFAULT 'pending',
  refund_status TEXT NOT NULL DEFAULT 'none',
  paid_at TEXT,
  cancelled_at TEXT,
  refunded_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_checkout_status_created ON checkout_intents(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_checkout_user ON checkout_intents(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS point_holds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  intent_id TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  club_id INTEGER,
  point_type TEXT NOT NULL,
  points INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'held',
  funding_owner TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(intent_id) REFERENCES checkout_intents(id)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_point_hold_unique ON point_holds(intent_id,point_type);

CREATE TABLE IF NOT EXISTS commerce_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_key TEXT NOT NULL UNIQUE,
  provider TEXT NOT NULL,
  event_type TEXT NOT NULL,
  checkout_intent_id TEXT,
  commerce_order_id TEXT,
  payload_json TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- v0.8 Club membership + member benefit center
CREATE TABLE IF NOT EXISTS club_member_tiers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  rank INTEGER NOT NULL DEFAULT 0,
  min_activity_spend REAL NOT NULL DEFAULT 0,
  min_activity_count INTEGER NOT NULL DEFAULT 0,
  qualification_mode TEXT NOT NULL DEFAULT 'ANY',
  benefits_json TEXT NOT NULL DEFAULT '[]',
  -- ★ 已弃用（2026-10-23）：装备折扣改由 ai_credit_plans.gear_discount（俱乐部订阅套餐）决定，
  --   会员等级不再参与。列仅为兼容保留，不再读写。
  gear_discount REAL,
  -- ↓ 2026-10-26 会员开通方式：CONDITION=条件开通（达到消费/次数自动升级）
  --   PURCHASE=购买开通（俱乐部自定义会员卡价格与有效期，用户付费购买）
  access_mode TEXT NOT NULL DEFAULT 'CONDITION',
  price REAL NOT NULL DEFAULT 0,               -- 购买型会员卡售价（¥），条件型恒 0
  valid_months INTEGER NOT NULL DEFAULT 12,    -- 购买型会员卡有效期（月）
  activity_discount_percent REAL NOT NULL DEFAULT 0, -- 2026-10-26 活动报名折扣（90=9折；0=该等级不折扣；活动还需开启参与开关）
  -- 2026-11-05 会员等级专属「活动积分现金换算比例」：X 积分 = ¥1。
  -- 0 = 跟随俱乐部生效值；正数 = 该等级专属（例：普通 100 / 高级 50 / 顶级 20）。
  -- 只影响「俱乐部活动积分」在报名时的抵扣换算；装备积分由总平台出钱，不在此列。
  points_redeem_rate INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(club_id,name),
  FOREIGN KEY(club_id) REFERENCES clubs(id)
);
CREATE INDEX IF NOT EXISTS idx_member_tiers_club_rank ON club_member_tiers(club_id,rank);

CREATE TABLE IF NOT EXISTS member_benefits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_type TEXT NOT NULL,
  owner_club_id INTEGER,
  target_club_id INTEGER,
  title TEXT NOT NULL,
  description TEXT,
  benefit_type TEXT NOT NULL DEFAULT 'gift',
  points_type TEXT NOT NULL,
  points_cost INTEGER NOT NULL DEFAULT 0,
  cash_value REAL NOT NULL DEFAULT 0,
  stock INTEGER,
  status TEXT NOT NULL DEFAULT 'active',
  rules_json TEXT NOT NULL DEFAULT '{}',
  -- ↓ 2026-10-24 优惠券体系：形态、门槛、有效期、投放范围、券图、领取方式
  mode TEXT NOT NULL DEFAULT 'fixed',          -- fixed=直接抵 / threshold=满多少减多少 / discount=折扣券（2026-10-26）
  discount_percent REAL NOT NULL DEFAULT 0,    -- 折扣券折后百分比：90 = 9折（只收 1~99，仅 activity_coupon）
  threshold_amount REAL NOT NULL DEFAULT 0,    -- 满减门槛，0 = 无门槛（后台自由设定的抵扣基数）
  image_key TEXT NOT NULL DEFAULT 'sunrise',   -- 通用券图模板 key（内置若干款，不做上传）
  valid_from TEXT,                             -- 生效时间
  valid_to TEXT,                               -- 失效时间
  claim_mode TEXT NOT NULL DEFAULT 'grant',    -- grant=后台发放 / claim=用户自己领
  target_type TEXT NOT NULL DEFAULT 'all_clubs', -- all_clubs/all_users/club/city
  target_city TEXT,                            -- target_type='city' 时的投放城市
  per_user_limit INTEGER NOT NULL DEFAULT 1,   -- 每人可领上限
  claimed_count INTEGER NOT NULL DEFAULT 0,     -- 已发放/已领取张数
  share_enabled INTEGER NOT NULL DEFAULT 1,    -- 是否允许分享给他人
  face_json TEXT,                              -- 2026-10-26 券面自定义：{"c1","c2","ink"} 覆盖模板渐变色（null=用模板色）
  -- ↓ 与 db.py::_run_compat_migrations 一一对应（新库直接建全，旧库靠幂等补列）
  applies_to TEXT NOT NULL DEFAULT 'activity', -- #795 适用大类 all/activity/camp/product/category
  store_scope TEXT NOT NULL DEFAULT 'this_club', -- #856 历史字段，#860 起停用（餐饮语义）
  dining_modes TEXT,                          -- #856 历史字段，#860 起停用（餐饮语义）
  wechat_delivery INTEGER NOT NULL DEFAULT 0, -- #856 历史字段，#860 起停用
  discount_coupon_type TEXT NOT NULL DEFAULT 'single',
  max_discount_amount REAL,
  threshold_scope TEXT NOT NULL DEFAULT 'all', -- #856 历史字段，#860 起停用
  deduction_scope TEXT NOT NULL DEFAULT 'all', -- #856 历史字段，#860 起停用
  redeemable_product_type TEXT NOT NULL DEFAULT 'all', -- #856 历史字段，#860 起停用
  selected_product TEXT,                      -- #856 历史字段，#860 起停用
  -- ↓ #860 券体系重构：真实适用范围 / 多营地 / 效期 / 领用限制
  scope_ref_kind TEXT NOT NULL DEFAULT '',    -- activity/camp/pitch/product/category，空=不限具体对象
  scope_ref_id INTEGER,                       -- 指定对象的真实 ID（来自下拉，不是手填文本）
  camp_scope TEXT NOT NULL DEFAULT 'all',     -- all=全部营地 / specified=仅指定营地
  camp_scope_ids TEXT,                        -- JSON 数组，camp_scope=specified 时生效
  validity_type TEXT NOT NULL DEFAULT 'fixed',-- fixed=固定有效期 / relative=领券后 N 天内可用
  valid_days INTEGER NOT NULL DEFAULT 0,      -- validity_type=relative 时的天数
  claim_audience TEXT NOT NULL DEFAULT 'all', -- all/member/non_member/new_user
  per_user_daily_limit INTEGER NOT NULL DEFAULT 0, -- 0=不限
  new_user_only INTEGER NOT NULL DEFAULT 0,   -- 1=仅限从未下过单的新用户
  claim_channel TEXT NOT NULL DEFAULT 'grant',-- 领取方式：grant=后台发放/manual=主动领取/auto_popup=打开小程序自动弹窗
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(owner_club_id) REFERENCES clubs(id),
  FOREIGN KEY(target_club_id) REFERENCES clubs(id)
);
CREATE INDEX IF NOT EXISTS idx_member_benefits_scope ON member_benefits(status,owner_type,target_club_id);

CREATE TABLE IF NOT EXISTS benefit_redemptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  benefit_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  display_club_id INTEGER,
  point_type TEXT NOT NULL,
  points_spent INTEGER NOT NULL,
  funding_owner TEXT NOT NULL,
  cash_value REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'issued',
  voucher_code TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  used_at TEXT,
  held_checkout_id TEXT,
  used_order_kind TEXT,
  used_order_id TEXT,
  gift_note TEXT,                              -- 与 db.py 补列一致（发放说明）
  issued_valid_from TEXT,                      -- #860 领券后 N 天券：本张券的实际生效日
  issued_valid_to TEXT,                        -- #860 领券后 N 天券：本张券的实际失效日
  UNIQUE(voucher_code),
  FOREIGN KEY(benefit_id) REFERENCES member_benefits(id),
  FOREIGN KEY(user_id) REFERENCES users(id),
  FOREIGN KEY(display_club_id) REFERENCES clubs(id)
);
CREATE INDEX IF NOT EXISTS idx_benefit_redemptions_user ON benefit_redemptions(user_id,display_club_id,created_at DESC);

-- 2026-10-26 会员购买订单：用户付费购买俱乐部会员卡（前提：俱乐部开通了购买会员）
CREATE TABLE IF NOT EXISTS member_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  tier_id INTEGER NOT NULL,
  tier_name TEXT NOT NULL,
  amount REAL NOT NULL DEFAULT 0,              -- 成交价快照（¥）
  months INTEGER NOT NULL DEFAULT 12,          -- 有效期快照（月）
  status TEXT NOT NULL DEFAULT 'paid',
  valid_from TEXT NOT NULL,
  valid_to TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(club_id) REFERENCES clubs(id),
  FOREIGN KEY(user_id) REFERENCES users(id),
  FOREIGN KEY(tier_id) REFERENCES club_member_tiers(id)
);
CREATE INDEX IF NOT EXISTS idx_member_orders_club_user ON member_orders(club_id,user_id,created_at DESC);

-- 2026-10-26 消费送券规则：单笔活动消费满 threshold_amount 自动赠送某张券。
-- 只能关联本俱乐部的活动券（满减/折扣/直抵），且该券必须已有库存才能被赠送。
CREATE TABLE IF NOT EXISTS coupon_gift_rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  threshold_amount REAL NOT NULL,
  benefit_id INTEGER NOT NULL,
  per_user_limit INTEGER NOT NULL DEFAULT 1,   -- 每位用户最多被赠送次数
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(club_id) REFERENCES clubs(id),
  FOREIGN KEY(benefit_id) REFERENCES member_benefits(id)
);

-- 2026-10-26 升级赠券：会员达到设定等级时自动赠送一张券。每个等级绑一张券；tier_gift_log
-- 以 (user_id, tier_id) 唯一防重 —— 读触发的 refresh_all 高频重算也不会重复发。
CREATE TABLE IF NOT EXISTS tier_gift_rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  tier_id INTEGER NOT NULL,
  benefit_id INTEGER NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(club_id) REFERENCES clubs(id),
  FOREIGN KEY(tier_id) REFERENCES club_member_tiers(id),
  FOREIGN KEY(benefit_id) REFERENCES member_benefits(id)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_tier_gift_rules_tier ON tier_gift_rules(club_id,tier_id);

CREATE TABLE IF NOT EXISTS tier_gift_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  tier_id INTEGER NOT NULL,
  benefit_id INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(club_id) REFERENCES clubs(id),
  FOREIGN KEY(user_id) REFERENCES users(id)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_tier_gift_log_unique ON tier_gift_log(user_id,tier_id);

-- 2026-10-27 升级奖励 v2：老表 benefit_id NOT NULL 装不下「纯积分奖励」，
-- 新表允许券可空 + points_award，一个等级可「送券 + 送积分」任意组合。
CREATE TABLE IF NOT EXISTS tier_reward_rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  tier_id INTEGER NOT NULL,
  benefit_id INTEGER,                              -- 送券，可空（纯积分奖励时为空）
  points_award INTEGER NOT NULL DEFAULT 0,         -- 送活动积分
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(club_id) REFERENCES clubs(id),
  FOREIGN KEY(tier_id) REFERENCES club_member_tiers(id),
  FOREIGN KEY(benefit_id) REFERENCES member_benefits(id)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_tier_reward_rules_tier ON tier_reward_rules(club_id,tier_id);

CREATE TABLE IF NOT EXISTS tier_reward_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  tier_id INTEGER NOT NULL,
  benefit_id INTEGER,
  points_award INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id,tier_id)                          -- 同一等级终身只发一次（防重靠它）
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_tier_reward_log_unique ON tier_reward_log(user_id,tier_id);

-- 2026-10-26 积分商城：俱乐部用活动积分兑换的商品（优惠券/活动/服务/实物）。
-- 履约模型：coupon 类兑换即发券到券包；activity/service/goods 类生成核销码，俱乐部扫码/输码核销。
CREATE TABLE IF NOT EXISTS points_mall_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  item_type TEXT NOT NULL DEFAULT 'goods',     -- coupon/activity/service/goods
  title TEXT NOT NULL,
  description TEXT,
  image_url TEXT,
  points_cost INTEGER NOT NULL DEFAULT 0,      -- 所需活动积分（100 分 = ¥1）
  stock INTEGER,                               -- NULL = 不限库存
  ref_type TEXT,                               -- coupon 时 = member_benefits.id 关联
  ref_id INTEGER,
  status TEXT NOT NULL DEFAULT 'active',
  sort INTEGER NOT NULL DEFAULT 0,
  extra_price REAL NOT NULL DEFAULT 0,         -- 2026-12-10 参考截图改版：额外价格（元，积分外需另付）
  per_user_limit INTEGER,                      -- 每人限购件数（NULL = 不限）
  pickup_self INTEGER NOT NULL DEFAULT 1,      -- 领取方式：上门自取
  pickup_mail INTEGER NOT NULL DEFAULT 1,      -- 领取方式：邮寄
  detail_html TEXT,                            -- 商品详情富文本（后台编辑器产出，白名单净化后展示）
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(club_id) REFERENCES clubs(id)
);
CREATE INDEX IF NOT EXISTS idx_points_mall_items_club ON points_mall_items(club_id,status,sort);

CREATE TABLE IF NOT EXISTS points_mall_redemptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  item_id INTEGER NOT NULL,
  item_title TEXT NOT NULL,
  item_type TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  points_spent INTEGER NOT NULL DEFAULT 0,
  code TEXT UNIQUE,                            -- 核销码（coupon 类为空，券已进券包）
  status TEXT NOT NULL DEFAULT 'issued',       -- issued=待核销 / verified=已核销
  verified_at TEXT,
  verified_by TEXT,
  ship_name TEXT,                              -- 2026-12-10 实物邮寄：兑换时快照的收货人
  ship_phone TEXT,
  ship_address TEXT,
  pickup TEXT,                                 -- 领取方式快照：mail=邮寄 / self=上门自取（goods 类）
  extra_price REAL NOT NULL DEFAULT 0,         -- 额外价格快照（元）
  checkout_id TEXT,                            -- 2026-12-14 额外付费支付：锚定支付结算单（幂等/审计）
  tracking_no TEXT,                            -- 2026-12-14 履约闭环：实物发货物流单号（C 端详情可见）
  shipped_at TEXT,                             -- 2026-12-14 履约闭环：发货时间（status='shipped' 时有值）
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(club_id) REFERENCES clubs(id),
  FOREIGN KEY(item_id) REFERENCES points_mall_items(id),
  FOREIGN KEY(user_id) REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_points_mall_redemptions_club ON points_mall_redemptions(club_id,created_at DESC);

CREATE TABLE IF NOT EXISTS ai_credit_adjustment_debt (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  amount INTEGER NOT NULL,
  source_type TEXT,
  source_id TEXT,
  note TEXT,
  resolved INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(club_id) REFERENCES clubs(id)
);



-- v0.15 real payment account routing
CREATE TABLE IF NOT EXISTS payment_accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  scope_type TEXT NOT NULL,
  scope_id INTEGER,
  provider TEXT NOT NULL DEFAULT 'local',
  channel TEXT NOT NULL DEFAULT 'mock',
  merchant_id TEXT,
  app_id TEXT,
  credential_ref TEXT NOT NULL DEFAULT '',
  enabled INTEGER NOT NULL DEFAULT 1,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_payment_accounts_scope ON payment_accounts(scope_type,scope_id,enabled);

CREATE TABLE IF NOT EXISTS payment_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_key TEXT NOT NULL UNIQUE,
  provider TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payment_account_id INTEGER,
  checkout_intent_id TEXT,
  merchant_order_no TEXT,
  provider_transaction_id TEXT,
  verified INTEGER NOT NULL DEFAULT 0,
  payload_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_payment_events_checkout ON payment_events(checkout_intent_id,created_at DESC);

-- v0.10 payment/refund lifecycle
CREATE TABLE IF NOT EXISTS payment_attempts (
  id TEXT PRIMARY KEY,
  checkout_intent_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  payment_account_id INTEGER,
  channel TEXT,
  merchant_order_no TEXT,
  provider_payment_id TEXT,
  status TEXT NOT NULL DEFAULT 'processing',
  amount REAL NOT NULL DEFAULT 0,
  failure_reason TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  payment_action_json TEXT NOT NULL DEFAULT '{}',
  provider_payload_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(checkout_intent_id) REFERENCES checkout_intents(id)
);
CREATE INDEX IF NOT EXISTS idx_payment_attempt_checkout ON payment_attempts(checkout_intent_id,created_at DESC);

CREATE TABLE IF NOT EXISTS refund_requests (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  checkout_intent_id TEXT,
  registration_id INTEGER,
  gear_order_id INTEGER,
  participant_id INTEGER,
  refund_scope TEXT NOT NULL DEFAULT 'full',
  user_id INTEGER NOT NULL,
  club_id INTEGER,
  status TEXT NOT NULL DEFAULT 'requested',
  reason TEXT,
  decision_note TEXT,
  cash_amount REAL NOT NULL DEFAULT 0,
  original_cash_amount REAL NOT NULL DEFAULT 0,
  refund_percent REAL,
  retained_cash_amount REAL NOT NULL DEFAULT 0,
  policy_snapshot_json TEXT,
  policy_label TEXT,
  allocated_original_amount REAL NOT NULL DEFAULT 0,
  allocated_club_points INTEGER NOT NULL DEFAULT 0,
  allocated_gear_points INTEGER NOT NULL DEFAULT 0,
  allocated_club_point_discount REAL NOT NULL DEFAULT 0,
  allocated_platform_point_subsidy REAL NOT NULL DEFAULT 0,
  allocated_club_benefit_discount REAL NOT NULL DEFAULT 0,
  allocated_platform_benefit_subsidy REAL NOT NULL DEFAULT 0,
  allocated_club_points_earned INTEGER NOT NULL DEFAULT 0,
  commerce_order_id TEXT,
  after_sales_case_id TEXT,
  commerce_refund_status TEXT NOT NULL DEFAULT 'not_required',
  commerce_refund_id TEXT,
  commerce_refund_error TEXT,
  provider TEXT,
  payment_account_id INTEGER,
  provider_refund_no TEXT,
  provider_refund_id TEXT,
  provider_status TEXT,
  provider_payload_json TEXT NOT NULL DEFAULT '{}',
  requested_by TEXT,
  approved_by TEXT,
  approved_at TEXT,
  refunded_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_refund_requests_club ON refund_requests(club_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_refund_requests_registration ON refund_requests(registration_id);
CREATE INDEX IF NOT EXISTS idx_refund_requests_gear_order ON refund_requests(gear_order_id);

-- v0.13 occurrence execution center
CREATE TABLE IF NOT EXISTS occurrence_execution_settings (
  occurrence_id INTEGER PRIMARY KEY,
  club_id INTEGER NOT NULL,
  meeting_time TEXT,
  meeting_location TEXT,
  emergency_phone TEXT,
  leader_note TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(occurrence_id) REFERENCES activity_occurrences(id),
  FOREIGN KEY(club_id) REFERENCES clubs(id)
);

CREATE TABLE IF NOT EXISTS occurrence_leaders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  occurrence_id INTEGER NOT NULL,
  club_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  phone TEXT,
  role TEXT NOT NULL DEFAULT '领队',
  note TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(occurrence_id) REFERENCES activity_occurrences(id),
  FOREIGN KEY(club_id) REFERENCES clubs(id)
);
CREATE INDEX IF NOT EXISTS idx_occurrence_leaders ON occurrence_leaders(occurrence_id);

-- v0.27 领队资源库
-- 此前每场活动只能手打领队「姓名 + 电话」，俱乐部没有自己的领队名册：
-- 既无法复用同一个人，也无法回答「这条线路以前是谁带的」。名册是推荐与排班的前提。
CREATE TABLE IF NOT EXISTS club_leaders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  phone TEXT,
  role TEXT NOT NULL DEFAULT '领队',
  -- 擅长方向（活动类型标签，JSON 字符串数组），用于按活动自动推荐领队
  specialties TEXT NOT NULL DEFAULT '[]',
  base_city TEXT,
  -- 领队头像。只存经 /api/club/{club_id}/leaders/{id}/avatar.{ext} 代理过的路径，
  -- 且扩展名必须带（反解磁盘文件时靠它定位）。绝不存 /static/uploads 裸链 ——
  -- 生产环境该路径被 security_v025 封死，存进去就是一条打不开的地址。
  avatar_url TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  note TEXT,
  -- 2026-10-27 C 端领队卡「介绍得更丰富一点」（用户要求，参考同行领队卡版式）：
  -- 简介 / 带队年限 / 资质已核验 三个字段。都是俱乐部自己填的资料，系统不猜、不编：
  -- 没填就不印（卡片高度自适应），绝不拿活动数据的统计值冒充「N 年经验」。
  bio TEXT,
  years_exp INTEGER NOT NULL DEFAULT 0,
  cert_verified INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(club_id) REFERENCES clubs(id)
);
CREATE INDEX IF NOT EXISTS idx_club_leaders ON club_leaders(club_id,status);

-- 2026-10-27 领队口碑：C 端可以给领队评分（1-5 星 + 一句话评价），
-- rater_key 是浏览器本地生成的去重键（会员登录时用 u:<userId>），
-- 同一个人对同一位领队只留一条（重复提交 = 改自己的评价，不叠数）。
CREATE TABLE IF NOT EXISTS leader_reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  leader_id INTEGER NOT NULL,
  activity_id INTEGER,
  user_id INTEGER,
  rater_key TEXT NOT NULL,
  author TEXT,
  rating INTEGER NOT NULL,
  comment TEXT,
  status TEXT NOT NULL DEFAULT 'visible',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(club_id) REFERENCES clubs(id),
  FOREIGN KEY(leader_id) REFERENCES club_leaders(id)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_leader_reviews_once ON leader_reviews(club_id,leader_id,rater_key);
CREATE INDEX IF NOT EXISTS idx_leader_reviews_leader ON leader_reviews(leader_id,status);

-- 2026-10-27 领队咨询：顾客在 C 端点「咨询领队」留下的问题，
-- 落到俱乐部端「领队资源库」的咨询箱里，由俱乐部回复（回复走线下电话/微信，这里只做留痕与待办）。
CREATE TABLE IF NOT EXISTS leader_inquiries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  leader_id INTEGER,
  activity_id INTEGER,
  name TEXT,
  phone TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',
  source TEXT NOT NULL DEFAULT 'web',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  handled_at TEXT,
  FOREIGN KEY(club_id) REFERENCES clubs(id)
);
CREATE INDEX IF NOT EXISTS idx_leader_inquiries_club ON leader_inquiries(club_id,status,id);

CREATE TABLE IF NOT EXISTS execution_groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  occurrence_id INTEGER NOT NULL,
  club_id INTEGER NOT NULL,
  group_type TEXT NOT NULL,
  name TEXT NOT NULL,
  leader_name TEXT,
  leader_phone TEXT,
  capacity INTEGER,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(occurrence_id) REFERENCES activity_occurrences(id),
  FOREIGN KEY(club_id) REFERENCES clubs(id)
);
CREATE INDEX IF NOT EXISTS idx_execution_groups ON execution_groups(occurrence_id,group_type);

CREATE TABLE IF NOT EXISTS participant_group_assignments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  occurrence_id INTEGER NOT NULL,
  participant_id INTEGER NOT NULL,
  group_id INTEGER NOT NULL,
  group_type TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(participant_id,group_type),
  FOREIGN KEY(occurrence_id) REFERENCES activity_occurrences(id),
  FOREIGN KEY(participant_id) REFERENCES registration_participants(id),
  FOREIGN KEY(group_id) REFERENCES execution_groups(id)
);
CREATE INDEX IF NOT EXISTS idx_group_assignments_occurrence ON participant_group_assignments(occurrence_id,group_type);

CREATE TABLE IF NOT EXISTS activity_notices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  occurrence_id INTEGER NOT NULL,
  club_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  audience TEXT NOT NULL DEFAULT 'all',
  channel TEXT NOT NULL DEFAULT 'manual',
  status TEXT NOT NULL DEFAULT 'draft',
  sent_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(occurrence_id) REFERENCES activity_occurrences(id),
  FOREIGN KEY(club_id) REFERENCES clubs(id)
);
CREATE INDEX IF NOT EXISTS idx_activity_notices ON activity_notices(occurrence_id,status);

CREATE TABLE IF NOT EXISTS participant_checkins (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  participant_id INTEGER NOT NULL,
  occurrence_id INTEGER NOT NULL,
  checkin_type TEXT NOT NULL DEFAULT 'departure',
  status TEXT NOT NULL DEFAULT 'pending',
  checked_at TEXT,
  note TEXT,
  actor_type TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(participant_id,checkin_type),
  FOREIGN KEY(participant_id) REFERENCES registration_participants(id),
  FOREIGN KEY(occurrence_id) REFERENCES activity_occurrences(id)
);
CREATE INDEX IF NOT EXISTS idx_checkins_occurrence ON participant_checkins(occurrence_id,status);

CREATE TABLE IF NOT EXISTS execution_event_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  occurrence_id INTEGER NOT NULL,
  event_type TEXT NOT NULL,
  actor_type TEXT,
  payload_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(occurrence_id) REFERENCES activity_occurrences(id)
);
CREATE INDEX IF NOT EXISTS idx_execution_events ON execution_event_logs(occurrence_id,created_at DESC);


-- v0.19 Supplier / Procurement / Inbound Inventory
CREATE TABLE IF NOT EXISTS suppliers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  contact_name TEXT,
  phone TEXT,
  email TEXT,
  address TEXT,
  payment_terms TEXT,
  payment_term_days INTEGER NOT NULL DEFAULT 0,
  lead_time_days INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  note TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS product_suppliers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL,
  supplier_id INTEGER NOT NULL,
  supplier_sku TEXT,
  purchase_price REAL NOT NULL DEFAULT 0,
  min_order_qty INTEGER NOT NULL DEFAULT 1,
  lead_time_days INTEGER NOT NULL DEFAULT 0,
  is_primary INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(product_id,supplier_id),
  FOREIGN KEY(product_id) REFERENCES products(id),
  FOREIGN KEY(supplier_id) REFERENCES suppliers(id)
);
CREATE INDEX IF NOT EXISTS idx_product_suppliers_supplier ON product_suppliers(supplier_id,status);

CREATE TABLE IF NOT EXISTS purchase_orders (
  id TEXT PRIMARY KEY,
  supplier_id INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  currency_code TEXT NOT NULL DEFAULT 'cny',
  subtotal REAL NOT NULL DEFAULT 0,
  total_amount REAL NOT NULL DEFAULT 0,
  expected_at TEXT,
  approved_by TEXT,
  approved_at TEXT,
  ordered_at TEXT,
  received_at TEXT,
  cancelled_at TEXT,
  note TEXT,
  approve_note TEXT,
  order_note TEXT,
  reject_reason TEXT,
  rejected_by TEXT,
  rejected_at TEXT,
  created_by TEXT NOT NULL DEFAULT 'platform',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(supplier_id) REFERENCES suppliers(id)
);
CREATE INDEX IF NOT EXISTS idx_purchase_orders_supplier_status ON purchase_orders(supplier_id,status,created_at DESC);

CREATE TABLE IF NOT EXISTS purchase_order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  purchase_order_id TEXT NOT NULL,
  product_id INTEGER NOT NULL,
  supplier_sku TEXT,
  quantity_ordered INTEGER NOT NULL,
  quantity_received INTEGER NOT NULL DEFAULT 0,
  unit_cost REAL NOT NULL DEFAULT 0,
  line_total REAL NOT NULL DEFAULT 0,
  variant_id INTEGER,
  sku_plan_json TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(purchase_order_id,product_id),
  FOREIGN KEY(purchase_order_id) REFERENCES purchase_orders(id),
  FOREIGN KEY(product_id) REFERENCES products(id)
);
CREATE INDEX IF NOT EXISTS idx_purchase_order_items_product ON purchase_order_items(product_id);

CREATE TABLE IF NOT EXISTS purchase_receipts (
  id TEXT PRIMARY KEY,
  purchase_order_id TEXT NOT NULL,
  supplier_id INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'received',
  received_by TEXT NOT NULL DEFAULT 'platform',
  note TEXT,
  total_cost REAL NOT NULL DEFAULT 0,
  request_key TEXT,
  request_hash TEXT,
  received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(purchase_order_id) REFERENCES purchase_orders(id),
  FOREIGN KEY(supplier_id) REFERENCES suppliers(id)
);
CREATE INDEX IF NOT EXISTS idx_purchase_receipts_po ON purchase_receipts(purchase_order_id,received_at DESC);

CREATE TABLE IF NOT EXISTS purchase_receipt_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  receipt_id TEXT NOT NULL,
  purchase_order_item_id INTEGER NOT NULL,
  product_id INTEGER NOT NULL,
  quantity INTEGER NOT NULL,
  unit_cost REAL NOT NULL DEFAULT 0,
  line_total REAL NOT NULL DEFAULT 0,
  ordered_unit_cost REAL NOT NULL DEFAULT 0,
  price_variance REAL NOT NULL DEFAULT 0,
  stock_before INTEGER NOT NULL,
  stock_after INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(receipt_id) REFERENCES purchase_receipts(id),
  FOREIGN KEY(purchase_order_item_id) REFERENCES purchase_order_items(id),
  FOREIGN KEY(product_id) REFERENCES products(id)
);

CREATE TABLE IF NOT EXISTS inventory_movements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL,
  movement_type TEXT NOT NULL,
  quantity_delta INTEGER NOT NULL,
  stock_before INTEGER NOT NULL,
  stock_after INTEGER NOT NULL,
  unit_cost REAL NOT NULL DEFAULT 0,
  total_cost REAL NOT NULL DEFAULT 0,
  reference_type TEXT,
  reference_id TEXT,
  note TEXT,
  actor_type TEXT NOT NULL DEFAULT 'system',
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(product_id) REFERENCES products(id)
);
CREATE INDEX IF NOT EXISTS idx_inventory_movements_product ON inventory_movements(product_id,id DESC);
CREATE INDEX IF NOT EXISTS idx_inventory_movements_reference ON inventory_movements(reference_type,reference_id);


-- v0.20 Warehouse & Inventory Control (WMS Lite)
CREATE TABLE IF NOT EXISTS warehouses (
  id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, address TEXT,
  status TEXT NOT NULL DEFAULT 'active', is_default INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS warehouse_locations (
  id INTEGER PRIMARY KEY AUTOINCREMENT, warehouse_id INTEGER NOT NULL, code TEXT NOT NULL, name TEXT NOT NULL, zone_type TEXT NOT NULL DEFAULT 'sellable',
  status TEXT NOT NULL DEFAULT 'active', is_default INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(warehouse_id,code), FOREIGN KEY(warehouse_id) REFERENCES warehouses(id)
);
CREATE TABLE IF NOT EXISTS warehouse_inventory (
  id INTEGER PRIMARY KEY AUTOINCREMENT, product_id INTEGER NOT NULL, location_id INTEGER NOT NULL, on_hand INTEGER NOT NULL DEFAULT 0, reserved INTEGER NOT NULL DEFAULT 0,
  on_order INTEGER NOT NULL DEFAULT 0, unsellable INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(product_id,location_id), FOREIGN KEY(product_id) REFERENCES products(id), FOREIGN KEY(location_id) REFERENCES warehouse_locations(id)
);
CREATE TABLE IF NOT EXISTS warehouse_reservations (
  id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER NOT NULL, product_id INTEGER NOT NULL, quantity INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'reserved', allocations_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(order_id,product_id), FOREIGN KEY(order_id) REFERENCES gear_orders(id), FOREIGN KEY(product_id) REFERENCES products(id)
);
CREATE TABLE IF NOT EXISTS warehouse_movements (
  id INTEGER PRIMARY KEY AUTOINCREMENT, product_id INTEGER NOT NULL, movement_type TEXT NOT NULL, quantity INTEGER NOT NULL, from_location_id INTEGER, to_location_id INTEGER, reference_type TEXT, reference_id TEXT, note TEXT, actor_type TEXT NOT NULL DEFAULT 'system', idempotency_key TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(product_id) REFERENCES products(id), FOREIGN KEY(from_location_id) REFERENCES warehouse_locations(id), FOREIGN KEY(to_location_id) REFERENCES warehouse_locations(id)
);
CREATE TABLE IF NOT EXISTS warehouse_tasks (
  id TEXT PRIMARY KEY, order_id INTEGER NOT NULL, warehouse_id INTEGER NOT NULL, task_type TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', note TEXT, picked_at TEXT, packed_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(order_id,task_type), FOREIGN KEY(order_id) REFERENCES gear_orders(id), FOREIGN KEY(warehouse_id) REFERENCES warehouses(id)
);
CREATE INDEX IF NOT EXISTS idx_warehouse_inventory_product ON warehouse_inventory(product_id);
CREATE INDEX IF NOT EXISTS idx_warehouse_reservations_order ON warehouse_reservations(order_id,status);
CREATE INDEX IF NOT EXISTS idx_warehouse_movements_product ON warehouse_movements(product_id,id DESC);
CREATE INDEX IF NOT EXISTS idx_warehouse_tasks_status ON warehouse_tasks(status,created_at DESC);


-- v0.21 Supplier Settlement & Merchandise Profit
CREATE TABLE IF NOT EXISTS supplier_payables (
  id TEXT PRIMARY KEY,
  supplier_id INTEGER NOT NULL,
  purchase_order_id TEXT,
  receipt_id TEXT NOT NULL UNIQUE,
  original_amount REAL NOT NULL DEFAULT 0,
  credit_applied REAL NOT NULL DEFAULT 0,
  paid_amount REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'open',
  due_at TEXT,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(supplier_id) REFERENCES suppliers(id),
  FOREIGN KEY(purchase_order_id) REFERENCES purchase_orders(id),
  FOREIGN KEY(receipt_id) REFERENCES purchase_receipts(id)
);
CREATE INDEX IF NOT EXISTS idx_supplier_payables_supplier_status ON supplier_payables(supplier_id,status,due_at);
CREATE TABLE IF NOT EXISTS supplier_payments (
  id TEXT PRIMARY KEY, supplier_id INTEGER NOT NULL, amount REAL NOT NULL, payment_ref TEXT NOT NULL UNIQUE,
  payment_method TEXT, note TEXT, paid_by TEXT NOT NULL DEFAULT 'platform', paid_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY(supplier_id) REFERENCES suppliers(id)
);
CREATE INDEX IF NOT EXISTS idx_supplier_payments_supplier ON supplier_payments(supplier_id,paid_at DESC);
CREATE TABLE IF NOT EXISTS supplier_payment_allocations (
  id INTEGER PRIMARY KEY AUTOINCREMENT, payment_id TEXT NOT NULL, payable_id TEXT NOT NULL, amount REAL NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(payment_id,payable_id),
  FOREIGN KEY(payment_id) REFERENCES supplier_payments(id), FOREIGN KEY(payable_id) REFERENCES supplier_payables(id)
);
CREATE TABLE IF NOT EXISTS supplier_credits (
  id TEXT PRIMARY KEY, supplier_id INTEGER NOT NULL, source_type TEXT NOT NULL, source_id TEXT NOT NULL, amount REAL NOT NULL,
  used_amount REAL NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'available', note TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(source_type,source_id), FOREIGN KEY(supplier_id) REFERENCES suppliers(id)
);
CREATE INDEX IF NOT EXISTS idx_supplier_credits_supplier ON supplier_credits(supplier_id,status,created_at);
CREATE TABLE IF NOT EXISTS supplier_credit_allocations (
  id INTEGER PRIMARY KEY AUTOINCREMENT, credit_id TEXT NOT NULL, payable_id TEXT NOT NULL, amount REAL NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(credit_id,payable_id),
  FOREIGN KEY(credit_id) REFERENCES supplier_credits(id), FOREIGN KEY(payable_id) REFERENCES supplier_payables(id)
);
CREATE TABLE IF NOT EXISTS purchase_returns (
  id TEXT PRIMARY KEY, supplier_id INTEGER NOT NULL, purchase_order_id TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'draft',
  total_amount REAL NOT NULL DEFAULT 0, credit_amount REAL NOT NULL DEFAULT 0, note TEXT, created_by TEXT NOT NULL DEFAULT 'platform',
  approved_by TEXT, approved_at TEXT, shipped_at TEXT, credited_at TEXT, cancelled_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(supplier_id) REFERENCES suppliers(id), FOREIGN KEY(purchase_order_id) REFERENCES purchase_orders(id)
);
CREATE INDEX IF NOT EXISTS idx_purchase_returns_supplier_status ON purchase_returns(supplier_id,status,created_at DESC);
CREATE TABLE IF NOT EXISTS purchase_return_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT, purchase_return_id TEXT NOT NULL, purchase_order_item_id INTEGER NOT NULL,
  product_id INTEGER NOT NULL, quantity INTEGER NOT NULL, unit_cost REAL NOT NULL DEFAULT 0, line_total REAL NOT NULL DEFAULT 0,
  variant_id INTEGER,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY(purchase_return_id) REFERENCES purchase_returns(id),
  FOREIGN KEY(purchase_order_item_id) REFERENCES purchase_order_items(id), FOREIGN KEY(product_id) REFERENCES products(id)
);
CREATE INDEX IF NOT EXISTS idx_purchase_return_items_product ON purchase_return_items(product_id);

-- v0.23 · Platform Club & AI Credits commercialization
CREATE TABLE IF NOT EXISTS ai_credit_plans (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  monthly_fee REAL NOT NULL DEFAULT 0,
  monthly_credits INTEGER NOT NULL DEFAULT 0,
  -- 装备商城会员折扣率：由总平台按套餐统一控制（2026-10-23 起不再配在俱乐部会员等级上）。
  -- 1.0 = 无折扣，0.95 = 九五折。该套餐下俱乐部的所有会员共用这一个折扣。
  gear_discount REAL NOT NULL DEFAULT 1.0,
  -- 装备积分抵用资格 + 平台默认比例（2026-10-24 用户明确：装备积分抵用不是俱乐部
  -- 自己决定，而是由该俱乐部订阅的套餐决定；基础套餐无此项权益，Pro/Enterprise 具备。
  -- 0 = 该套餐不具备装备积分抵用资格；>0 = 具备，且这是总平台未按俱乐部单独设定时的默认比例。
  gear_points_redeem_percent REAL NOT NULL DEFAULT 0,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active',
  sort_order INTEGER NOT NULL DEFAULT 100,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS ai_credit_topup_packages (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  amount REAL NOT NULL DEFAULT 0,
  credits INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  sort_order INTEGER NOT NULL DEFAULT 100,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 总平台按俱乐部单独设定的「装备积分抵用比例」（2026-10-24）。
-- 套餐决定资格（gear_points_redeem_percent > 0），这张表决定该俱乐部实际生效的比例：
-- 有记录且 enabled=1 → 用这里的 redeem_percent；无记录 → 回落到套餐默认比例。
-- redeem_percent=0 或 enabled=0 → 该俱乐部在本平台规则下不可用装备积分抵用。
CREATE TABLE IF NOT EXISTS club_gear_points_policies (
  club_id INTEGER PRIMARY KEY,
  redeem_percent REAL NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  note TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(club_id) REFERENCES clubs(id)
);

CREATE TABLE IF NOT EXISTS club_ai_subscriptions (
  club_id INTEGER PRIMARY KEY,
  plan_code TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  current_period_start TEXT,
  current_period_end TEXT,
  auto_renew INTEGER NOT NULL DEFAULT 1,
  monthly_fee_snapshot REAL NOT NULL DEFAULT 0,
  monthly_credits_snapshot INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(club_id) REFERENCES clubs(id),
  FOREIGN KEY(plan_code) REFERENCES ai_credit_plans(code)
);

CREATE TABLE IF NOT EXISTS ai_credit_orders (
  id TEXT PRIMARY KEY,
  club_id INTEGER NOT NULL,
  order_type TEXT NOT NULL,
  plan_code TEXT,
  package_code TEXT,
  credits INTEGER NOT NULL DEFAULT 0,
  amount REAL NOT NULL DEFAULT 0,
  period_key TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  payment_ref TEXT UNIQUE,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  paid_at TEXT,
  FOREIGN KEY(club_id) REFERENCES clubs(id)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_ai_credit_subscription_period
  ON ai_credit_orders(club_id,order_type,period_key) WHERE order_type='subscription';
CREATE INDEX IF NOT EXISTS idx_ai_credit_orders_club_status ON ai_credit_orders(club_id,status,created_at DESC);

-- ── 商品规格与图集（v0.27）───────────────────────────────
-- 两张表的语义刻意对齐 Medusa：product_variants ↔ product.variants、
-- product_images ↔ product.images。将来 COMMERCE_PROVIDER 切到 medusa 时
-- 只需要换数据源，前端字段名不用动。
--
-- 库存从此下沉到规格：product_variants.stock 是真源，
-- products.stock 退化为 SUM(variant.stock) 的冗余值（列表排序、采购预警读它）。
-- 没有规格的商品在迁移时会自动生成一个 is_default=1 的「默认」规格承接原库存，
-- 所以旧代码里所有按 product_id 读库存的地方语义不变。

CREATE TABLE IF NOT EXISTS product_variants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  sku TEXT,
  price REAL,
  stock INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  sort INTEGER NOT NULL DEFAULT 0,
  is_default INTEGER NOT NULL DEFAULT 0,
  color TEXT,
  color_hex TEXT,
  size TEXT,
  barcode TEXT,
  spec_json TEXT,                -- 规格属性 JSON（V1 埋结构）
  purchase_cost REAL NOT NULL DEFAULT 0,  -- 采购成本（按规格）
  settlement_price REAL NOT NULL DEFAULT 0, -- V1.2 固定结算价（品牌 fixed_price 模式逐 SKU 定价）
  inventory_mode TEXT NOT NULL DEFAULT 'platform_owned',
  fulfillment_mode TEXT NOT NULL DEFAULT 'platform_warehouse',
  commerce_variant_id TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(product_id) REFERENCES products(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_product_variants_product ON product_variants(product_id,sort,id);

CREATE TABLE IF NOT EXISTS product_images (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL,
  url TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(product_id) REFERENCES products(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_product_images_product ON product_images(product_id,sort,id);

-- v0.26 · 俱乐部「装备上下架」申请
-- products 表没有 club 归属列，商品归总平台所有：俱乐部不能直接改 status，
-- 否则俱乐部端就能绕过总平台把商品从 C 端商城里摘掉。改成俱乐部提交申请、
-- 总平台一键处理，两边看到的是同一条记录。
CREATE TABLE IF NOT EXISTS club_product_visibility_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  product_id INTEGER NOT NULL,
  action TEXT NOT NULL,                     -- on=申请上架 / off=申请下架
  note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',   -- pending / approved / rejected
  decided_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  decided_at TEXT,
  FOREIGN KEY(club_id) REFERENCES clubs(id),
  FOREIGN KEY(product_id) REFERENCES products(id)
);
CREATE INDEX IF NOT EXISTS idx_club_prod_vis_club ON club_product_visibility_requests(club_id,status,id DESC);
CREATE INDEX IF NOT EXISTS idx_club_prod_vis_product ON club_product_visibility_requests(product_id,id DESC);

-- v0.29 · AI 生成的「异步任务」表
-- 真模型带视觉读资料要跑几分钟，同步响应会被网关空闲超时掐断（前端只看到
-- "Failed to fetch"，还被误翻译成上传失败）。改成提交即建 job、后台跑生成、
-- 前端轮询：mock 模式秒回仍走同步，live 模式一律走这里。
CREATE TABLE IF NOT EXISTS ai_generate_jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',    -- queued / running / done / failed
  stage TEXT NOT NULL DEFAULT '',           -- queued / generating / saving
  error TEXT NOT NULL DEFAULT '',
  activity_id INTEGER,
  summary_json TEXT NOT NULL DEFAULT '{}',  -- {docFiles,textLength,imageCount} 供前端如实播报
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  started_at TEXT,
  finished_at TEXT,
  FOREIGN KEY(club_id) REFERENCES clubs(id),
  FOREIGN KEY(activity_id) REFERENCES activities(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_ai_jobs_club ON ai_generate_jobs(club_id,status,id DESC);

-- 商品目录：品牌 / 品类（2026-10-24）
-- 多品牌上架的前提是「品牌」与「品类」必须是独立字典：商品只存外键。
-- 若沿用 products.category 自由文本，同一个品牌会被写成多个写法
-- （"ARC'TERYX" / "始祖鸟" / "Arcteryx"），按品牌筛选就永远筛不全。
CREATE TABLE IF NOT EXISTS product_brands (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  slug TEXT,
  logo_url TEXT,
  sort INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',   -- active / inactive
  -- 进销存 V1（2026-10-31）：品牌档案补全 + 来源/商城展示状态
  name_en TEXT,
  intro TEXT,
  industry TEXT,                -- 分类（如 服装 / 装备 / 食品）
  official_website TEXT,
  country TEXT,
  contact_name TEXT,
  contact_phone TEXT,
  cooperation_status TEXT NOT NULL DEFAULT 'pending',  -- pending / cooperating / suspended
  source_type TEXT NOT NULL DEFAULT 'platform_self',   -- platform_self / external_api
  mall_display_status TEXT NOT NULL DEFAULT 'show',    -- show / hide
  settlement_mode TEXT NOT NULL DEFAULT 'sales_ratio', -- V1.2 结算模式：sales_ratio(按销售额比例) / fixed_price(固定结算价)
  settlement_ratio REAL NOT NULL DEFAULT 0,            -- V1.2 销售额比例%（sales_ratio 用）
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_product_brands_name ON product_brands(name);

-- 品类只做两层（服装 → 冲锋衣）：户外 SKU 规模下两层足够，
-- 再深就要递归查询，而列表渲染、C 端筛选都是按一层铺开的。
CREATE TABLE IF NOT EXISTS product_categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  slug TEXT,
  parent_id INTEGER,
  sort INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(parent_id) REFERENCES product_categories(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_product_categories_parent ON product_categories(parent_id,sort,id);

-- 2026-10-29 线路咨询：顾客在 C 端活动详情点「咨询这条线路」留下的问题，
-- 落到俱乐部端「信息」统一收件箱（与领队咨询合并视图）。只做留痕与待办，回复走线下电话/微信。
CREATE TABLE IF NOT EXISTS route_inquiries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  activity_id INTEGER,
  name TEXT,
  phone TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',
  source TEXT NOT NULL DEFAULT 'web',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  handled_at TEXT,
  FOREIGN KEY(club_id) REFERENCES clubs(id)
);
CREATE INDEX IF NOT EXISTS idx_route_inquiries_club ON route_inquiries(club_id,status,id);

-- 2026-10-29 俱乐部企微集成配置：群机器人 Webhook（轻量通知，非硬依赖）。
-- enabled=0 时不推送，未配置也不影响任何业务功能。
CREATE TABLE IF NOT EXISTS club_integrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  wecom_webhook TEXT,
  wecom_enabled INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(club_id) REFERENCES clubs(id)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_club_integrations_club ON club_integrations(club_id);

-- 2026-10-31 进销存 V1：供应商↔品牌关联（一个品牌可多供应商、一个供应商可多品牌）。
CREATE TABLE IF NOT EXISTS brand_suppliers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  brand_id INTEGER NOT NULL,
  supplier_id INTEGER NOT NULL,
  is_primary INTEGER NOT NULL DEFAULT 0,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(brand_id,supplier_id),
  FOREIGN KEY(brand_id) REFERENCES product_brands(id) ON DELETE CASCADE,
  FOREIGN KEY(supplier_id) REFERENCES suppliers(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_brand_suppliers_brand ON brand_suppliers(brand_id);
CREATE INDEX IF NOT EXISTS idx_brand_suppliers_supplier ON brand_suppliers(supplier_id);

-- 2026-10-31 进销存 V1：品牌结算（平台↔品牌方）。V1 只建结构 + 后台查看，不自动分账。
CREATE TABLE IF NOT EXISTS brand_settlements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  brand_id INTEGER NOT NULL,
  settlement_no TEXT,
  period_from TEXT,
  period_to TEXT,
  sales_amount REAL NOT NULL DEFAULT 0,   -- 该品牌本期销售额
  platform_fee REAL NOT NULL DEFAULT 0,  -- 平台服务费
  settlement_amount REAL NOT NULL DEFAULT 0, -- 应付品牌方
  status TEXT NOT NULL DEFAULT 'draft',  -- draft / confirmed / paid
  settled_at TEXT,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(brand_id) REFERENCES product_brands(id)
);
CREATE INDEX IF NOT EXISTS idx_brand_settlements_brand ON brand_settlements(brand_id,status,id);

-- 2026-10-31 进销存 V1：外部品牌通用映射（第一阶段只建表，不接 PEAKTRACE 真接口）。
CREATE TABLE IF NOT EXISTS external_product_mappings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  brand_id INTEGER NOT NULL,
  external_product_id TEXT,
  external_sku_id TEXT,
  external_inventory_id TEXT,
  product_id INTEGER,
  variant_id INTEGER,
  external_sync_status TEXT NOT NULL DEFAULT 'pending', -- pending / synced / failed
  last_inventory_sync_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(brand_id,external_product_id,external_sku_id),
  FOREIGN KEY(brand_id) REFERENCES product_brands(id) ON DELETE CASCADE,
  FOREIGN KEY(product_id) REFERENCES products(id) ON DELETE SET NULL,
  FOREIGN KEY(variant_id) REFERENCES product_variants(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_external_mappings_brand ON external_product_mappings(brand_id);

-- 2026-10-31 进销存 V1：外部库存同步日志（缓存是否过期判断用）。
CREATE TABLE IF NOT EXISTS external_inventory_sync_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  mapping_id INTEGER NOT NULL,
  synced_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  result TEXT NOT NULL DEFAULT 'ok',  -- ok / fail
  snapshot_json TEXT,
  error TEXT,
  FOREIGN KEY(mapping_id) REFERENCES external_product_mappings(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_external_sync_logs_mapping ON external_inventory_sync_logs(mapping_id,synced_at);


-- 2026-10-31 进销存 V1.1：采购拒收/异常登记（任务书 4.2③）。
-- 未到货量 = ordered - received - rejected；异常量不阻塞采购单收完。
CREATE TABLE IF NOT EXISTS purchase_order_exceptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  purchase_order_id TEXT NOT NULL,
  purchase_order_item_id INTEGER NOT NULL,
  product_id INTEGER NOT NULL,
  exception_type TEXT NOT NULL,  -- shortage(短少) / damaged(破损) / wrong_item(错发) / rejected(拒收) / other(其他)
  quantity INTEGER NOT NULL,
  variant_id INTEGER,
  resolution TEXT NOT NULL DEFAULT 'closed',  -- pending(等待补发，保留在途) / closed(确认关闭余量) / resolved(补发已到并收完)
  note TEXT,
  registered_by TEXT NOT NULL DEFAULT 'platform',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(purchase_order_item_id) REFERENCES purchase_order_items(id),
  FOREIGN KEY(product_id) REFERENCES products(id)
);
CREATE INDEX IF NOT EXISTS idx_po_exceptions_po ON purchase_order_exceptions(purchase_order_id,purchase_order_item_id);

-- SKU physical inventory; legacy WMS tables are aggregate compatibility projections.

    CREATE TABLE IF NOT EXISTS warehouse_sku_balances(
      id INTEGER PRIMARY KEY,product_id INTEGER NOT NULL,variant_id INTEGER NOT NULL,location_id INTEGER NOT NULL,
      on_hand INTEGER NOT NULL DEFAULT 0,reserved INTEGER NOT NULL DEFAULT 0,unsellable INTEGER NOT NULL DEFAULT 0,
      UNIQUE(variant_id,location_id), CHECK(on_hand>=0 AND reserved>=0 AND unsellable>=0 AND reserved+unsellable<=on_hand),
      FOREIGN KEY(product_id) REFERENCES products(id),FOREIGN KEY(variant_id) REFERENCES product_variants(id),
      FOREIGN KEY(location_id) REFERENCES warehouse_locations(id));
    CREATE TABLE IF NOT EXISTS warehouse_sku_reservations(
      id INTEGER PRIMARY KEY,checkout_id TEXT,order_id INTEGER,product_id INTEGER NOT NULL,variant_id INTEGER NOT NULL,
      quantity INTEGER NOT NULL,status TEXT NOT NULL DEFAULT 'reserved',allocations_json TEXT NOT NULL,
      UNIQUE(checkout_id,variant_id),UNIQUE(order_id,variant_id),FOREIGN KEY(variant_id) REFERENCES product_variants(id));
    CREATE TABLE IF NOT EXISTS stock_reconciliation(
      product_id INTEGER PRIMARY KEY,status TEXT NOT NULL DEFAULT 'pending',snapshot_json TEXT NOT NULL,
      note TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP,resolved_at TEXT);
    
CREATE TABLE IF NOT EXISTS purchase_shipments(id INTEGER PRIMARY KEY,purchase_order_id TEXT NOT NULL,request_key TEXT NOT NULL UNIQUE,carrier TEXT,tracking_no TEXT,items_json TEXT NOT NULL,shipped_at TEXT NOT NULL,FOREIGN KEY(purchase_order_id) REFERENCES purchase_orders(id));

-- 2026-11-05 咨询对话：顾客与领队/俱乐部在站内往来消息。
-- 一条咨询 = 一个会话；首条消息就是顾客最初留下的 message（由后端写入本表），
-- 后续追问 / 领队回复 / 后台代回复都追加在这里，四端读同一份时间线。
CREATE TABLE IF NOT EXISTS inquiry_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  inquiry_id INTEGER NOT NULL,
  sender TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(club_id) REFERENCES clubs(id)
);
CREATE INDEX IF NOT EXISTS idx_inquiry_messages_thread
  ON inquiry_messages(club_id,kind,inquiry_id,id);

-- 2026-11-06 活动分类（后台手动自定义，替代前端按标题正则的自动分类）：
-- 类别由俱乐部在后台维护（增删改名 / 换图 / 排序 / 停用），活动与类别多对多。
-- 首次启动会为没有类别的俱乐部种入 4 个默认类别（徒步穿越/风光摄影/疗愈静心/亲子研学）
-- 并按老的正则规则把存量已发布活动挂上去，保证 C 端磁贴一上线就有内容、可继续手动改。
CREATE TABLE IF NOT EXISTS activity_categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  image_url TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(club_id) REFERENCES clubs(id)
);
CREATE INDEX IF NOT EXISTS idx_activity_categories_club ON activity_categories(club_id,active,sort_order,id);

CREATE TABLE IF NOT EXISTS activity_category_links (
  activity_id INTEGER NOT NULL,
  category_id INTEGER NOT NULL,
  PRIMARY KEY(activity_id,category_id),
  FOREIGN KEY(activity_id) REFERENCES activities(id) ON DELETE CASCADE,
  FOREIGN KEY(category_id) REFERENCES activity_categories(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_acl_category ON activity_category_links(category_id,activity_id);

-- ==========================================================================
-- 平台后台「新增未读」提醒（2026-11-06 / #620）
-- 事件账本 + 每栏目水位。event_key 由「来源 + 行 + 状态」拼成，INSERT OR IGNORE
-- 天然去重：新记录与状态推进各自只登记一次，不需要在每个写接口里埋点。
-- 放在 schema.sql（init_db 的 executescript 最前面执行），避免存量库命中
-- init_db 的「已有 clubs 就提前 return」而漏建表。
-- ==========================================================================
CREATE TABLE IF NOT EXISTS platform_notice_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  channel TEXT NOT NULL,
  source TEXT NOT NULL,
  event_key TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL,
  title TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_pne_channel ON platform_notice_events(channel,id);

CREATE TABLE IF NOT EXISTS platform_notice_reads (
  channel TEXT PRIMARY KEY,
  last_event_id INTEGER NOT NULL DEFAULT 0,
  read_at TEXT
);

-- ==========================================================================
-- PEAKTRACE 销售结账单 · 出账审计留痕（2026-11-06 / #638）
-- 财务对账要求「谁、在什么时候、按什么口径、导出了哪一份账单」可追溯：
-- 每次下载 CSV / 打印 / 出具账单 / 批量标记结算状态都落一条，含账期、筛选
-- 条件快照、笔数与金额合计。只增不改，供对账争议时回溯。
-- 与 platform_notice_* 同理放 schema.sql：init_db 的 executescript 最先执行，
-- 存量库命中「已有 clubs 提前 return」也不会漏建表。
-- ==========================================================================
CREATE TABLE IF NOT EXISTS pk_settlement_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  action TEXT NOT NULL,              -- export / print / issue / mark
  statement_no TEXT,                 -- 账单号（同一账期+筛选口径稳定不变）
  period_from TEXT,
  period_to TEXT,
  filters_json TEXT,                 -- 出账时的完整筛选条件快照
  order_count INTEGER NOT NULL DEFAULT 0,
  external_subtotal REAL NOT NULL DEFAULT 0,
  payable REAL NOT NULL DEFAULT 0,
  operator TEXT,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_pksa_created ON pk_settlement_audit(created_at,id);

-- ==========================================================================
-- 营地模块（ClubOS 营地经营 / 营位房态 / 装备租赁 / 营地小站 / 活动票）
-- 2026-11-10 新增。所有表挂 clubs(club_id)，与平台商城(platform_owned)严格隔离：
-- 营位/租赁/小站/活动票都是「俱乐部/营地」自己运营的业态，绝不进入 gear_orders / products。
-- ==========================================================================

-- 营地档案（一个俱乐部可有多营地，camp_id 区分；默认 0=主营地）
CREATE TABLE IF NOT EXISTS camp_profiles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  name TEXT,                          -- 营地名称
  intro_text TEXT,                    -- 营地简介（富文本/纯文本）
  gallery_json TEXT,                  -- 图廊 URL 列表
  facilities_json TEXT,               -- 设施标签列表（通电/淋浴/停车场…）
  rules_json TEXT,                    -- 营地规则 / 入住须知
  contact_phone TEXT,
  address TEXT,
  geo_lat REAL,
  geo_lng REAL,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(club_id) REFERENCES clubs(id)
);
CREATE INDEX IF NOT EXISTS idx_camp_profiles_club ON camp_profiles(club_id);

-- 营位（固定资源，像酒店房间号）。pitch_type 区分 日间营 / 过夜营位 / 房车位 / 木屋。
CREATE TABLE IF NOT EXISTS camp_pitches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  camp_id INTEGER NOT NULL DEFAULT 0,
  code TEXT NOT NULL,                 -- 固定营位编号，如 A01（像房间号）
  name TEXT,
  pitch_type TEXT NOT NULL DEFAULT 'tent',   -- tent(帐篷位)/rv(房车位)/cabin(木屋)/day(日间营)
  is_overnight INTEGER NOT NULL DEFAULT 1,   -- 1=过夜(跨日锁，像酒店) 0=日间(当天结束)
  capacity INTEGER NOT NULL DEFAULT 1,       -- 可住/可停人数
  attributes_json TEXT,               -- 通电/面积/可停房车等自定义属性
  base_price REAL NOT NULL DEFAULT 0,        -- 平日基础价（过夜=每晚 / 日间=每日）
  weekend_price REAL,                 -- 周末价
  holiday_price REAL,                 -- 节假日价
  status TEXT NOT NULL DEFAULT 'active',     -- active/maintenance(维护)/disabled
  -- #832 营位单元化：unit_qty=同型单元数（湖畔营地有 10 个 → 10），unit_codes_json=["A001",...]
  -- 自定义编号；为空时按 code 前缀自动生成 A001..A0NN。房态按单元数累计（满员不可订）。
  unit_qty INTEGER NOT NULL DEFAULT 1,
  unit_codes_json TEXT,
  -- v3 商品详情增强：封面/图廊/规格/须知/图文详情/原价/单位（C 端高标准详情页数据源）
  cover_url TEXT,
  gallery_json TEXT,
  specs_json TEXT,
  facilities_json TEXT,
  policies_json TEXT,
  subtitle TEXT,
  description TEXT,
  detail_text TEXT,
  original_price REAL NOT NULL DEFAULT 0,
  unit_label TEXT,
  -- v4.1 #810：产品级权益开关（默认全开=与旧行为一致）
  promo_enabled INTEGER NOT NULL DEFAULT 1,           -- 参与优惠活动（福利券可用）
  member_discount_enabled INTEGER NOT NULL DEFAULT 1, -- 享会员等级折扣
  points_enabled INTEGER NOT NULL DEFAULT 1,          -- 可用积分抵扣
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(club_id) REFERENCES clubs(id)
);
CREATE INDEX IF NOT EXISTS idx_camp_pitches_club ON camp_pitches(club_id);

-- 房态/可用：按 营位×日期 的手工覆盖（封锁/维护/价格覆盖）。
-- 预订占用由 camp_pitch_bookings 实时推导，本表只存「人工覆盖」与「价目覆盖」，避免和真实预订混算。
CREATE TABLE IF NOT EXISTS camp_pitch_status (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  camp_id INTEGER NOT NULL DEFAULT 0,  -- 所属营地（支持多营地各自房态）
  pitch_id INTEGER NOT NULL,
  day TEXT NOT NULL,                  -- 日期 YYYY-MM-DD
  status TEXT NOT NULL DEFAULT 'available',  -- available/blocked(维护或封场)
  price_override REAL,                -- 该日价格覆盖（可选）
  note TEXT,
  UNIQUE(club_id,camp_id,pitch_id,day),
  FOREIGN KEY(club_id) REFERENCES clubs(id),
  FOREIGN KEY(pitch_id) REFERENCES camp_pitches(id)
);
CREATE INDEX IF NOT EXISTS idx_camp_status_pitch_day ON camp_pitch_status(camp_id,pitch_id,day);

-- 营位预订（酒店式跨日锁：check_out-check_in=晚数；日间营 check_in==check_out）
CREATE TABLE IF NOT EXISTS camp_pitch_bookings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  camp_id INTEGER NOT NULL DEFAULT 0,
  pitch_id INTEGER NOT NULL,
  check_in TEXT NOT NULL,             -- 入住日 YYYY-MM-DD
  check_out TEXT NOT NULL,            -- 退房日 YYYY-MM-DD（过夜：晚数=check_out-check_in）
  is_day_use INTEGER NOT NULL DEFAULT 0,    -- 1=日间营（仅单日，check_in==check_out）
  guest_name TEXT,
  guest_phone TEXT,
  qty INTEGER NOT NULL DEFAULT 1,     -- 同号位一次订几顶/几间
  nights INTEGER NOT NULL DEFAULT 1,  -- 晚数（日间=1）
  payable REAL NOT NULL DEFAULT 0,    -- 营位费（不含押金）
  deposit REAL NOT NULL DEFAULT 0,    -- 押金（暂扣，归还冲抵）
  total REAL NOT NULL DEFAULT 0,      -- payable+deposit
  status TEXT NOT NULL DEFAULT 'pending',   -- pending/paid/cancelled/checked_in/checked_out
  order_id INTEGER,                   -- 关联统一结算订单（club 域）
  camp_order_id INTEGER,              -- v3：关联 camp_orders.id（统一商品订单）
  assigned_units_json TEXT,           -- #832：实际分配的单元编号（如 ["A003"]），null=未分配
  user_id INTEGER,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(club_id) REFERENCES clubs(id),
  FOREIGN KEY(pitch_id) REFERENCES camp_pitches(id)
);
CREATE INDEX IF NOT EXISTS idx_camp_book_pitch ON camp_pitch_bookings(pitch_id,check_in,check_out);

-- 营地装备租赁（club 域，与平台商城 gear_orders 隔离；日租金×天数×数量+押金）
CREATE TABLE IF NOT EXISTS camp_rental_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  camp_id INTEGER NOT NULL DEFAULT 0,
  name TEXT NOT NULL,
  cover_url TEXT,
  description TEXT,
  daily_price REAL NOT NULL DEFAULT 0,  -- 日租金
  deposit REAL NOT NULL DEFAULT 0,       -- 押金
  available_qty INTEGER NOT NULL DEFAULT 0,  -- 可租数量（按日期区间占用，非固定资源）
  attributes_json TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  -- v3 商品详情增强（契约 §5）
  gallery_json TEXT,
  specs_json TEXT,
  facilities_json TEXT,
  policies_json TEXT,
  subtitle TEXT,
  detail_text TEXT,
  original_price REAL NOT NULL DEFAULT 0,
  unit_label TEXT,
  -- 2026-11-11 #822：自定义计费项数组 [{name,price,unit,unitLabel}]（按小时/按天/按次…）。
  -- 为空则沿用上面的 daily_price（日租金 × 天数 × 件数），老数据行为不变。
  pricing_json TEXT,
  -- v4.1 #810：产品级权益开关（默认全开=与旧行为一致）
  promo_enabled INTEGER NOT NULL DEFAULT 1,
  member_discount_enabled INTEGER NOT NULL DEFAULT 1,
  points_enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(club_id) REFERENCES clubs(id)
);
CREATE INDEX IF NOT EXISTS idx_camp_rental_club ON camp_rental_items(club_id);

-- 营地小站（club 自营零售，consumables；与平台商城 products 隔离）
CREATE TABLE IF NOT EXISTS camp_store_products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  camp_id INTEGER NOT NULL DEFAULT 0,
  name TEXT NOT NULL,
  cover_url TEXT,
  price REAL NOT NULL DEFAULT 0,
  stock INTEGER NOT NULL DEFAULT 0,
  category TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  -- v3 商品详情增强（契约 §5）
  gallery_json TEXT,
  specs_json TEXT,
  facilities_json TEXT,
  policies_json TEXT,
  subtitle TEXT,
  description TEXT,
  detail_text TEXT,
  original_price REAL NOT NULL DEFAULT 0,
  unit_label TEXT,
  -- v4.1 #810：产品级权益开关（默认全开=与旧行为一致）
  promo_enabled INTEGER NOT NULL DEFAULT 1,
  member_discount_enabled INTEGER NOT NULL DEFAULT 1,
  points_enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(club_id) REFERENCES clubs(id)
);
CREATE INDEX IF NOT EXISTS idx_camp_store_club ON camp_store_products(club_id);

-- 营地活动票（电子票+核销；entry_type=single/multi）
CREATE TABLE IF NOT EXISTS camp_activity_tickets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  camp_id INTEGER NOT NULL DEFAULT 0,
  title TEXT NOT NULL,
  event_date TEXT,
  price REAL NOT NULL DEFAULT 0,
  capacity INTEGER NOT NULL DEFAULT 0,
  sold INTEGER NOT NULL DEFAULT 0,
  entry_type TEXT NOT NULL DEFAULT 'single',  -- single(单次)/multi(多次)
  valid_from TEXT,
  valid_to TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(club_id) REFERENCES clubs(id)
);
CREATE INDEX IF NOT EXISTS idx_camp_ticket_club ON camp_activity_tickets(club_id);

-- ==========================================================================
-- 营地模块 v3（2026-11-11）：统一商品订单 + 会员权益打通 + 商品详情增强
-- 设计原则：**全部新增**，不删改上面任何一张已有表/列；旧 camp_pitch_bookings /
-- camp-checkout 链路完全保留，新前端统一走 camp_orders。活动票表保留但前端不再展示。
-- ==========================================================================

-- 营位/租赁/小站三个商品表的「详情增强」列：列表与详情接口统一按 §5 契约下发 camelCase 别名。
-- 老库由 db.py::_run_compat_migrations 逐列补齐（_ensure_column），新库在这里直接建。
CREATE TABLE IF NOT EXISTS camp_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  camp_id INTEGER NOT NULL DEFAULT 0,
  user_id INTEGER,
  order_no TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending_payment', -- pending_payment/paid/cancelled/expired
  goods_amount REAL NOT NULL DEFAULT 0,          -- 商品原价合计（不含押金）
  member_discount REAL NOT NULL DEFAULT 0,       -- 会员等级立减
  member_discount_rate REAL NOT NULL DEFAULT 0,  -- 成交折扣率（90=9折，0=未享折扣）
  club_points_used INTEGER NOT NULL DEFAULT 0,
  gear_points_used INTEGER NOT NULL DEFAULT 0,
  club_point_discount REAL NOT NULL DEFAULT 0,
  gear_point_discount REAL NOT NULL DEFAULT 0,
  voucher_discount REAL NOT NULL DEFAULT 0,
  voucher_codes_json TEXT NOT NULL DEFAULT '[]',
  payable REAL NOT NULL DEFAULT 0,               -- 折后商品现金应付
  deposit_amount REAL NOT NULL DEFAULT 0,        -- 押金（不参与折扣/积分抵扣）
  total REAL NOT NULL DEFAULT 0,                 -- payable + deposit_amount
  points_earned INTEGER NOT NULL DEFAULT 0,
  points_redeem_rate INTEGER NOT NULL DEFAULT 100,
  guest_name TEXT, guest_phone TEXT,
  redeem_code TEXT UNIQUE,                       -- v4.1 #812：核销码（8 位，去 0/O/1/I；工作人员扫码/输码核销）
  redeemed_at TEXT,                              -- 核销时间（核销后不可重复核销）
  redeemed_by TEXT,                              -- 核销操作人
  checkout_id TEXT,                              -- 关联 checkout_intents（积分/券 hold 的载体）
  quote_snapshot_json TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  paid_at TEXT, cancelled_at TEXT,
  FOREIGN KEY(club_id) REFERENCES clubs(id)
);
CREATE INDEX IF NOT EXISTS idx_camp_orders_club ON camp_orders(club_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_camp_orders_user ON camp_orders(club_id,user_id,created_at DESC);

CREATE TABLE IF NOT EXISTS camp_order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL,
  club_id INTEGER NOT NULL,
  kind TEXT NOT NULL,                  -- pitch(营位/房间) | rental(租用装备) | store(小站商品)
  ref_id INTEGER NOT NULL,
  title TEXT, cover_url TEXT, spec TEXT, unit_label TEXT,
  unit_price REAL NOT NULL DEFAULT 0,
  qty INTEGER NOT NULL DEFAULT 1,
  days INTEGER NOT NULL DEFAULT 1,
  check_in TEXT, check_out TEXT,
  is_day_use INTEGER NOT NULL DEFAULT 0,
  subtotal REAL NOT NULL DEFAULT 0,
  deposit REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending_payment',
  FOREIGN KEY(order_id) REFERENCES camp_orders(id)
);
CREATE INDEX IF NOT EXISTS idx_camp_order_items_order ON camp_order_items(order_id);
-- 租赁按日期区间占用数量：与营位房态同口径（pending 仅 30 分钟内占用）。
CREATE INDEX IF NOT EXISTS idx_camp_order_items_rental ON camp_order_items(kind,ref_id,check_in,check_out);


-- ===========================================================================
-- 营地 v4（2026-11-11）：素材工作台 / AI 图文详情 / 履约结算 / 券适用范围
-- 设计要点：营位 / 租赁 / 小站 / 营地档案四类对象共用同一套素材与 AI 生成链路，
-- 老板只上传照片 + 填一个文本框，结构化图文详情由模型生成后写回各对象的
-- ai_detail_json；gallery_json 仍是 C 端渲染真源，camp_media_assets 只存上传元数据。
-- ===========================================================================

CREATE TABLE IF NOT EXISTS camp_media_assets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  target_kind TEXT NOT NULL,          -- profile | pitch | rental | store
  target_id INTEGER NOT NULL DEFAULT 0,
  url TEXT NOT NULL,                  -- 落库形状 /static/uploads/{club}/camp/{uuid}{ext}
  preview TEXT,                       -- 俱乐部域代理预览（生产 /static 被网关挡）
  ratio TEXT NOT NULL DEFAULT '4:3',  -- 裁剪比例：4:3 头图 / 1:1 商品图 / 16:9 宽幅
  width INTEGER NOT NULL DEFAULT 0,
  height INTEGER NOT NULL DEFAULT 0,
  bytes INTEGER NOT NULL DEFAULT 0,
  -- #813 手动裁剪 / 自动适配：url 是裁剪成品，src_url 保留原图供二次重裁；
  -- crop_json = 归一化裁剪框 [x,y,w,h]（0~1），focal_x/y 是 C 端 object-position 焦点。
  src_url TEXT,
  crop_json TEXT,
  focal_x REAL NOT NULL DEFAULT 0.5,
  focal_y REAL NOT NULL DEFAULT 0.5,
  auto_fit INTEGER NOT NULL DEFAULT 0,
  rev INTEGER NOT NULL DEFAULT 1,     -- 每次重裁 +1，用于给 URL 加 ?r= 破缓存
  sort_no INTEGER NOT NULL DEFAULT 0,
  is_cover INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_camp_media_target ON camp_media_assets(club_id,target_kind,target_id,sort_no);
-- 每个对象最多 5 张：应用层强校验 + 唯一序号约束双层兜底。
CREATE UNIQUE INDEX IF NOT EXISTS uq_camp_media_slot ON camp_media_assets(club_id,target_kind,target_id,sort_no);

CREATE TABLE IF NOT EXISTS camp_detail_jobs (
  id TEXT PRIMARY KEY,
  club_id INTEGER NOT NULL,
  target_kind TEXT NOT NULL,          -- profile | pitch | rental | store
  target_id INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',   -- queued | running | done | failed
  source_text TEXT,                   -- 老板填的那一个文本框（照片/文件/规则说明）
  media_json TEXT NOT NULL DEFAULT '[]',
  template_id TEXT NOT NULL DEFAULT 'classic',  -- #814 版式模板 id
  result_json TEXT,                   -- 模型产出的结构化图文详情（含 media[] / templateId / visualSummary）
  error TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  finished_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_camp_detail_jobs_club ON camp_detail_jobs(club_id,status,created_at DESC);

-- #814 上传的参考资料图片：落盘在 static/uploads/{club}/camp_src/，
-- 只有登记进这张表，C 端 /camp-src-file/ 代理才会放行（绝不对 uploads 通配开放）。
CREATE TABLE IF NOT EXISTS camp_ai_source_assets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  target_kind TEXT NOT NULL,
  target_id INTEGER NOT NULL,
  job_id TEXT,
  url TEXT NOT NULL,                  -- /static/uploads/{club}/camp_src/{batch}/{file}
  name TEXT,
  kind TEXT NOT NULL DEFAULT 'image',
  caption TEXT,                       -- 系统对画面的真实观察（不是文件名）
  tags_json TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_camp_src_url ON camp_ai_source_assets(club_id,url);
CREATE INDEX IF NOT EXISTS idx_camp_src_target ON camp_ai_source_assets(club_id,target_kind,target_id);

-- #814 模板学习样本：每次生成留一条，供后续按版式实际使用情况迭代模板库。
CREATE TABLE IF NOT EXISTS camp_ai_template_samples (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  target_kind TEXT NOT NULL,
  target_id INTEGER NOT NULL,
  template_id TEXT NOT NULL,
  job_id TEXT,
  media_count INTEGER NOT NULL DEFAULT 0,
  summary TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_camp_tpl_samples ON camp_ai_template_samples(club_id,template_id,created_at DESC);


-- ===========================================================================
-- #858 优惠邀请 · 邀请奖励（2026-11-12）：三 Tab（基本设置 / 分享设置 / 邀请记录）。
-- 双边权益：被邀请人领券 → 邀请人得奖励券（可与被邀请人券不同）+ 邀请人额外活动积分。
-- 旧的 clubs.referral_coupon_benefit_id 仅作降级兼容：未开启本模块时沿用（双方同券）。
-- ===========================================================================
CREATE TABLE IF NOT EXISTS invite_reward_settings (
  club_id INTEGER PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 0,
  invitee_benefit_id INTEGER,            -- 被邀请人领的券（本俱乐部活动券）
  inviter_benefit_id INTEGER,            -- 邀请人奖励券（NULL = 与被邀请人相同）
  inviter_points INTEGER NOT NULL DEFAULT 0,  -- 邀请人额外活动积分（100 分 = ¥1，成本俱乐部承担）
  share_title TEXT,                       -- 分享卡片标题
  share_desc TEXT,                        -- 分享卡片副文案
  share_image_key TEXT NOT NULL DEFAULT 'sunrise',  -- 分享卡配图（复用券面模板 key）
  updated_at TEXT,
  FOREIGN KEY(club_id) REFERENCES clubs(id),
  FOREIGN KEY(invitee_benefit_id) REFERENCES member_benefits(id),
  FOREIGN KEY(inviter_benefit_id) REFERENCES member_benefits(id)
);

CREATE TABLE IF NOT EXISTS invite_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  inviter_user_id INTEGER NOT NULL,       -- 邀请人
  invitee_user_id INTEGER NOT NULL,       -- 被邀请人
  invite_code TEXT,                       -- 本次使用的邀请码
  invitee_redemption_id INTEGER,          -- 被邀请人领券记录（benefit_redemptions.id）
  inviter_redemption_id INTEGER,          -- 邀请人奖励券记录
  inviter_points_awarded INTEGER NOT NULL DEFAULT 0,  -- 邀请人实得活动积分
  status TEXT NOT NULL DEFAULT 'done',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(club_id) REFERENCES clubs(id)
);
CREATE INDEX IF NOT EXISTS idx_invite_records_club ON invite_records(club_id, created_at DESC);

-- #877 C 端「删除订单」软隐藏：只影响该用户的 C 端列表，后台 / 财务 / 核销数据完全不动。
-- 与营地订单 status='deleted' 的软删不同，这里按用户维度隔离且可通过 DELETE 恢复。
CREATE TABLE IF NOT EXISTS user_hidden_orders (
  user_id INTEGER NOT NULL,
  order_kind TEXT NOT NULL DEFAULT 'activity',
  order_id INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(user_id,order_kind,order_id)
);

-- 2026-11-13 P0-1 统一营销活动引擎：所有营销玩法收敛到一张通用表 + 类型专属 rules_json。
-- 新增玩法只填配置、不新建表。owner_type=CLUB 仅对本俱乐部生效；PLATFORM 对所有俱乐部生效。
CREATE TABLE IF NOT EXISTS marketing_campaigns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_type TEXT NOT NULL DEFAULT 'CLUB',
  owner_club_id INTEGER,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'DRAFT',
  schedule_json TEXT,
  scope_json TEXT,
  rules_json TEXT,
  stats_json TEXT,
  created_by INTEGER,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_mc_club_status ON marketing_campaigns(owner_club_id, status);
CREATE INDEX IF NOT EXISTS idx_mc_platform ON marketing_campaigns(owner_type, status);

-- 2026-11-13 P0-2 低代码界面装修器：通用页面布局表。components 数组（JSON）由
-- clubos_domain/page_layout.py 负责归一化与公开渲染；page_key 区分 club_home / activity_detail。
CREATE TABLE IF NOT EXISTS page_layouts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  page_key TEXT NOT NULL,
  title TEXT,
  status TEXT NOT NULL DEFAULT 'DRAFT',
  schema_json TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  UNIQUE(club_id, page_key)
);
CREATE INDEX IF NOT EXISTS idx_pl_club_page ON page_layouts(club_id, page_key);
CREATE INDEX IF NOT EXISTS idx_pl_club_status ON page_layouts(club_id, status);

-- 2026-11-13 P0-3 门店/基地/分队实体：把"门店"从权限维度升级为可配置真实实体，
-- 作为活动/营销活动/商品/权益的门店维度统一挂靠点。is_default=1 的门店即俱乐部主店。
CREATE TABLE IF NOT EXISTS stores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  address TEXT,
  phone TEXT,
  geo_json TEXT,
  hours_json TEXT,
  notice_json TEXT,
  is_default INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_stores_club ON stores(club_id, status);

-- 2026-11-13 P0-4 通知通道抽象 + 模板：渠道可配 wechat/email/sms/inapp，模板按业务 code 带 {{变量}}；
-- inapp_messages 是站内信收件箱。club_id=0 的模板视为平台级默认。
CREATE TABLE IF NOT EXISTS notification_channels (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  type TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 0,
  config_json TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  UNIQUE(club_id, type)
);
CREATE TABLE IF NOT EXISTS notification_templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL DEFAULT 0,
  code TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'inapp',
  title TEXT,
  body TEXT,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS inapp_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  club_id INTEGER NOT NULL,
  code TEXT,
  title TEXT,
  body TEXT,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_nc_club ON notification_channels(club_id, type);
CREATE INDEX IF NOT EXISTS idx_nt_code_club ON notification_templates(code, club_id);
CREATE INDEX IF NOT EXISTS idx_im_user ON inapp_messages(user_id, is_read);

-- 2026-11-13 P1-1 会员储值账户：真金白银预存余额，金额一律以「分」INTEGER 存储。
-- 沿用 ai_credit_accounts/ledger 范式；ledger 额外带 balance_after_cents 余额快照便于对账。
-- 俱乐部未配置 stored_value_config 行 = 未开启储值（不影响任何既有链路）。
CREATE TABLE IF NOT EXISTS stored_value_config (
  club_id INTEGER PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 0,
  allow_activity_pay INTEGER NOT NULL DEFAULT 1,
  max_pay_ratio INTEGER NOT NULL DEFAULT 100,
  min_recharge_cents INTEGER NOT NULL DEFAULT 0,
  rules_json TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT
);
CREATE TABLE IF NOT EXISTS stored_value_accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  balance_cents INTEGER NOT NULL DEFAULT 0,
  total_recharged_cents INTEGER NOT NULL DEFAULT 0,
  total_bonus_cents INTEGER NOT NULL DEFAULT 0,
  total_spent_cents INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT,
  UNIQUE(club_id, user_id)
);
CREATE TABLE IF NOT EXISTS stored_value_recharges (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  amount_cents INTEGER NOT NULL,
  bonus_cents INTEGER NOT NULL DEFAULT 0,
  total_cents INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING',
  rule_label TEXT,
  operator TEXT,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  confirmed_at TEXT
);
CREATE TABLE IF NOT EXISTS stored_value_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  type TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  balance_after_cents INTEGER NOT NULL,
  source_type TEXT,
  source_id TEXT,
  operator TEXT,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_sva_club ON stored_value_accounts(club_id, balance_cents);
CREATE INDEX IF NOT EXISTS idx_svr_club ON stored_value_recharges(club_id, status);
CREATE INDEX IF NOT EXISTS idx_svl_user ON stored_value_ledger(club_id, user_id, id);
-- 幂等闸门：同一业务单号在同一会员账户上只能记一次账（重复确认充值不会重复到账）。
CREATE UNIQUE INDEX IF NOT EXISTS idx_svl_idem
  ON stored_value_ledger(club_id, user_id, source_type, source_id)
  WHERE source_id IS NOT NULL;

-- ── P1-2 互动玩法（签到 / 抽奖 / 集章）──────────────────────────────
-- 无配置行 = 该玩法未开启；config_json 存玩法专属规则（签到档位 / 奖品池 / 集章动作）。
CREATE TABLE IF NOT EXISTS engagement_configs (
  club_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 0,
  config_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT,
  UNIQUE(club_id, kind)
);
-- 参与日志：biz_key 唯一保证「同一天重复点签到 / 重复抽同一序号」不会重复发奖。
CREATE TABLE IF NOT EXISTS engagement_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  biz_key TEXT NOT NULL,
  day_key TEXT,
  action TEXT,
  payload_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(club_id, kind, user_id, biz_key)
);
-- 发奖记录：POINTS 直接进 club_point_ledger（GRANTED），PRIZE 先 PENDING 待后台核销。
CREATE TABLE IF NOT EXISTS engagement_rewards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  log_id INTEGER,
  reward_type TEXT NOT NULL DEFAULT 'POINTS',
  points INTEGER NOT NULL DEFAULT 0,
  prize_id TEXT,
  prize_name TEXT,
  status TEXT NOT NULL DEFAULT 'GRANTED',
  source_key TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  fulfilled_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_egl_club ON engagement_logs(club_id, kind, id);
CREATE INDEX IF NOT EXISTS idx_egl_user ON engagement_logs(club_id, user_id, day_key);
CREATE INDEX IF NOT EXISTS idx_egr_club ON engagement_rewards(club_id, status, id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_egr_idem
  ON engagement_rewards(club_id, kind, user_id, source_key)
  WHERE source_key IS NOT NULL;

-- ── P1-3 拼团（团购成团）──────────────────────────────────────────
-- 金额均以「分」INTEGER 存储（_cents 后缀）；起止时间用秒级时间戳，团过期惰性判定。
CREATE TABLE IF NOT EXISTS group_buy_campaigns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  activity_id INTEGER,
  title TEXT NOT NULL,
  required_people INTEGER NOT NULL DEFAULT 3,
  group_price_cents INTEGER NOT NULL,
  original_price_cents INTEGER NOT NULL DEFAULT 0,
  duration_hours INTEGER NOT NULL DEFAULT 24,
  max_teams INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'DRAFT',
  start_at INTEGER,
  end_at INTEGER,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT
);
CREATE TABLE IF NOT EXISTS group_buy_teams (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  campaign_id INTEGER NOT NULL,
  club_id INTEGER NOT NULL,
  activity_id INTEGER,
  leader_user_id INTEGER NOT NULL,
  required_people INTEGER NOT NULL DEFAULT 3,
  price_cents INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN',
  member_count INTEGER NOT NULL DEFAULT 1,
  expire_at INTEGER,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT
);
CREATE TABLE IF NOT EXISTS group_buy_members (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  team_id INTEGER NOT NULL,
  club_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  role TEXT NOT NULL DEFAULT 'MEMBER',
  price_cents INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'JOINED',
  joined_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(team_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_gbc_club ON group_buy_campaigns(club_id, status);
CREATE INDEX IF NOT EXISTS idx_gbt_club ON group_buy_teams(club_id, status, id);
CREATE INDEX IF NOT EXISTS idx_gbt_camp ON group_buy_teams(campaign_id, status);
CREATE INDEX IF NOT EXISTS idx_gbm_team ON group_buy_members(team_id, user_id);

-- ── P1-4 设置中枢（统一配置入口）────────────────────────────────────
-- 只存「通用偏好」与「已接线模块的总开关覆盖」；各模块真实配置仍在各自的表里，
-- 中枢通过只读探测聚合状态，绝不复制或回写。club_id=0 的行是平台级默认值。
CREATE TABLE IF NOT EXISTS settings_hub_values (
  club_id INTEGER NOT NULL,
  key TEXT NOT NULL,
  value_json TEXT,
  updated_at TEXT,
  UNIQUE(club_id, key)
);
CREATE TABLE IF NOT EXISTS settings_hub_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  key TEXT NOT NULL,
  old_value_json TEXT,
  new_value_json TEXT,
  action TEXT NOT NULL DEFAULT 'SET',
  operator TEXT,
  note TEXT,
  created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_shv_key ON settings_hub_values(key, club_id);
CREATE INDEX IF NOT EXISTS idx_sha_club ON settings_hub_audit(club_id, id);

-- ── P1-5 功能路由表（v0.41）────────────────────────────────────────────────
-- 注册表是代码常量（clubos_domain/route_registry.py），不落库；这里只存俱乐部级
-- 「编排覆盖」（隐藏 / 排序 / 改名 / 图标 / 自定义外链）与变更审计。
-- 可用性联动复用 settings_hub 模块开关 + clubs.module_switches_json，不复制状态。
CREATE TABLE IF NOT EXISTS route_overrides (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  scope TEXT NOT NULL,
  route_key TEXT NOT NULL,
  hidden INTEGER,                 -- NULL=未覆盖 / 0=显式显示 / 1=显式隐藏（三态，避免只改排序就放出默认隐藏项）
  sort_order INTEGER,
  label TEXT,
  icon TEXT,
  custom_url TEXT,
  updated_at TEXT,
  UNIQUE(club_id, scope, route_key)
);
CREATE TABLE IF NOT EXISTS route_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  scope TEXT NOT NULL,
  route_key TEXT,
  action TEXT NOT NULL DEFAULT 'SET',
  detail_json TEXT,
  operator TEXT,
  created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_ro_club ON route_overrides(club_id, scope);
CREATE INDEX IF NOT EXISTS idx_ra_club ON route_audit(club_id, id);

-- ── P2-1 分销员（v0.42）──────────────────────────────────────────────────────
-- 口径隔离：commission_ledger 是「平台↔俱乐部」装备订单佣金（无 user_id），
-- invite_records 是「一次性拉新奖励」；这里是第三套「俱乐部↔推广员」持续返佣。
-- 金额一律整数「分」，费率一律 basis points；不写既有佣金表、不改 checkout。
CREATE TABLE IF NOT EXISTS affiliate_configs (
  club_id INTEGER PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 0,
  config_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT
);
CREATE TABLE IF NOT EXISTS affiliate_members (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  code TEXT NOT NULL,
  level TEXT,
  rate_bp_override INTEGER,
  status TEXT NOT NULL DEFAULT 'PENDING',
  note TEXT,
  total_orders INTEGER NOT NULL DEFAULT 0,
  total_amount_cents INTEGER NOT NULL DEFAULT 0,
  total_commission_cents INTEGER NOT NULL DEFAULT 0,
  settled_cents INTEGER NOT NULL DEFAULT 0,
  created_at TEXT,
  UNIQUE(club_id, user_id),
  UNIQUE(code)
);
CREATE TABLE IF NOT EXISTS affiliate_bindings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  affiliate_user_id INTEGER NOT NULL,
  invitee_user_id INTEGER NOT NULL,
  code TEXT,
  channel TEXT NOT NULL DEFAULT 'code',
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  created_at TEXT,
  expires_at TEXT,
  UNIQUE(club_id, invitee_user_id)
);
CREATE TABLE IF NOT EXISTS affiliate_commissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  affiliate_user_id INTEGER NOT NULL,
  invitee_user_id INTEGER NOT NULL,
  binding_id INTEGER,
  order_type TEXT NOT NULL,
  order_id TEXT NOT NULL,
  order_amount_cents INTEGER NOT NULL DEFAULT 0,
  rate_bp INTEGER NOT NULL DEFAULT 0,
  commission_cents INTEGER NOT NULL DEFAULT 0,
  level_key TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING',
  created_at TEXT,
  available_at TEXT,
  settled_at TEXT,
  settlement_id TEXT,
  reversed_at TEXT,
  UNIQUE(club_id, order_type, order_id, affiliate_user_id)
);
CREATE TABLE IF NOT EXISTS affiliate_settlements (
  id TEXT PRIMARY KEY,
  club_id INTEGER NOT NULL,
  affiliate_user_id INTEGER NOT NULL,
  gross_cents INTEGER NOT NULL DEFAULT 0,
  entry_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'GENERATED',
  payment_ref TEXT,
  created_at TEXT,
  paid_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_afm_club ON affiliate_members(club_id, status);
CREATE INDEX IF NOT EXISTS idx_afb_aff ON affiliate_bindings(club_id, affiliate_user_id);
CREATE INDEX IF NOT EXISTS idx_afc_due ON affiliate_commissions(club_id, affiliate_user_id, status);
CREATE INDEX IF NOT EXISTS idx_afc_order ON affiliate_commissions(club_id, order_type, order_id);
CREATE INDEX IF NOT EXISTS idx_afs_club ON affiliate_settlements(club_id, created_at);

-- ── P2-2 礼品卡（v0.43）──────────────────────────────────────────────────────
-- 口径隔离：stored_value_* 是会员充值储值，club_points_balance / gear_point_accounts
-- 是积分点数；礼品卡是「预付卡密兑换出来的独立余额」，只写 gift_card_*。
-- 金额一律整数「分」；流水带 balance_after_cents 快照与幂等唯一索引。
-- 卡密全局唯一；卡自带 valid_* 供展示/导出，兑换时批次有效期同样是硬闸门
-- （后台事后收紧批次不能让已发旧卡绕过）。
-- 不接入 checkout / payable：核销由订单完成后显式端点触发。
CREATE TABLE IF NOT EXISTS gift_card_configs (
  club_id INTEGER PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 0,
  config_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT
);
CREATE TABLE IF NOT EXISTS gift_card_batches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  face_cents INTEGER NOT NULL DEFAULT 0,
  plan_count INTEGER NOT NULL DEFAULT 0,
  valid_from TEXT,
  valid_until TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  note TEXT,
  created_at TEXT,
  created_by TEXT
);
CREATE TABLE IF NOT EXISTS gift_card_cards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  batch_id INTEGER NOT NULL,
  code TEXT NOT NULL,
  face_cents INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  user_id INTEGER,
  redeemed_at TEXT,
  valid_from TEXT,
  valid_until TEXT,
  note TEXT,
  created_at TEXT,
  UNIQUE(code)
);
CREATE TABLE IF NOT EXISTS gift_card_accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  balance_cents INTEGER NOT NULL DEFAULT 0,
  total_redeemed_cents INTEGER NOT NULL DEFAULT 0,
  total_consumed_cents INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  created_at TEXT,
  updated_at TEXT,
  UNIQUE(club_id, user_id)
);
CREATE TABLE IF NOT EXISTS gift_card_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  type TEXT NOT NULL,
  amount_cents INTEGER NOT NULL DEFAULT 0,
  balance_after_cents INTEGER NOT NULL DEFAULT 0,
  source_type TEXT,
  source_id TEXT,
  card_id INTEGER,
  operator TEXT,
  note TEXT,
  created_at TEXT,
  UNIQUE(club_id, user_id, source_type, source_id)
);
CREATE INDEX IF NOT EXISTS idx_gcb_club ON gift_card_batches(club_id, status);
CREATE INDEX IF NOT EXISTS idx_gcc_batch ON gift_card_cards(batch_id);
CREATE INDEX IF NOT EXISTS idx_gcc_club ON gift_card_cards(club_id, status);
CREATE INDEX IF NOT EXISTS idx_gcc_user ON gift_card_cards(club_id, user_id);
CREATE INDEX IF NOT EXISTS idx_gca_club ON gift_card_accounts(club_id, balance_cents);
CREATE INDEX IF NOT EXISTS idx_gcl_user ON gift_card_ledger(club_id, user_id, id);
CREATE INDEX IF NOT EXISTS idx_gcl_src ON gift_card_ledger(club_id, source_type, source_id);


-- ── P2-3 小程序对接桥接层（2026-11-13）──────────────────────────────────────
-- 只存「桥接编排」：启动配置、能力→小程序原生页绑定、就绪度检查快照、变更审计。
-- 小程序认证资料仍以 club_miniprogram 为唯一真相；登录密钥不入库（环境变量）。
-- hidden 三态：NULL=未覆盖 / 0=显式显示 / 1=显式隐藏（与 P1-5 路由表一致）。
CREATE TABLE IF NOT EXISTS miniprogram_bridge_config (
  club_id INTEGER PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 1,
  config_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT,
  updated_by TEXT
);
CREATE TABLE IF NOT EXISTS miniprogram_bridge_bindings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  capability_key TEXT NOT NULL,
  page_path TEXT,
  enabled INTEGER NOT NULL DEFAULT 1,
  hidden INTEGER,
  sort_order INTEGER NOT NULL DEFAULT 0,
  note TEXT,
  updated_at TEXT,
  updated_by TEXT,
  UNIQUE(club_id, capability_key)
);
CREATE TABLE IF NOT EXISTS miniprogram_bridge_checks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  ready INTEGER NOT NULL DEFAULT 0,
  score INTEGER NOT NULL DEFAULT 0,
  level TEXT,
  missing_json TEXT,
  detail_json TEXT,
  operator TEXT,
  created_at TEXT
);
CREATE TABLE IF NOT EXISTS miniprogram_bridge_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  action TEXT NOT NULL,
  detail_json TEXT,
  operator TEXT,
  created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_mpbb_club ON miniprogram_bridge_bindings(club_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_mpbc_club ON miniprogram_bridge_checks(club_id, id);
CREATE INDEX IF NOT EXISTS idx_mpba_club ON miniprogram_bridge_audit(club_id, id);

-- ── P3 结算编排（2026-11-13）────────────────────────────────────────────────
-- 只有显式带 settlement 参数的下单才写这里；礼品卡余额 / 佣金流水不复制。
-- DDL 单一真相：clubos_domain/checkout_settlement.py::ensure_tables

CREATE TABLE IF NOT EXISTS checkout_settlements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  checkout_id TEXT NOT NULL UNIQUE,
  club_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  kind TEXT NOT NULL DEFAULT 'activity',
  status TEXT NOT NULL DEFAULT 'RESERVED',
  order_amount_cents INTEGER NOT NULL DEFAULT 0,
  cash_before_cents INTEGER NOT NULL DEFAULT 0,
  group_buy_cents INTEGER NOT NULL DEFAULT 0,
  gift_card_cents INTEGER NOT NULL DEFAULT 0,
  cash_after_cents INTEGER NOT NULL DEFAULT 0,
  group_buy_json TEXT,
  commission_enabled INTEGER NOT NULL DEFAULT 0,
  commission_cents INTEGER NOT NULL DEFAULT 0,
  commission_reason TEXT,
  registration_id INTEGER,
  request_json TEXT,
  detail_json TEXT,
  operator TEXT,
  created_at TEXT,
  updated_at TEXT,
  settled_at TEXT
);
CREATE TABLE IF NOT EXISTS checkout_settlement_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  checkout_id TEXT NOT NULL,
  club_id INTEGER NOT NULL,
  event_type TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT,
  detail_json TEXT,
  operator TEXT,
  created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_css_club ON checkout_settlements(club_id, id);
CREATE INDEX IF NOT EXISTS idx_css_status ON checkout_settlements(status, id);
CREATE INDEX IF NOT EXISTS idx_cse_checkout ON checkout_settlement_events(checkout_id, id);
CREATE INDEX IF NOT EXISTS idx_cse_club ON checkout_settlement_events(club_id, id);

-- ===========================================================================
-- P6 营销赠送发放闭环（2026-11-13）：BUY_GIFT / INVITE 赠品发放幂等日志
-- 以 (club_id, campaign_id, order_id, gift_type) 唯一约束保证同一活动 + 同一订单 +
-- 同一赠品类型只发一次；成交回调重复触发不重复发放积分 / 礼品卡额度 / 券。
-- ===========================================================================
CREATE TABLE IF NOT EXISTS campaign_grant_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  campaign_id INTEGER NOT NULL,
  order_id TEXT NOT NULL,
  gift_type TEXT NOT NULL,
  copies INTEGER NOT NULL DEFAULT 1,
  user_id INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(club_id, campaign_id, order_id, gift_type)
);
CREATE INDEX IF NOT EXISTS idx_cgl_club_order ON campaign_grant_log(club_id, order_id, gift_type);

-- 后台「订单信息」统一操作留痕：改价 / 代客补资料 / 变更参加人 / 线下退款登记。
-- 不改动原订单的支付快照；每一笔人工干预都能倒查操作前后、操作人和原因。
CREATE TABLE IF NOT EXISTS club_order_admin_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL,
  order_kind TEXT NOT NULL,
  order_id INTEGER NOT NULL,
  action TEXT NOT NULL,
  before_json TEXT,
  after_json TEXT,
  reason TEXT,
  actor TEXT NOT NULL DEFAULT 'club',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_order_admin_logs_order ON club_order_admin_logs(club_id, order_kind, order_id, id DESC);


-- ─────────────────────────────────────────────────────────────────────────────
-- 装备积分兑换商城（2026-12-10）：由总平台统一经营管理，C 端用「装备积分」兑换。
-- 与俱乐部活动积分商城（points_mall_*）同构，但无 club_id —— 平台是唯一经营者，
-- 商品全局一份，兑换扣 gear_point_accounts.balance 并写 gear_point_ledger。
-- 注意：商城兑换是固定积分标价，不受 gear_points_redeem_rate 与抵用总开关影响
--（口径见 ACTIVITY_POINTS_POLICY.md「积分商城 points_cost 是固定积分标价」）。
CREATE TABLE IF NOT EXISTS gear_mall_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_type TEXT NOT NULL DEFAULT 'goods',     -- goods=实物 / service=服务
  title TEXT NOT NULL,
  description TEXT,
  image_url TEXT,
  gear_points_cost INTEGER NOT NULL DEFAULT 0, -- 所需装备积分
  stock INTEGER,                               -- NULL = 不限库存
  status TEXT NOT NULL DEFAULT 'active',
  sort INTEGER NOT NULL DEFAULT 0,
  extra_price REAL NOT NULL DEFAULT 0,         -- 2026-12-10 参考截图改版：额外价格（元）
  per_user_limit INTEGER,                      -- 每人限购件数（NULL = 不限）
  pickup_self INTEGER NOT NULL DEFAULT 1,      -- 领取方式：上门自取
  pickup_mail INTEGER NOT NULL DEFAULT 1,      -- 领取方式：邮寄
  detail_html TEXT,                            -- 商品详情富文本
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_gear_mall_items_status ON gear_mall_items(status,sort);

CREATE TABLE IF NOT EXISTS gear_mall_redemptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id INTEGER NOT NULL,
  item_title TEXT NOT NULL,
  item_type TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  points_spent INTEGER NOT NULL DEFAULT 0,
  code TEXT UNIQUE,                            -- 核销码（GM- 开头）
  status TEXT NOT NULL DEFAULT 'issued',       -- issued=待核销 / verified=已核销
  verified_at TEXT,
  verified_by TEXT,
  ship_name TEXT,                              -- 2026-12-10 实物邮寄：兑换时快照的收货人
  ship_phone TEXT,
  ship_address TEXT,
  pickup TEXT,                                 -- 领取方式快照：mail=邮寄 / self=上门自取（goods 类）
  extra_price REAL NOT NULL DEFAULT 0,         -- 额外价格快照（元）
  checkout_id TEXT,                            -- 2026-12-14 额外付费支付：锚定支付结算单（幂等/审计）
  tracking_no TEXT,                            -- 2026-12-14 履约闭环：实物发货物流单号（C 端详情可见）
  shipped_at TEXT,                             -- 2026-12-14 履约闭环：发货时间（status='shipped' 时有值）
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(item_id) REFERENCES gear_mall_items(id),
  FOREIGN KEY(user_id) REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_gear_mall_redemptions_user ON gear_mall_redemptions(user_id,created_at DESC);
