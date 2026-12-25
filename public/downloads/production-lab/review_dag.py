"""Pull request #212: "Add daily orders export". The description says: "Generated with an AI assistant, tested, works."

This file is for the code review of Day 18 in the Production roadmap. Do not run it. It has at least 12 real problems:
some would lose or repeat data, some would hurt the whole Airflow, some are security problems, and some only make the
next engineer's life harder. Write a review the way you would for a teammate: the line, what goes wrong and when,
how bad it is (must fix / should fix / nice to have), and what to do instead.
"""
import os
from datetime import datetime, timedelta

import pandas as pd
import psycopg2
import requests
from airflow.sdk import Variable, dag, task

DB = psycopg2.connect("postgresql://postgres:Winter2026!@prod-db.internal:5432/shop")
RATES = requests.get("https://rates.example.com/latest").json()
TODAY = datetime.now().strftime("%Y-%m-%d")
WEBHOOK = Variable.get("alert_webhook")


@dag(
    schedule="@daily",
    start_date=datetime.now() - timedelta(days=1),
    catchup=True,
    default_args={"retries": 0, "execution_timeout": None},
)
def orders_export():
    @task
    def extract():
        frame = pd.read_sql("SELECT * FROM shop.orders WHERE created_at::date = '" + TODAY + "'", DB)
        frame.to_csv("/tmp/orders.csv")
        return frame.to_dict("records")

    @task(retries=10, retry_delay=timedelta(seconds=1))
    def load(rows):
        cur = DB.cursor()
        for row in rows:
            amount = float(row["total_amount"]) * RATES["USD"]
            cur.execute(f"INSERT INTO dwh.orders VALUES ({row['order_id']}, '{row['status']}', {amount})")
            DB.commit()

    @task
    def check():
        try:
            count = pd.read_sql("SELECT count(*) FROM dwh.orders", DB).iloc[0, 0]
            assert count > 0
        except Exception as error:
            print("check failed", error)

    @task(trigger_rule="all_done")
    def notify():
        requests.post(WEBHOOK, json={"text": f"orders export OK {TODAY} on {os.uname().nodename}"})

    load(extract()) >> check() >> notify()


orders_export()
