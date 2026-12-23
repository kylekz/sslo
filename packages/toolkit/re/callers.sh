#!/bin/zsh
# Usage: callers.sh <unpacked-xapk-dir> <Class::method regex>
here=${0:A:h}
app=${1:A}
[[ -f $here/sym.pkl ]] || "$here/dis.sh" "$app" --sig '^$' >/dev/null
exec python3 -I "$here/callers.py" "$here" "$app/arm64/lib/arm64-v8a/libil2cpp.so" \
  "$app/base/assets/bin/Data/Managed/Metadata/global-metadata.dat" "$2"
