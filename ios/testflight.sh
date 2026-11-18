#!/bin/zsh
# Archive nomnom (the app and its share extension) for TestFlight.
#
#   ios/testflight.sh          build and sign an .ipa in /tmp/nomnom-testflight; nothing leaves this Mac
#   ios/testflight.sh upload   the same, then send it to App Store Connect
#
# Needs: Xcode signed in to the paid team QL7UNKBS7B (Settings > Accounts) and
# an App Store Connect app record for com.clupai.nomnom. Talks to
# https://nomnom.clupai.com. The build number is the UTC date, then the
# second of that day (20261118.41725), so each upload is higher than the last,
# whatever the clock or time zone does; the version is MARKETING_VERSION.
set -euo pipefail
cd "${0:A:h}"

mode=${1:-export}
if [[ "$mode" != export && "$mode" != upload ]]; then
    echo "usage: $0 [upload]" >&2
    exit 2
fi
out=/tmp/nomnom-testflight
now=$(date -u +%s)
build="$(date -u -r "$now" +%Y%m%d).$(( now % 86400 ))"
rm -rf "$out"
mkdir -p "$out"

echo "Archiving build $build..."
if ! xcodebuild -project nomnom.xcodeproj -scheme nomnom -configuration Release \
        -destination 'generic/platform=iOS' -archivePath "$out/nomnom.xcarchive" \
        -allowProvisioningUpdates CURRENT_PROJECT_VERSION="$build" archive > "$out/archive.log" 2>&1; then
    grep -E "error:" "$out/archive.log" | head -20 >&2 || true
    tail -20 "$out/archive.log" >&2
    echo "Full log: $out/archive.log" >&2
    exit 1
fi

cat > "$out/export.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>method</key>
    <string>app-store-connect</string>
    <key>destination</key>
    <string>$mode</string>
    <key>teamID</key>
    <string>QL7UNKBS7B</string>
    <key>signingStyle</key>
    <string>automatic</string>
    <key>uploadSymbols</key>
    <true/>
    <key>manageAppVersionAndBuildNumber</key>
    <false/>
</dict>
</plist>
EOF

echo "Exporting ($mode)..."
# Xcode packs the .ipa with /usr/bin/rsync, which runs whatever `rsync` comes
# first on PATH for its other end; Homebrew's 3.x rejects Apple's flags.
if ! PATH="/usr/bin:/bin:/usr/sbin:/sbin:$PATH" xcodebuild -exportArchive -archivePath "$out/nomnom.xcarchive" -exportOptionsPlist "$out/export.plist" \
        -exportPath "$out" -allowProvisioningUpdates > "$out/export.log" 2>&1; then
    tail -40 "$out/export.log" >&2
    echo "Full log: $out/export.log" >&2
    exit 1
fi

if [[ "$mode" == upload ]]; then
    echo "Uploaded build $build. It shows in TestFlight once Apple finishes processing (about 10-30 minutes)."
else
    echo "Built $out/nomnom.ipa (build $build). '$0 upload' builds a fresh one and sends it to TestFlight."
fi
