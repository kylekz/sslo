#!/bin/sh
# Keeps one dump of the database for each of the last 14 days, with everything uploaded in the admin panel
set -eu
umask 077
while true; do
  file="/backups/sslo-$(date +%F).dump"
  # Under another name until it is complete
  pg_dump --format=custom --file="$file.part"
  mv "$file.part" "$file"
  echo "wrote $file"
  find /backups -name 'sslo-*.dump' -mtime +13 -delete
  sleep 86400
done
