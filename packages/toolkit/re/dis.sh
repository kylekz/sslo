#!/bin/zsh
# Usage: dis.sh <unpacked XAPK or iPhone .app> [--sig|--brief] <Class::method regex | class:regex>...
here=${0:A:h}
app=${1:A}
shift
source "$here/app.sh"
exec python3 -I "$here/dis.py" "$cache" "$binary" "$metadata" "$(xcrun -f llvm-objdump)" "$@"
