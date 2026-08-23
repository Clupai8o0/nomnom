#!/usr/bin/env bash
# Downloads the USDA FoodData Central bulk JSON we import.
#   Foundation Foods — ~1k lab-analysed whole foods, refreshed twice a year
#   SR Legacy        — ~7.8k whole foods, frozen at 2018-04, still the best
#                      household-portion table there is ("1 medium" = 118 g)
# Re-runnable: skips anything already downloaded.
set -euo pipefail

DEST="${1:-data/usda}"
BASE="https://fdc.nal.usda.gov/fdc-datasets"
mkdir -p "$DEST"

latest_foundation=$(
  curl -sL --max-time 60 https://fdc.nal.usda.gov/download-datasets |
    grep -oE 'FoodData_Central_foundation_food_json_[0-9-]+\.zip' |
    sort -u | tail -1
)
: "${latest_foundation:?could not find a foundation dataset on the download page}"

for archive in "$latest_foundation" "FoodData_Central_sr_legacy_food_json_2018-04.zip"; do
  if [ -f "$DEST/$archive" ]; then
    echo "have  $archive"
  else
    echo "get   $archive"
    curl -fL --max-time 900 -o "$DEST/$archive" "$BASE/$archive"
  fi
  unzip -o -q -j "$DEST/$archive" -d "$DEST"
done

echo
ls -lh "$DEST"/*.json
