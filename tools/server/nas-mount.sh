#!/usr/bin/env bash
# RFP Manager: keeps the NAS mirror mounted. Installed as /usr/local/sbin/rfp-nas-mount by rfp-autoupdate; the website's
# account (rfpsvc) may run only this, through sudo (/etc/sudoers.d/rfp-nas-mount). The Universe page and the website's
# watchdog use it when the NAS folder is not on its own disk (9 Dec 2026: after a restart the RAID 1 mirror was not
# mounted, so /srv/nas was an empty folder on the system disk and File Sharing could not write).
#   rfp-nas-mount status     key=value lines: dir, mounted, device, fstab, array, timeout, empty
#   rfp-nas-mount mount      mounts the NAS folder as /etc/fstab says (refuses when files were written into the bare
#                            folder meanwhile: they would be hidden; "mount force" mounts anyway)
#   rfp-nas-mount harden     so it mounts on every start: the mirror in mdadm.conf (and the boot image), and the
#                            fstab line waits up to 60 s for it
set -euo pipefail
die() { echo "$*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die "needs root"
DIR="/srv/nas"
[ -f /etc/rfp-manager/nas ] && DIR="$(head -n1 /etc/rfp-manager/nas)"
DIR="${DIR%/}"
[[ "$DIR" =~ ^/[A-Za-z0-9._/-]+$ ]] || die "Bad NAS folder"
fstab_line() { awk -v d="$DIR" '$0 !~ /^[[:space:]]*#/ && $2 == d { print NR ": " $0 }' /etc/fstab | head -n1; }
mounted() { mountpoint -q "$DIR"; }
empty() { [ -z "$(find "$DIR" -mindepth 1 -maxdepth 1 ! -name lost+found -print -quit 2>/dev/null)" ]; }

case "${1:-}" in
  status)
    echo "dir=$DIR"
    if mounted; then echo "mounted=yes"; echo "device=$(findmnt -no SOURCE "$DIR" 2>/dev/null)"; else echo "mounted=no"; echo "device="; fi
    l="$(fstab_line)"; echo "fstab=${l}"
    if grep -qs '^ARRAY' /etc/mdadm/mdadm.conf; then echo "array=yes"; else echo "array=no"; fi
    if echo "$l" | grep -q 'x-systemd.device-timeout'; then echo "timeout=yes"; else echo "timeout=no"; fi
    if mounted || empty; then echo "empty=yes"; else echo "empty=no"; fi
    ;;
  mount)
    mounted && { echo "already mounted"; exit 0; }
    [ -n "$(fstab_line)" ] || die "There is no line for $DIR in /etc/fstab"
    if ! empty && [ "${2:-}" != force ]; then die "Files were written into $DIR while the NAS was not mounted. Move them away first, or mount anyway (they stay on the system disk, hidden under the NAS)."; fi
    mount "$DIR"
    mounted || die "The mount did not take"
    echo "mounted $(findmnt -no SOURCE "$DIR")"
    ;;
  harden)
    changed=""
    if [ -f /proc/mdstat ] && grep -q '^md' /proc/mdstat && ! grep -qs '^ARRAY' /etc/mdadm/mdadm.conf; then
      mkdir -p /etc/mdadm
      mdadm --detail --scan >> /etc/mdadm/mdadm.conf
      update-initramfs -u >/dev/null 2>&1 || true
      changed="$changed array"
    fi
    n="$(awk -v d="$DIR" '$0 !~ /^[[:space:]]*#/ && $2 == d { print NR; exit }' /etc/fstab)"
    if [ -n "$n" ] && ! sed -n "${n}p" /etc/fstab | grep -q 'x-systemd.device-timeout'; then
      cp /etc/fstab /etc/fstab.rfp-bak
      awk -v n="$n" 'NR == n { $4 = $4 ",x-systemd.device-timeout=60s" } { print }' OFS='\t' /etc/fstab > /etc/fstab.rfp-new
      mv /etc/fstab.rfp-new /etc/fstab
      systemctl daemon-reload || true
      changed="$changed fstab"
    fi
    echo "done${changed:- (nothing to change)}"
    ;;
  *) die "use: status | mount [force] | harden" ;;
esac
