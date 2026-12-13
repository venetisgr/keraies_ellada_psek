#!/usr/bin/env python3
"""Κατεβάζει το μητρώο κατασκευών κεραιών από την Ενημερωτική Πύλη της ΕΕΤΤ
(https://keraies.eett.gr) και φτιάχνει το data/antennas.json που διαβάζει ο χάρτης.

Η Πύλη δεν έχει API: η λίστα βγαίνει ανά δήμο και οι συντεταγμένες υπάρχουν μόνο
στη σελίδα κάθε κεραίας. Άρα: ~1.400 αιτήματα λίστας + ~26.000 αιτήματα λεπτομερειών.
Το script κρατάει cache (JSONL) και συνεχίζει από εκεί που έμεινε.

Χρήση:
    python3 scripts/fetch_eett.py --cache /path/to/cache      # κατέβασμα (ώρες)
    python3 scripts/fetch_eett.py --cache /path/to/cache --build-only
"""
import argparse
import html
import json
import os
import re
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed

import requests

BASE = "https://keraies.eett.gr"
UA = "Mozilla/5.0 (compatible; antenna-map-builder/1.0)"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

_local = threading.local()


def session():
    s = getattr(_local, "s", None)
    if s is None:
        s = requests.Session()
        s.headers["User-Agent"] = UA
        _local.s = s
    return s


def post(path, data, tries=5):
    last = None
    for i in range(tries):
        try:
            r = session().post(BASE + path, data=data, timeout=60)
            if r.status_code == 200 and len(r.content) > 2000:
                r.encoding = "utf-8"
                return r.text
            last = "HTTP %s" % r.status_code
        except requests.RequestException as e:  # δίκτυο: ξαναπροσπάθησε
            last = repr(e)
        time.sleep(2 * (i + 1))
    raise RuntimeError("αποτυχία %s %s: %s" % (path, data, last))


def strip(s):
    s = re.sub(r"<[^>]+>", " ", s)
    return re.sub(r"\s+", " ", html.unescape(s)).strip()


# ---------- λίστες ανά δήμο ----------

ROW_RE = re.compile(
    r"<tr>\s*<td>\d+</td>\s*<td>(.*?)</td>\s*<td>(.*?)</td>\s*<td>(.*?)</td>\s*"
    r"<td>(.*?)</td>\s*<td>(.*?)</td>.*?appId\.value=(\d+)",
    re.S,
)


def municipalities():
    r = session().get(BASE + "/anazhthsh.php", timeout=60)
    r.encoding = "utf-8"
    return [html.unescape(m) for m in re.findall(r'<option style="color:black;" value="([^"]+)"', r.text)]


def list_page(muni, page):
    data = {"address": "", "municipality": muni, "siteId": "", "myLat": "", "myLng": "",
            "myDistance": "", "startPage": str(page) if page > 1 else "",
            "myAction": "next" if page > 1 else ""}
    t = post("/getData.php", data)
    m = re.search(r"Σύνολο Αποτελεσμάτων:</span></strong>\s*(\d+)", t)
    total = int(m.group(1)) if m else 0
    rows = [
        {"id": int(a), "code": strip(code), "cat": strip(cat), "co": strip(co),
         "addr": strip(addr), "muni": strip(mu)}
        for code, cat, co, addr, mu, a in ROW_RE.findall(t)
    ]
    return total, rows


def list_muni(muni):
    total, rows = list_page(muni, 1)
    page = 2
    while len(rows) < total:
        _, more = list_page(muni, page)
        if not more:
            break
        rows += more
        page += 1
    return muni, total, rows


# ---------- σελίδα κεραίας ----------

def field(t, label):
    m = re.search(re.escape(label) + r"</strong>\s*</p>\s*<p class=\"list-group-item-heading2\">(.*?)</p>", t, re.S)
    return strip(m.group(1)) if m else ""


def details(app_id):
    t = post("/getDetails.php", {"appId": str(app_id)})
    i = t.find('<div class="mytext">')
    j = t.find("fatherAccordion")
    text = strip(t[i:j])[:1200] if i > 0 else ""
    st = re.search(r"Αδειοδοτικό καθεστώς:\s*</strong>\s*<span[^>]*>(.*?)</span>", t, re.S)
    return {
        "id": app_id,
        "lat": field(t, "Γεωγρ. πλάτος (WGS84)"),
        "lng": field(t, "Γεωγρ. μήκος (WGS84)"),
        "region": field(t, "Περιφέρεια"),
        "name": field(t, "Κωδική ονομασία"),
        "status": strip(st.group(1)) if st else "",
        "eeae": "services.eeae.gr" in t,
        "text": text,
    }


# ---------- cache ----------

def read_jsonl(path):
    out = []
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if line:
                    try:
                        out.append(json.loads(line))
                    except ValueError:
                        pass  # μισογραμμένη τελευταία γραμμή
    return out


