# NorthBank dataset, in chunks

`northbank_public.tar.gz` (107 MiB, 7 CSV files, 2.78 million transactions) is too big for one GitHub
file, so it is stored as six pieces: `northbank_public.tar.gz.part-aa` … `-af` (20 MiB each, the last one
smaller). They are plain byte slices of the archive, so putting them back together is just `cat`.

From the folder above this one:

```bash
./restore_data.sh          # joins the chunks, checks SHA256SUMS, unpacks the CSVs into ./data
docker compose up -d       # PostgreSQL 16 loads ./data on first start (~1–2 minutes)
```

By hand:

```bash
cat dataset/northbank_public.tar.gz.part-* > northbank_public.tar.gz
shasum -a 256 -c dataset/SHA256SUMS
mkdir -p data && tar -xzf northbank_public.tar.gz -C data
```

`data/` and the joined archive are in `.gitignore`: only the chunks belong in git.

`PARTS.json` records the length and SHA-256 of every part, the joined archive,
and each CSV. `SOURCES.json` records verification against the archive supplied in
Telegram Desktop: the seven CSVs are identical, even though gzip/tar metadata differs.
The original task ZIP is available as a small download in Interview Preparation.

From the repository root:

```bash
python3 scripts/package_northbank.py --verify
# To package a future replacement dataset:
python3 scripts/package_northbank.py /path/to/northbank_public.tar.gz
```

Each part is at most 20 MiB. Commit the six parts and manifests; leave the joined
archive and unpacked CSVs ignored. The main Compose stack reassembles, verifies and
loads them on first startup, so no manual extraction is needed after a fresh clone.
