-- Ten slow queries for the strong middle check (Day 18 of the Production roadmap). They use the tables of
-- legacy_dwh.sql, so load that file first. Each one comes from a common mistake in real code.
--
-- Rules: the result must stay exactly the same. For each query write down the plan and the time before, your one
-- change (the query, an index, statistics or the table), the plan and the time after, and what the change costs
-- (disk, slower writes). Use EXPLAIN (ANALYZE, BUFFERS), run each version three times and take the middle one.
-- Not every query needs an index, and one of them is better in ClickHouse than in PostgreSQL. Say which, and why.
SET search_path = legacy;

-- 1. "Orders of one day." It reads the whole table.
SELECT count(*) FROM orders WHERE to_char(ordered_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') = '2026-06-15';

-- 2. "The lines of one order, for the support page."
SELECT * FROM order_lines WHERE order_id = 123456;

-- 3. "The last order of each customer." Shown for two customers, because all of them would take a day.
SELECT o.* FROM orders o WHERE o.ordered_at = (SELECT max(i.ordered_at) FROM orders i WHERE i.customer_id = o.customer_id) AND o.customer_id <= 2;

-- 4. "Page 60,000 of the order list."
SELECT order_id, status, ordered_at FROM orders ORDER BY ordered_at DESC, order_id DESC OFFSET 1200000 LIMIT 20;

-- 5. "Customers without a returned order." Only the first 1,000, for the same reason as query 3.
SELECT count(*) FROM customers WHERE customer_id <= 1000 AND customer_id::text NOT IN (SELECT customer_id::text FROM orders WHERE status = 'returned');

-- 6. "Revenue by customer, with the number of orders." Is the number right, too?
SELECT c.customer_id, count(o.order_id) AS orders, sum(l.quantity * l.unit_price) AS amount
FROM customers c LEFT JOIN orders o USING (customer_id) LEFT JOIN order_lines l USING (order_id)
WHERE c.city ILIKE '%tashkent%' GROUP BY c.customer_id ORDER BY amount DESC NULLS LAST LIMIT 20;

-- 7. "Find a customer by email." The application lowercases what the user typed.
SELECT * FROM customers WHERE lower(email) = 'user17321@example.com';

-- 8. "Gift orders that were cancelled."
SELECT * FROM orders WHERE note = 'gift' AND status = 'cancelled' ORDER BY ordered_at LIMIT 50;

-- 9. "Units per product and month, for the whole year." The dashboard runs it every minute.
SELECT l.product_id, date_trunc('month', o.ordered_at) AS month, sum(l.quantity) AS units, count(DISTINCT o.customer_id) AS buyers
FROM orders o JOIN order_lines l USING (order_id) GROUP BY 1, 2 ORDER BY 1, 2;

-- 10. "Orders of the biggest customers or of one product."
SELECT DISTINCT o.order_id FROM orders o JOIN order_lines l USING (order_id) WHERE o.customer_id IN (17, 170, 1700) OR l.product_id = 77 ORDER BY 1 LIMIT 100;
