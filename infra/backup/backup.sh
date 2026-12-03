#!/usr/bin/env bash
# Periyodik pg_dump yedeği. Dosyalar /backups/iks-YYYYmmdd-HHMMSS.dump (custom format).
# Geri yükleme:  pg_restore --clean --if-exists -d iks /backups/iks-....dump
# NOT: Şifreli alanlar (TC, IBAN, maaş...) yedekte de şifrelidir; FIELD_ENCRYPTION_KEYS
# olmadan geri yüklenen veri okunamaz. Anahtarları yedeklerden AYRI saklayın.
set -euo pipefail
INTERVAL="${BACKUP_INTERVAL_SECONDS:-86400}"
RETENTION="${BACKUP_RETENTION_DAYS:-14}"
while true; do
  ts="$(date +%Y%m%d-%H%M%S)"
  file="/backups/${PGDATABASE}-${ts}.dump"
  if pg_dump -Fc -f "${file}.tmp" && mv "${file}.tmp" "$file"; then
    echo "[yedek] $file ($(du -h "$file" | cut -f1))"
  else
    echo "[yedek] HATA: pg_dump başarısız" >&2
    rm -f "${file}.tmp"
  fi
  find /backups -name "${PGDATABASE}-*.dump" -mtime "+${RETENTION}" -delete
  sleep "$INTERVAL"
done
