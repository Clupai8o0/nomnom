#!/bin/zsh
# Build, install and open nomnom on a plugged-in iPhone.
#
#   ios/run-on-iphone.sh            talks to https://nomnom.clupai.com
#   ios/run-on-iphone.sh local      talks to this Mac's dev server (same Wi-Fi)
#   ios/run-on-iphone.sh <url>      talks to any server
#
# Needs: Xcode signed in to the Apple ID of the paid team QL7UNKBS7B (Settings > Accounts),
# the phone unlocked and trusting this Mac, and Developer Mode on
# (Settings > Privacy & Security > Developer Mode, then restart the phone).
set -euo pipefail
cd "${0:A:h}"

api="https://nomnom.clupai.com"
if [[ "${1:-}" == "local" ]]; then
    ip=$(ipconfig getifaddr en0 || true)
    if [[ -z "$ip" ]]; then
        echo "No Wi-Fi address on en0; pass the server URL instead." >&2
        exit 1
    fi
    api="http://$ip:3000"
elif [[ -n "${1:-}" ]]; then
    api="$1"
fi

json=$(mktemp)
xcrun devicectl list devices --json-output "$json" >/dev/null
udid=$(python3 - "$json" <<'EOF'
import json, sys
devices = json.load(open(sys.argv[1]))["result"]["devices"]
for d in devices:
    hw = d.get("hardwareProperties", {})
    # Real phones leave `reality` empty; the tunnel opens on demand, so a
    # paired phone shows "disconnected" until the install starts.
    if hw.get("platform") == "iOS" and hw.get("reality") != "simulated" \
            and d.get("connectionProperties", {}).get("pairingState") == "paired":
        print(hw["udid"])
        break
EOF
)
rm -f "$json"
if [[ -z "$udid" ]]; then
    echo "No iPhone found. Plug it in, unlock it and tap Trust." >&2
    exit 1
fi

echo "Building for $udid against $api"
xcodebuild -project nomnom.xcodeproj -scheme nomnom -configuration Debug \
    -destination "id=$udid" -derivedDataPath build/device \
    -allowProvisioningUpdates NOMNOM_API_URL="$api" build \
    | grep -E "error:|warning: .*nomnom/|BUILD" || true

app=build/device/Build/Products/Debug-iphoneos/nomnom.app
if [[ ! -d "$app" ]]; then
    echo "Build failed (see above)." >&2
    exit 1
fi
xcrun devicectl device install app --device "$udid" "$app"
xcrun devicectl device process launch --device "$udid" com.clupai.nomnom \
    || echo "Installed. If it won't open: Settings > General > VPN & Device Management > trust the developer."
