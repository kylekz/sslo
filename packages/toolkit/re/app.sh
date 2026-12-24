# Sourced by dis.sh and callers.sh. Sets the paths for $app, which is an unpacked XAPK or the .app folder of the iPhone.
if [[ -d $app/Frameworks ]]; then
  cache=$here/sym-iphone.pkl
  binary=$app/Frameworks/UnityFramework.framework/UnityFramework
  metadata=$app/Data/Managed/Metadata/global-metadata.dat
else
  cache=$here/sym.pkl
  binary=$app/arm64/lib/arm64-v8a/libil2cpp.so
  metadata=$app/base/assets/bin/Data/Managed/Metadata/global-metadata.dat
fi
