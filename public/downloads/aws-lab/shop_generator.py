#!/usr/bin/env python3
"""Fill the shop database and keep changing it, so CDC has something to capture.

    pip install "psycopg[binary]"
    export SHOP_DB_URL="postgresql://USER:PASSWORD@HOST:5432/shop"

    python shop_generator.py init --customers 5000 --orders 50000   # tables + first rows
    python shop_generator.py run --seconds 600 --rate 5             # about 5 transactions a second
    python shop_generator.py check                                  # counts and sums to reconcile against

`run` mixes the changes a real shop makes: new orders with their items (55%), order status moves (30%),
customers who change city, phone or loyalty tier (10%), price changes (3%) and hard deletes of cancelled
orders (2%). At the end it prints how many of each it made: the number of changes your pipeline must show.

Start `run` with --seed to repeat the same mix. The password comes from the environment, never from here.
"""
import argparse
import os
import pathlib
import random
import sys
import time

CITIES = ["Tashkent", "Samarkand", "Bukhara", "Andijan", "Namangan", "Fergana", "Almaty", "Astana", "Tbilisi", "Warsaw"]
TIERS = ["bronze", "silver", "gold"]
FIRST = ["Aziza", "Bekzod", "Dilnoza", "Elena", "Farrukh", "Gulnora", "Ivan", "Jasur", "Kamila", "Marta", "Nodira", "Otabek"]
LAST = ["Karimov", "Yusupova", "Ivanov", "Rahimov", "Tosheva", "Nowak", "Saidov", "Petrova", "Aliyev", "Kim"]
CATEGORIES = {"audio": (15, 300), "books": (4, 60), "home": (8, 450), "phones": (90, 1400), "toys": (3, 90)}
NEXT_STATUS = {"new": "paid", "paid": "shipped", "shipped": "delivered"}


def connect():
    url = os.environ.get("SHOP_DB_URL")
    if not url:
        sys.exit("Set SHOP_DB_URL first, for example postgresql://USER:PASSWORD@localhost:5432/shop")
    try:
        import psycopg
    except ImportError:
        sys.exit('Install the driver first: pip install "psycopg[binary]"')
    return psycopg.connect(url, connect_timeout=10)


def new_customer(rng, number):
    first, last = rng.choice(FIRST), rng.choice(LAST)
    return (f"{first} {last}", f"{first}.{last}.{number}@example.com".lower(), f"+998-90-{rng.randrange(10**7):07d}",
            rng.choice(CITIES), rng.choices(TIERS, weights=[70, 22, 8])[0])


def new_items(rng, prices):
    """One to four different products: (line_no, product_id, quantity, unit_price) rows."""
    chosen = rng.sample(sorted(prices), k=min(len(prices), rng.randint(1, 4)))
    return [(line, product, rng.randint(1, 3), prices[product]) for line, product in enumerate(chosen, start=1)]


def total(items):
    return sum(quantity * price for _, _, quantity, price in items)


def init(conn, rng, customers, orders, products):
    schema = pathlib.Path(__file__).with_name("shop_schema.sql").read_text(encoding="utf-8")
    with conn.transaction(), conn.cursor() as cur:
        cur.execute(schema)
        if cur.execute("SELECT EXISTS (SELECT 1 FROM shop.customers)").fetchone()[0]:
            sys.exit("The shop already has rows. To start again: DROP SCHEMA shop CASCADE;")
        with cur.copy("COPY shop.customers (full_name, email, phone, city, loyalty_tier) FROM STDIN") as copy:
            for number in range(1, customers + 1):
                copy.write_row(new_customer(rng, number))
        with cur.copy("COPY shop.products (name, category, price) FROM STDIN") as copy:
            for number in range(1, products + 1):
                category = rng.choice(sorted(CATEGORIES))
                copy.write_row((f"{category}-{number:04d}", category, round(rng.uniform(*CATEGORIES[category]), 2)))
        prices = dict(cur.execute("SELECT product_id, price FROM shop.products").fetchall())
        people = [row[0] for row in cur.execute("SELECT customer_id FROM shop.customers ORDER BY 1")]
        first = cur.execute("SELECT coalesce(max(order_id), 0) + 1 FROM shop.orders").fetchone()[0]
        plan = [(order_id, new_items(rng, prices)) for order_id in range(first, first + orders)]
        with cur.copy("COPY shop.orders (order_id, customer_id, status, total_amount, created_at, updated_at) FROM STDIN") as copy:
            now = time.time()
            for order_id, items in plan:
                stamp = time.strftime("%Y-%m-%d %H:%M:%S+00", time.gmtime(now - rng.uniform(0, 365) * 86400))
                status = rng.choices(["delivered", "shipped", "paid", "new", "cancelled"], weights=[70, 10, 8, 6, 6])[0]
                copy.write_row((order_id, rng.choice(people), status, total(items), stamp, stamp))
        with cur.copy("COPY shop.order_items (order_id, line_no, product_id, quantity, unit_price) FROM STDIN") as copy:
            for order_id, items in plan:
                for item in items:
                    copy.write_row((order_id, *item))
        # COPY wrote the order ids itself, so move the identity past them.
        cur.execute("SELECT setval(pg_get_serial_sequence('shop.orders', 'order_id'), (SELECT max(order_id) FROM shop.orders))")
    check(conn)


def pick(cur, sql, *params):
    row = cur.execute(sql, params).fetchone()
    return row[0] if row else None


