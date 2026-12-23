#!/bin/zsh
# Puts the patched game on a connected iPhone. Usage: iphone.sh sign | install | start
set -e
toolkit=${0:A:h}
root=${0:A:h:h:h}
output=$root/work/iphone
app=$output/Payload/SuperStarLOONA.app
# Only one Apple account can register an ID, so set another one if this is taken
game=${IPHONE_BUNDLE_ID:-org.sslorevival.game}

device() { xcrun devicectl list devices | grep physical | grep -oE '[0-9A-Fa-f]{8}-[0-9A-Fa-f-]{16,}' | head -1; }

# Only Xcode can get a provisioning profile from a free Apple account, so it builds an empty app with the same ID
create_profile() {
  local team=$(security find-certificate -c "Apple Development" -p | openssl x509 -noout -subject -nameopt multiline | awk '/organizationalUnitName/ {print $3}')
  ditto $toolkit/iphone $output/placeholder
  xcodebuild -quiet -project $output/placeholder/Placeholder.xcodeproj -scheme Placeholder -destination "id=$(device)" \
    -derivedDataPath $output/build -allowProvisioningUpdates -allowProvisioningDeviceRegistration \
    DEVELOPMENT_TEAM=$team PRODUCT_BUNDLE_IDENTIFIER=$game
}

sign() {
  create_profile
  local profile=$output/build/Build/Products/Debug-iphoneos/Placeholder.app/embedded.mobileprovision
  security cms -D -i $profile | plutil -extract Entitlements xml1 -o $output/entitlements.plist -
  rm -rf $output/Payload
  ditto -x -k $root/work/patched/SuperStarLOONA.ipa $output
  plutil -replace CFBundleIdentifier -string $game $app/Info.plist
  cp $profile $app/embedded.mobileprovision
  python3 $toolkit/iphone/scenes.py $app
  xcrun --sdk iphoneos clang -fobjc-arc -dynamiclib -target arm64-apple-ios13.0 -framework UIKit -framework Foundation \
    -install_name @rpath/SceneAdapter.dylib -o $app/Frameworks/SceneAdapter.dylib $toolkit/iphone/SceneAdapter.m
  codesign --force --sign "Apple Development" --timestamp=none $app/Frameworks/*
  codesign --force --sign "Apple Development" --timestamp=none --entitlements $output/entitlements.plist $app
  codesign --verify --deep --strict $app
}

case $1 in
  sign) sign ;;
  install)
    sign
    xcrun devicectl device install app --device $(device) $app ;;
  start) xcrun devicectl device process launch --terminate-existing --device $(device) $game ;;
esac
