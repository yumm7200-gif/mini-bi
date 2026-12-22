-- ใช้กับทั้ง branch main และ dev (สร้างแล้วบน Neon)
CREATE TABLE IF NOT EXISTS sales (
  id bigserial PRIMARY KEY, sold_at date NOT NULL, branch text NOT NULL, product text NOT NULL,
  qty integer NOT NULL CHECK (qty >= 0), unit_price numeric(12,2) NOT NULL,
  amount numeric(14,2) GENERATED ALWAYS AS (qty * unit_price) STORED);
CREATE INDEX IF NOT EXISTS sales_sold_at_idx ON sales (sold_at);
