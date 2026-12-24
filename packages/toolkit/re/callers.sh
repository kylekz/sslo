#!/bin/zsh
# Usage: callers.sh <unpacked XAPK or iPhone .app> <Class::method regex>
here=${0:A:h}
app=${1:A}
source "$here/app.sh"
[[ -f $cache ]] || "$here/dis.sh" "$app" --sig '^$' >/dev/null
exec python3 -I "$here/callers.py" "$cache" "$binary" "$metadata" "$2"
