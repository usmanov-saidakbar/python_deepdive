-- The legacy system for the migration of Day 14 in the Production roadmap, and the tables of slow_queries.sql.
--
--   docker compose exec -T meta psql -U postgres -d dwh < legacy_dwh.sql        about 20 seconds
--
-- It creates the schema "legacy": 20,000 customers, 1.5 million orders over 2026 and their lines, and the nightly
-- procedure that has filled legacy.sales_mart for years. Nobody who wrote it works here any more, and there is no
-- document. Your job is to move the mart to the new platform and to prove that every number is still right.
-- To start again, run the file again: it drops the schema first.
DROP SCHEMA IF EXISTS legacy CASCADE;
CREATE SCHEMA legacy;
SET search_path = legacy;

CREATE TABLE customers (customer_id bigint PRIMARY KEY, email text NOT NULL, city text, segment text NOT NULL, created_at timestamptz NOT NULL);
INSERT INTO customers
SELECT n, CASE WHEN n % 250 = 0 THEN 'qa+' || n || '@shop.test' ELSE 'user' || n || '@example.com' END,
       CASE WHEN n % 40 = 0 THEN NULL WHEN n % 9 = 0 THEN 'tashkent ' ELSE (ARRAY['Tashkent','Samarkand','Bukhara','Andijan','Almaty','Astana'])[1 + n % 6] END,
       (ARRAY['retail','retail','retail','business'])[1 + n % 4], timestamptz '2025-01-01 00:00+00' + n * interval '30 minutes'
FROM generate_series(1, 20000) n;

CREATE TABLE orders (order_id bigint PRIMARY KEY, customer_id bigint NOT NULL, status text NOT NULL, currency text NOT NULL, ordered_at timestamptz NOT NULL, note text);
-- One customer in five never sends anything back.
INSERT INTO orders
SELECT n, c.id, CASE WHEN s.status = 'returned' AND c.id % 5 = 0 THEN 'delivered' ELSE s.status END,
       CASE WHEN n % 11 = 0 THEN 'USD' ELSE 'UZS' END, timestamptz '2026-01-01 00:00+00' + n * interval '20.5 seconds', CASE WHEN n % 1000 = 0 THEN 'gift' END
FROM generate_series(1, 1500000) n
CROSS JOIN LATERAL (SELECT 1 + (n::bigint * 7919) % 20000 AS id) c
CROSS JOIN LATERAL (SELECT (ARRAY['delivered','delivered','delivered','delivered','paid','paid','returned','cancelled'])[1 + (hashint8(n)::bigint & 2147483647) % 8] AS status) s;

CREATE TABLE order_lines (order_id bigint NOT NULL, line_no int NOT NULL, product_id int NOT NULL, quantity int NOT NULL, unit_price numeric(14,3) NOT NULL, discount_pct numeric(5,2));
INSERT INTO order_lines
SELECT o.order_id, l, 1 + (o.order_id * 13 + l * 101) % 500, 1 + (o.order_id + l) % 3,
       CASE WHEN o.currency = 'USD' THEN 2.005 + (o.order_id * 17 + l) % 90 ELSE 25000.125 + ((o.order_id * 17 + l) % 900) * 1000 END,
       CASE WHEN (o.order_id + l) % 5 = 0 THEN 12.5 END
FROM orders o CROSS JOIN LATERAL generate_series(1, 1 + (o.order_id % 3)::int) l;

CREATE TABLE fx_rates (rate_date date PRIMARY KEY, usd_uzs numeric(12,4) NOT NULL);
-- No rate on weekends, as at the real central bank.
INSERT INTO fx_rates SELECT d::date, 12000 + (extract(doy FROM d)::int % 97) * 3.5 FROM generate_series(date '2025-12-25', date '2026-12-31', interval '1 day') d WHERE extract(isodow FROM d) < 6;

CREATE TABLE manual_adjustments (sale_date date NOT NULL, city text NOT NULL, amount_uzs numeric(18,2) NOT NULL, reason text);
INSERT INTO manual_adjustments VALUES ('2026-03-14', 'Tashkent', -1500000, 'ticket 4412'), ('2026-07-01', 'Samarkand', 820000.50, 'missing store report'), ('2026-10-09', 'Almaty', -99000, 'double payment');

CREATE TABLE sales_mart (sale_date date NOT NULL, city text NOT NULL, segment text NOT NULL, orders bigint NOT NULL, units bigint NOT NULL, revenue_uzs numeric(18,2) NOT NULL, loaded_at timestamptz NOT NULL DEFAULT now());

CREATE OR REPLACE PROCEDURE nightly_sales(p_day date) LANGUAGE plpgsql AS $$
DECLARE v_rate numeric;
BEGIN
  -- 2019: the finance team works in local time
  SELECT usd_uzs INTO v_rate FROM legacy.fx_rates WHERE rate_date <= p_day ORDER BY rate_date DESC LIMIT 1;
  DELETE FROM legacy.sales_mart WHERE sale_date = p_day;
  INSERT INTO legacy.sales_mart (sale_date, city, segment, orders, units, revenue_uzs)
  SELECT p_day, coalesce(initcap(trim(c.city)), 'Unknown'), c.segment, count(DISTINCT o.order_id), sum(CASE WHEN o.status = 'returned' THEN -l.quantity ELSE l.quantity END),
         sum(round(l.quantity * l.unit_price * (1 - coalesce(l.discount_pct, 0) / 100) * CASE WHEN o.currency = 'USD' THEN v_rate ELSE 1 END, 2) * CASE WHEN o.status = 'returned' THEN -1 ELSE 1 END)
  FROM legacy.orders o
  JOIN legacy.order_lines l USING (order_id)
  JOIN legacy.customers c USING (customer_id)
  WHERE (o.ordered_at AT TIME ZONE 'Asia/Tashkent')::date = p_day
    AND o.status <> 'cancelled'
    AND c.email NOT LIKE '%@shop.test'
    AND coalesce(o.note, '') <> 'gift'
  GROUP BY 1, 2, 3;
  -- do not remove!!! month end breaks without it
  UPDATE legacy.sales_mart m SET revenue_uzs = m.revenue_uzs + a.amount_uzs
  FROM legacy.manual_adjustments a
  WHERE m.sale_date = p_day AND a.sale_date = p_day AND a.city = m.city AND m.segment = 'retail';
END $$;

CREATE INDEX tmp_orders_day ON orders (((ordered_at AT TIME ZONE 'Asia/Tashkent')::date));
CREATE INDEX tmp_lines_order ON order_lines (order_id);
ANALYZE;
DO $$ DECLARE d date; BEGIN FOR d IN SELECT generate_series(date '2026-01-01', date '2026-12-20', interval '1 day')::date LOOP CALL legacy.nightly_sales(d); END LOOP; END $$;
-- The indexes above only made this first load fast. The real system does not have them: see slow_queries.sql.
DROP INDEX tmp_orders_day, tmp_lines_order;
VACUUM ANALYZE customers, orders, order_lines, sales_mart;
SELECT count(*) AS mart_rows, sum(orders) AS orders, sum(units) AS units, sum(revenue_uzs) AS revenue_uzs FROM sales_mart;
