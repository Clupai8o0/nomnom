import csv, random, sys, urllib.request
src, out = sys.argv[1], sys.argv[2]
rows = []
with open(src) as f:
    for r in csv.reader(f):
        cal = float(r[1]); n = (len(r) - 6) // 7
        if 150 <= cal <= 1100 and n >= 3:
            rows.append((r[0], round(cal), round(float(r[2])), [r[6 + 7 * i + 1] for i in range(n)]))
random.seed(7); random.shuffle(rows)
base = "https://storage.googleapis.com/nutrition5k_dataset/nutrition5k_dataset/imagery/realsense_overhead/"
picked = []
for d, cal, mass, ingr in rows:
    if len(picked) >= 30:
        break
    try:
        urllib.request.urlopen(urllib.request.Request(base + d + "/rgb.png", method="HEAD"), timeout=10)
    except Exception:
        continue
    picked.append((d, cal, mass, "; ".join(ingr)))
with open(out, "w", newline="") as f:
    csv.writer(f).writerows([("dish", "kcal", "grams", "ingredients")] + picked)
print(len(picked), "picked;", "kcal range", min(p[1] for p in picked), "-", max(p[1] for p in picked))
