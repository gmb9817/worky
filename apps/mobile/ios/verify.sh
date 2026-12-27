#!/bin/sh
set -eu
cd "$(dirname "$0")"
if [ -f ../build.mjs ]; then
  node build.mjs
fi
test -s ../dist/ios-web/worky.js
for f in App/Info.plist Widget/Info.plist Shared/Worky.entitlements Shared/PrivacyInfo.xcprivacy Worky.xcodeproj/project.pbxproj; do
  plutil -lint "$f"
done
mkdir -p ../dist
xcrun --sdk macosx swiftc -parse-as-library App/Profile.swift Tests/Profiles.swift -o ../dist/check-profiles
../dist/check-profiles
xcodebuild -project Worky.xcodeproj -scheme Worky -configuration Debug \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath ../dist/iOSBuild \
  CODE_SIGNING_ALLOWED=NO build
