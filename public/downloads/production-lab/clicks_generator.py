#!/usr/bin/env python3
"""Send shop click events to Kafka (or a file), with the problems a real stream has, and print the true answer.

    pip install confluent-kafka
    python clicks_generator.py --events 20000 --rate 500                 # to the topic "clicks" on 127.0.0.1:29092
    python clicks_generator.py --events 20000 --file clicks.jsonl        # to a file, one message a line

One event is a JSON object, and its Kafka key is the user_id:
    {"event_id": "...", "event_time": "2026-12-26T09:15:02.120Z", "user_id": 17, "event_type": "view",
     "product_id": 42, "price": 19.9, "device": "ios"}

event_type is view, cart or purchase. The stream has, on purpose:
    about 2%    duplicates: the same event_id sent again, as a producer does after a timeout
    about 3%    late events: event_time is 1 to 30 minutes older than the moment it was sent
    about 0.5%  broken messages: cut JSON, a missing user_id, or a negative price

At the end it prints the truth: how many good unique events and how much purchase revenue your tables must show.
It also writes them to clicks_truth.json. --seed repeats the same events; use another seed for every run.
"""
import argparse
import datetime as dt
import json
import random
import sys
import time

DEVICES = ["ios", "android", "web"]


def new_event(rng, now, users, products):
    late = rng.random() < 0.03
    at = now - dt.timedelta(seconds=rng.uniform(60, 1800) if late else rng.uniform(0, 2))
    # A few users click much more than the others, so one Kafka partition gets more than its share.
    user = rng.randint(1, 5) if rng.random() < 0.15 else rng.randint(1, users)
    return late, {"event_id": f"{rng.getrandbits(128):032x}", "event_time": at.isoformat(timespec="milliseconds").replace("+00:00", "Z"),
                  "user_id": user, "event_type": rng.choices(["view", "cart", "purchase"], weights=[80, 14, 6])[0],
                  "product_id": rng.randint(1, products), "price": round(rng.uniform(3, 900), 2), "device": rng.choice(DEVICES)}


def broken(rng, event):
    kind = rng.choice(["cut", "no_user", "negative"])
    if kind == "cut":
        return json.dumps(event)[: rng.randint(10, 60)]
    bad = dict(event)
    if kind == "no_user":
        del bad["user_id"]
    else:
        bad["price"] = -bad["price"]
    return json.dumps(bad)


def messages(rng, count, users, products, truth):
    """Yield (key, text) pairs. `count` is the number of good unique events; the rest comes on top."""
    recent = []
    for _ in range(count):
        late, event = new_event(rng, dt.datetime.now(dt.timezone.utc), users, products)
        text = json.dumps(event)
        truth["good_unique_events"] += 1
        truth["late_events"] += late
        if event["event_type"] == "purchase":
            truth["purchases"] += 1
            truth["revenue"] += event["price"]
        yield str(event["user_id"]), text
        recent.append((str(event["user_id"]), text))
        if len(recent) > 200:
            recent.pop(0)
        if rng.random() < 0.02:
            truth["duplicates"] += 1
            yield rng.choice(recent)
        if rng.random() < 0.005:
            truth["broken_messages"] += 1
            _, other = new_event(rng, dt.datetime.now(dt.timezone.utc), users, products)
            yield str(other["user_id"]), broken(rng, other)


def main():
    parser = argparse.ArgumentParser(description="Send shop click events with duplicates, late and broken ones.")
    parser.add_argument("--events", type=int, default=20000, help="good unique events (default 20000)")
    parser.add_argument("--rate", type=float, default=500, help="messages a second, 0 for as fast as possible (default 500)")
    parser.add_argument("--seed", type=int, default=1)
    parser.add_argument("--users", type=int, default=5000)
    parser.add_argument("--products", type=int, default=300)
    parser.add_argument("--topic", default="clicks")
    parser.add_argument("--bootstrap", default="127.0.0.1:29092")
    parser.add_argument("--file", help="write to this file instead of Kafka")
    args = parser.parse_args()

    failed = []
    if args.file:
        out = open(args.file, "w", encoding="utf-8")
        send, finish = (lambda key, text: out.write(text + "\n")), out.close
    else:
        try:
            from confluent_kafka import Producer
        except ImportError:
            sys.exit("Install the client first: pip install confluent-kafka")
        # acks=all and idempotence: Kafka itself loses nothing here, so every problem in the stream is one we put in.
        producer = Producer({"bootstrap.servers": args.bootstrap, "enable.idempotence": True, "linger.ms": 20})
        report = lambda error, message: error and failed.append(str(error))

        def send(key, text):
            while True:
                try:
                    producer.produce(args.topic, key=key, value=text, on_delivery=report)
                    break
                except BufferError:
                    producer.poll(0.5)
            producer.poll(0)

        def finish():
            if producer.flush(30):
                failed.append("some messages were not delivered in 30 s")

    truth = {"seed": args.seed, "messages_sent": 0, "good_unique_events": 0, "duplicates": 0, "late_events": 0, "broken_messages": 0, "purchases": 0, "revenue": 0.0}
    start = time.monotonic()
    try:
        for key, text in messages(random.Random(args.seed), args.events, args.users, args.products, truth):
            send(key, text)
            truth["messages_sent"] += 1
            if args.rate > 0:
                time.sleep(max(0, start + truth["messages_sent"] / args.rate - time.monotonic()))
    except KeyboardInterrupt:
        print("Stopped early. The numbers below are for what was sent.")
    finish()
    if failed:
        sys.exit(f"{len(failed)} messages failed, the first with: {failed[0]}")
    truth["revenue"] = round(truth["revenue"], 2)
    with open("clicks_truth.json", "w", encoding="utf-8") as out:
        json.dump(truth, out, indent=2)
    for name, value in truth.items():
        print(f"{name:<20}{value:>14}")


if __name__ == "__main__":
    main()