def crawl(cache, workers):
    os.makedirs(cache, exist_ok=True)
    lists_path = os.path.join(cache, "lists.jsonl")
    det_path = os.path.join(cache, "details.jsonl")

    done_munis = {r["muni_q"] for r in read_jsonl(lists_path)}
    todo = [m for m in municipalities() if m not in done_munis]
    print("δήμοι προς ανάγνωση: %d" % len(todo), flush=True)
    with open(lists_path, "a", encoding="utf-8") as f, ThreadPoolExecutor(workers) as ex:
        for n, fut in enumerate(as_completed([ex.submit(list_muni, m) for m in todo]), 1):
            muni, total, rows = fut.result()
            f.write(json.dumps({"muni_q": muni, "total": total, "rows": rows}, ensure_ascii=False) + "\n")
            f.flush()
            if len(rows) != total:
                print("  ! %s: %d από %d" % (muni, len(rows), total), flush=True)
            if n % 25 == 0:
                print("  δήμοι %d/%d" % (n, len(todo)), flush=True)

    ids = sorted({r["id"] for rec in read_jsonl(lists_path) for r in rec["rows"]})
    have = {r["id"] for r in read_jsonl(det_path)}
    todo = [i for i in ids if i not in have]
    print("κεραίες: %d, απομένουν: %d" % (len(ids), len(todo)), flush=True)
    t0 = time.time()
    failed = 0
    with open(det_path, "a", encoding="utf-8") as f, ThreadPoolExecutor(workers) as ex:
        for n, fut in enumerate(as_completed([ex.submit(details, i) for i in todo]), 1):
            try:
                f.write(json.dumps(fut.result(), ensure_ascii=False) + "\n")
            except RuntimeError as e:
                failed += 1
                print("  ! %s" % e, flush=True)
            if n % 500 == 0:
                f.flush()
                rate = n / (time.time() - t0)
                print("  κεραίες %d/%d (%.1f/s, ακόμη ~%d λεπτά)" % (n, len(todo), rate, (len(todo) - n) / rate / 60), flush=True)
    print("τέλος κατεβάσματος, αποτυχίες: %d" % failed, flush=True)


# ---------- τελικό αρχείο ----------

MOBILE = {"OTE": 0, "VODAFONE": 1, "NOVA Μ.Α.Ε.": 2}
NAMED_MIN = 20  # κάτοχοι με λιγότερες κεραίες εμφανίζονται μόνο ως είδος, όχι ονομαστικά


def operator(co):
    return MOBILE.get(co.strip(), 3)  # 3 = ραδιόφωνο, τηλεόραση, ΕΡΤ, λοιποί


def generic(cat):
    if "Ρ/Σ" in cat:
        return "Ραδιοφωνικός σταθμός"
    if "Τηλ" in cat:
        return "Τηλεοπτική ευρυεκπομπή"
    return "Άλλος κάτοχος"


def build(cache, out):
    rows = {}
    for rec in read_jsonl(os.path.join(cache, "lists.jsonl")):
        for r in rec["rows"]:
            rows[r["id"]] = r
    dets = {d["id"]: d for d in read_jsonl(os.path.join(cache, "details.jsonl"))}

    per_holder = {}
    for r in rows.values():
        per_holder[r["co"]] = per_holder.get(r["co"], 0) + 1

    munis, cats, cos = [], [], []

    def idx(lst, v):
        if v not in lst:
            lst.append(v)
        return lst.index(v)

    pts, skipped = [], 0
    for i, r in sorted(rows.items()):
        d = dets.get(i)
        try:
            lat, lng = float(d["lat"].replace(",", ".")), float(d["lng"].replace(",", "."))
        except (TypeError, ValueError, AttributeError):
            skipped += 1
            continue
        if not (34.7 <= lat <= 41.8 and 19.3 <= lng <= 29.7):  # εκτός Ελλάδας = λάθος καταχώριση
            skipped += 1
            continue
        y = re.search(r"\b\d{1,2}[-/]\d{1,2}[-/]((?:19|20)\d\d)\b", d.get("text", ""))
        op = operator(r["co"])
        # Μικροί κάτοχοι (τοπικά ραδιόφωνα, ιδιώτες) δεν εμφανίζονται ονομαστικά.
        co = r["co"] if per_holder[r["co"]] >= NAMED_MIN else generic(r["cat"])
        pts.append([
            round(lat, 5), round(lng, 5), op, idx(cos, co),
            idx(cats, r["cat"]), idx(munis, r["muni"]), r["code"], r["addr"][:90],
            int(y.group(1)) if y else 0,
        ])
    data = {
        "source": "Ενημερωτική Πύλη Κατασκευών Κεραιών ΕΕΤΤ (keraies.eett.gr)",
        "updated": time.strftime("%Y-%m-%d"),
        "fields": ["lat", "lng", "operator", "company", "category", "municipality", "code", "address", "year"],
        "operators": ["Cosmote (ΟΤΕ)", "Vodafone", "Nova", "Ραδιόφωνο, TV, λοιποί"],
        "companies": cos, "categories": cats, "municipalities": munis, "points": pts,
    }
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    print("έγραψα %s: %d κεραίες (%d χωρίς χρήσιμες συντεταγμένες), %.1f MB"
          % (out, len(pts), skipped, os.path.getsize(out) / 1e6))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", default=os.path.join(ROOT, ".cache-eett"))
    ap.add_argument("--out", default=os.path.join(ROOT, "data", "antennas.json"))
    ap.add_argument("--workers", type=int, default=6)
    ap.add_argument("--build-only", action="store_true")
    a = ap.parse_args()
    if not a.build_only:
        crawl(a.cache, a.workers)
    build(a.cache, a.out)
    sys.exit(0)
