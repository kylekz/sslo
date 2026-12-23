#!/bin/zsh
# Usage: dis.sh <unpacked-xapk-dir> [--sig|--brief] <Class::method regex | class:regex>...
here=${0:A:h}
app=${1:A}
shift
exec python3 -I "$here/dis.py" "$here" "$app/arm64/lib/arm64-v8a/libil2cpp.so" \
  "$app/base/assets/bin/Data/Managed/Metadata/global-metadata.dat" "$(xcrun -f llvm-objdump)" "$@"