def random_id(cur, rng, table, column):
    top = pick(cur, f"SELECT max({column}) FROM shop.{table}") or 0
    return pick(cur, f"SELECT {column} FROM shop.{table} WHERE {column} >= %s ORDER BY {column} LIMIT 1", rng.randint(1, max(1, top)))


def change(cur, rng):
    """Make one change in the open transaction. Returns its name."""
    kind = rng.choices(["order", "status", "customer", "price", "delete"], weights=[55, 30, 10, 3, 2])[0]
    if kind == "status":
        # A small share of open orders is cancelled instead of moving on; the delete branch removes those.
        row = cur.execute("SELECT order_id, status FROM shop.orders WHERE status IN ('new', 'paid', 'shipped') "
                          "ORDER BY updated_at LIMIT 1 FOR UPDATE SKIP LOCKED").fetchone()
        if row:
            status = "cancelled" if row[1] != "shipped" and rng.random() < 0.15 else NEXT_STATUS[row[1]]
            cur.execute("UPDATE shop.orders SET status = %s, updated_at = now() WHERE order_id = %s", (status, row[0]))
            return "order status updates"
    elif kind == "customer":
        customer = random_id(cur, rng, "customers", "customer_id")
        column, value = rng.choice([("city", rng.choice(CITIES)), ("loyalty_tier", rng.choice(TIERS)),
                                    ("phone", f"+998-90-{rng.randrange(10**7):07d}")])
        cur.execute(f"UPDATE shop.customers SET {column} = %s, updated_at = now() WHERE customer_id = %s", (value, customer))
        return "customer updates"
    elif kind == "price":
        product = random_id(cur, rng, "products", "product_id")
        cur.execute("UPDATE shop.products SET price = round(price * %s::numeric, 2), updated_at = now() WHERE product_id = %s",
                    (round(rng.uniform(0.9, 1.15), 3), product))
        return "price updates"
    elif kind == "delete":
        order = pick(cur, "SELECT order_id FROM shop.orders WHERE status = 'cancelled' ORDER BY updated_at LIMIT 1 FOR UPDATE SKIP LOCKED")
        if order:
            cur.execute("DELETE FROM shop.order_items WHERE order_id = %s", (order,))
            cur.execute("DELETE FROM shop.orders WHERE order_id = %s", (order,))
            return "orders deleted"
    prices = dict(cur.execute("SELECT product_id, price FROM shop.products ORDER BY random() LIMIT 8").fetchall())
    items = new_items(rng, prices)
    order = pick(cur, "INSERT INTO shop.orders (customer_id, status, total_amount) VALUES (%s, 'new', %s) RETURNING order_id",
                 random_id(cur, rng, "customers", "customer_id"), total(items))
    cur.executemany("INSERT INTO shop.order_items (order_id, line_no, product_id, quantity, unit_price) VALUES (%s, %s, %s, %s, %s)",
                    [(order, *item) for item in items])
    return "orders inserted"


def run(conn, rng, seconds, rate):
    done, start, step = {}, time.monotonic(), 1 / rate
    tick = 0
    try:
        while time.monotonic() - start < seconds:
            with conn.transaction(), conn.cursor() as cur:
                name = change(cur, rng)
            done[name] = done.get(name, 0) + 1
            tick += 1
            time.sleep(max(0, start + tick * step - time.monotonic()))
    except KeyboardInterrupt:
        print("Stopped.")
    print(f"{sum(done.values())} transactions in {time.monotonic() - start:.0f} s")
    for name, count in sorted(done.items()):
        print(f"  {name:<22}{count:>8}")
    check(conn)


def check(conn):
    """Numbers to compare with the lake or the warehouse. Stop `run` first, or they move under you."""
    with conn.transaction(), conn.cursor() as cur:
        cur.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ")
        print(f"{'table':<14}{'rows':>10}{'max key':>12}   sum")
        for table, key, amount in [("customers", "customer_id", "0"), ("products", "product_id", "price"),
                                   ("orders", "order_id", "total_amount"), ("order_items", "order_id", "quantity * unit_price")]:
            rows, top, money = cur.execute(f"SELECT count(*), max({key}), coalesce(sum({amount}), 0) FROM shop.{table}").fetchone()
            print(f"{table:<14}{rows:>10}{top or 0:>12}   {money}")


def main():
    parser = argparse.ArgumentParser(description="Fill the shop database and keep changing it.")
    parser.add_argument("--seed", type=int, default=None, help="repeat the same random choices")
    commands = parser.add_subparsers(dest="command", required=True)
    first = commands.add_parser("init", help="create the tables and load the first rows")
    first.add_argument("--customers", type=int, default=5000)
    first.add_argument("--products", type=int, default=300)
    first.add_argument("--orders", type=int, default=50000)
    live = commands.add_parser("run", help="keep inserting, updating and deleting")
    live.add_argument("--seconds", type=float, default=600)
    live.add_argument("--rate", type=float, default=5, help="transactions a second")
    commands.add_parser("check", help="print counts and sums per table")
    args = parser.parse_args()
    if args.command == "run" and args.rate <= 0:
        parser.error("--rate must be more than 0")
    rng = random.Random(args.seed)
    with connect() as conn:
        conn.autocommit = True
        if args.command == "init":
            init(conn, rng, args.customers, args.orders, args.products)
        elif args.command == "run":
            run(conn, rng, args.seconds, args.rate)
        else:
            check(conn)


if __name__ == "__main__":
    main()
