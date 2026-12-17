-- ============================================================================
-- Global Multi-Category E-Commerce Platform — Complete PostgreSQL Schema
-- Supports 8 categories with dynamic JSONB attribute schemas, multi-variant
-- SKUs, inventory audit logging, INR orders, Razorpay payments,
-- Cloudflare R2 media keys, reviews, Q&A, and order tracking history.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. ENUMS
-- ----------------------------------------------------------------------------
CREATE TYPE user_role AS ENUM ('CUSTOMER', 'ADMIN');
CREATE TYPE product_status AS ENUM ('DRAFT', 'ACTIVE', 'ARCHIVED');
CREATE TYPE order_status AS ENUM (
  'ORDER_PLACED',
  'PACKED',
  'SHIPPED',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED'
);
CREATE TYPE payment_provider AS ENUM ('RAZORPAY');
CREATE TYPE payment_status AS ENUM ('PENDING', 'PAID', 'FAILED', 'REFUNDED');
CREATE TYPE hero_link_type AS ENUM ('CATEGORY', 'BRAND', 'PRODUCTS');
CREATE TYPE inventory_change_type AS ENUM (
  'INITIAL_STOCK',
  'RESTOCK',
  'ORDER_RESERVED',
  'ORDER_FULFILLED',
  'ORDER_CANCELLED',
  'MANUAL_ADJUSTMENT'
);

-- ----------------------------------------------------------------------------
-- 2. USERS & ADDRESSES
-- ----------------------------------------------------------------------------
CREATE TABLE users (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email           VARCHAR(255) NOT NULL UNIQUE,
  password_hash   VARCHAR(255) NOT NULL,
  full_name       VARCHAR(160) NOT NULL,
  phone           VARCHAR(40),
  role            user_role NOT NULL DEFAULT 'CUSTOMER',
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_users_role ON users(role);

CREATE TABLE user_addresses (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label           VARCHAR(60) NOT NULL DEFAULT 'Home',
  full_name       VARCHAR(160) NOT NULL,
  phone           VARCHAR(40) NOT NULL,
  address_line_1  VARCHAR(255) NOT NULL,
  address_line_2  VARCHAR(255),
  city            VARCHAR(120) NOT NULL,
  state_province  VARCHAR(120) NOT NULL,
  postal_code     VARCHAR(30),
  country_code    CHAR(2) NOT NULL DEFAULT 'IN',
  is_default      BOOLEAN NOT NULL DEFAULT FALSE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_user_addresses_user ON user_addresses(user_id);

-- ----------------------------------------------------------------------------
-- 3. CATEGORIES & DYNAMIC ATTRIBUTE SCHEMAS
-- ----------------------------------------------------------------------------
-- attribute_schema JSONB format:
-- [
--   {
--     "key": "ram",
--     "label": "RAM",
--     "type": "select" | "text" | "number" | "boolean" | "multiselect",
--     "options": ["8 GB", "16 GB", "32 GB"],
--     "required": true,
--     "variantAxis": true,
--     "group": "Performance"
--   }
-- ]
CREATE TABLE categories (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name              VARCHAR(100) NOT NULL UNIQUE,
  slug              VARCHAR(120) NOT NULL UNIQUE,
  description       TEXT,
  icon_name         VARCHAR(60),
  image_url         TEXT,
  attribute_schema  JSONB NOT NULL DEFAULT '[]'::jsonb,
  display_order     INTEGER NOT NULL DEFAULT 0,
  is_active         BOOLEAN NOT NULL DEFAULT TRUE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_categories_order ON categories(display_order);

CREATE TABLE subcategories (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id       UUID NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  name              VARCHAR(100) NOT NULL,
  slug              VARCHAR(120) NOT NULL UNIQUE,
  description       TEXT,
  attribute_schema  JSONB NOT NULL DEFAULT '[]'::jsonb,
  display_order     INTEGER NOT NULL DEFAULT 0,
  is_active         BOOLEAN NOT NULL DEFAULT TRUE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_subcategories_category ON subcategories(category_id, display_order);

-- ----------------------------------------------------------------------------
-- 4. PRODUCTS, IMAGES, VARIANTS & INVENTORY LOGS
-- ----------------------------------------------------------------------------
CREATE TABLE products (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id         UUID NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  subcategory_id      UUID REFERENCES subcategories(id) ON DELETE SET NULL,
  title               VARCHAR(220) NOT NULL,
  slug                VARCHAR(240) NOT NULL UNIQUE,
  brand               VARCHAR(120) NOT NULL,
  short_description   VARCHAR(400) NOT NULL,
  description         TEXT NOT NULL,
  base_price_cents    INTEGER NOT NULL CHECK (base_price_cents >= 0),
  compare_at_cents    INTEGER CHECK (compare_at_cents IS NULL OR compare_at_cents >= 0),
  currency            CHAR(3) NOT NULL DEFAULT 'INR',
  status              product_status NOT NULL DEFAULT 'ACTIVE',
  -- Category-specific structured specs (e.g., {"author": "...", "isbn": "...", "pages": 320})
  specifications      JSONB NOT NULL DEFAULT '{}'::jsonb,
  -- Bullet-point highlights for A+ PDP section
  highlights          JSONB NOT NULL DEFAULT '[]'::jsonb,
  -- "What's in the box" array
  whats_in_the_box    JSONB NOT NULL DEFAULT '[]'::jsonb,
  -- Rich A+ content blocks [{title, body, imageUrl, layout}]
  a_plus_content      JSONB NOT NULL DEFAULT '[]'::jsonb,
  return_policy_days  INTEGER NOT NULL DEFAULT 30,
  warranty_summary    VARCHAR(200),
  avg_rating          NUMERIC(3, 2) NOT NULL DEFAULT 0.00,
  review_count        INTEGER NOT NULL DEFAULT 0,
  is_featured         BOOLEAN NOT NULL DEFAULT FALSE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_products_category ON products(category_id);
CREATE INDEX idx_products_status ON products(status);
CREATE INDEX idx_products_rating ON products(avg_rating DESC);
CREATE INDEX idx_products_specs_gin ON products USING GIN (specifications);

CREATE TABLE product_images (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id      UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  r2_key          VARCHAR(512) NOT NULL,
  url             TEXT NOT NULL,
  alt_text        VARCHAR(255) NOT NULL,
  sort_order      INTEGER NOT NULL DEFAULT 0,
  is_primary      BOOLEAN NOT NULL DEFAULT FALSE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_product_images_product ON product_images(product_id, sort_order);

CREATE TABLE product_variants (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id           UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  sku                  VARCHAR(80) NOT NULL UNIQUE,
  -- Variant axes e.g. {"size": "M", "color": "Navy"} or {"storage": "256 GB", "ram": "16 GB"}
  attributes           JSONB NOT NULL DEFAULT '{}'::jsonb,
  price_cents          INTEGER NOT NULL CHECK (price_cents >= 0),
  stock_quantity       INTEGER NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
  reserved_quantity    INTEGER NOT NULL DEFAULT 0 CHECK (reserved_quantity >= 0),
  low_stock_threshold  INTEGER NOT NULL DEFAULT 10 CHECK (low_stock_threshold >= 0),
  is_active            BOOLEAN NOT NULL DEFAULT TRUE,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_variants_product ON product_variants(product_id);
CREATE INDEX idx_variants_low_stock ON product_variants(stock_quantity, low_stock_threshold) WHERE is_active = TRUE;
CREATE INDEX idx_variants_attrs_gin ON product_variants USING GIN (attributes);

CREATE TABLE inventory_logs (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  variant_id      UUID NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
  change_type     inventory_change_type NOT NULL,
  delta           INTEGER NOT NULL,
  previous_stock  INTEGER NOT NULL,
  new_stock       INTEGER NOT NULL,
  reason          VARCHAR(255),
  actor_user_id   UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_inventory_logs_variant ON inventory_logs(variant_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- 5. REVIEWS & CUSTOMER Q&A
-- ----------------------------------------------------------------------------
CREATE TABLE product_reviews (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id          UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  user_id             UUID REFERENCES users(id) ON DELETE SET NULL,
  author_name         VARCHAR(120) NOT NULL,
  rating              SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title               VARCHAR(160) NOT NULL,
  comment             TEXT NOT NULL,
  is_verified_buyer   BOOLEAN NOT NULL DEFAULT FALSE,
  helpful_count       INTEGER NOT NULL DEFAULT 0,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_reviews_product ON product_reviews(product_id, created_at DESC);

CREATE TABLE product_questions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id      UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  asked_by        VARCHAR(120) NOT NULL,
  question        TEXT NOT NULL,
  answer          TEXT,
  answered_by     VARCHAR(120),
  answered_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_questions_product ON product_questions(product_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- 6. PERSISTENT SHOPPING CART (USER OR GUEST SESSION)
-- ----------------------------------------------------------------------------
CREATE TABLE carts (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID REFERENCES users(id) ON DELETE CASCADE,
  guest_token     VARCHAR(128) UNIQUE,
  currency        CHAR(3) NOT NULL DEFAULT 'INR',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_carts_user ON carts(user_id);

CREATE TABLE cart_items (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cart_id         UUID NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
  variant_id      UUID NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
  quantity        INTEGER NOT NULL CHECK (quantity > 0),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (cart_id, variant_id)
);

-- ----------------------------------------------------------------------------
-- 7. ORDERS, LINE ITEMS & TRACKING TIMELINE
-- ----------------------------------------------------------------------------
CREATE TABLE orders (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number          VARCHAR(32) NOT NULL UNIQUE,
  user_id               UUID REFERENCES users(id) ON DELETE SET NULL,
  customer_email        VARCHAR(255) NOT NULL,
  customer_name         VARCHAR(160) NOT NULL,
  shipping_address      JSONB NOT NULL,
  currency              CHAR(3) NOT NULL DEFAULT 'INR',
  subtotal_cents        INTEGER NOT NULL,
  shipping_cents        INTEGER NOT NULL DEFAULT 0,
  tax_cents             INTEGER NOT NULL DEFAULT 0,
  total_cents           INTEGER NOT NULL,
  status                order_status NOT NULL DEFAULT 'ORDER_PLACED',
  payment_provider      payment_provider NOT NULL,
  payment_status        payment_status NOT NULL DEFAULT 'PENDING',
  payment_reference     VARCHAR(180),
  courier_name          VARCHAR(100),
  tracking_number       VARCHAR(120),
  estimated_delivery_at TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_orders_user ON orders(user_id, created_at DESC);
CREATE INDEX idx_orders_status ON orders(status, created_at DESC);
CREATE INDEX idx_orders_created ON orders(created_at DESC);

CREATE TABLE order_items (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id            UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id          UUID REFERENCES products(id) ON DELETE SET NULL,
  variant_id          UUID REFERENCES product_variants(id) ON DELETE SET NULL,
  category_name       VARCHAR(100) NOT NULL,
  product_title       VARCHAR(220) NOT NULL,
  sku                 VARCHAR(80) NOT NULL,
  variant_attributes  JSONB NOT NULL DEFAULT '{}'::jsonb,
  unit_price_cents    INTEGER NOT NULL,
  quantity            INTEGER NOT NULL CHECK (quantity > 0),
  line_total_cents    INTEGER NOT NULL
);

CREATE INDEX idx_order_items_order ON order_items(order_id);

CREATE TABLE order_status_history (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id        UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status          order_status NOT NULL,
  note            VARCHAR(255),
  location        VARCHAR(160),
  notified_email  BOOLEAN NOT NULL DEFAULT FALSE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_order_history_order ON order_status_history(order_id, created_at ASC);

-- ----------------------------------------------------------------------------
-- 8. STOREFRONT HERO SLIDER BANNERS
-- ----------------------------------------------------------------------------
CREATE TABLE hero_banners (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title                 VARCHAR(180) NOT NULL,
  subtitle              VARCHAR(300),
  badge_text            VARCHAR(80),
  image_r2_key          VARCHAR(512) NOT NULL,
  image_url             TEXT NOT NULL,
  link_type             hero_link_type NOT NULL DEFAULT 'CATEGORY',
  target_category_slug  VARCHAR(120),
  target_brand          VARCHAR(120),
  target_product_ids    JSONB NOT NULL DEFAULT '[]'::jsonb,
  sort_order            INTEGER NOT NULL DEFAULT 0,
  is_active             BOOLEAN NOT NULL DEFAULT TRUE,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_hero_banners_active ON hero_banners(is_active, sort_order);

-- ----------------------------------------------------------------------------
-- 9. WISHLIST (USER OR GUEST SESSION)
-- ----------------------------------------------------------------------------
CREATE TABLE wishlist_items (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID REFERENCES users(id) ON DELETE CASCADE,
  guest_token     VARCHAR(128),
  product_id      UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, product_id),
  UNIQUE (guest_token, product_id)
);

CREATE INDEX idx_wishlist_user ON wishlist_items(user_id);
CREATE INDEX idx_wishlist_guest ON wishlist_items(guest_token);
