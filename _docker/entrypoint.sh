#!/bin/sh
# Starts CannonCommander as PUID:PGID with UMASK, the way Unraid containers
# do it. PUID=0 keeps it running as root.
set -eu

PUID="${PUID:-99}"
PGID="${PGID:-100}"
UMASK="${UMASK:-000}"

case "$PUID$PGID" in
  *[!0-9]*) echo "PUID and PGID must be numbers" >&2; exit 1 ;;
esac
case "$UMASK" in
  [0-7][0-7][0-7] | [0-7][0-7][0-7][0-7]) ;;
  *) echo "UMASK must be three or four octal digits, such as 000 or 022" >&2; exit 1 ;;
esac
umask "$UMASK"

config_dir="$(dirname "$CC_CONFIG")"
mkdir -p "$config_dir/cache"
if [ ! -f "$CC_CONFIG" ]; then
  cp /app/config.default.yaml "$CC_CONFIG"
fi

# rclone mounts the remotes below /remotes as PUID. Ubuntu's AppArmor profile
# for fusermount3 allows FUSE mounts below /media but not below /remotes, so
# /remotes points at /media/remotes, the path the profile checks.
if [ ! -L /remotes ] && rmdir /remotes 2>/dev/null; then
  mkdir -p /media/remotes
  ln -s /media/remotes /remotes
fi
chown "$PUID:$PGID" /remotes/

# A path for /mnt/remotes with shared propagation sits inside the /mnt bind,
# and every start of the container doubles the mounts there on the server.
if awk '$5 == "/mnt/remotes" && / shared:/ { found = 1 } END { exit !found }' /proc/self/mountinfo; then
  echo "/mnt/remotes is mapped into this container with shared propagation. Please remove that path from the container settings, because each start doubles the mounts in /mnt/remotes on the server." >&2
fi

as_user=""
if [ "$PUID" != 0 ]; then
  # fusermount3 refuses to mount a remote for a user without a name. Unraid
  # calls 99 nobody, and the line goes first so that name finds 99 rather
  # than Alpine's own nobody.
  if ! cut -d: -f3 /etc/passwd | grep -qx "$PUID"; then
    name=cannoncommander
    [ "$PUID" = 99 ] && name=nobody
    sed -i "1i $name:x:$PUID:$PGID::/config:/sbin/nologin" /etc/passwd
  fi
  if ! cut -d: -f3 /etc/group | grep -qx "$PGID"; then
    echo "cannoncommander:x:$PGID:" >> /etc/group
  fi
  # fusermount3 opens /dev/fuse as the user, and some hosts, QNAP among them,
  # keep it for root. Docker gives the container a node of its own. In an
  # unprivileged LXC the node is the host's and stays, which costs the remotes.
  if [ -c /dev/fuse ]; then
    chgrp "$PGID" /dev/fuse 2>/dev/null && chmod g+rw /dev/fuse 2>/dev/null || true
  fi
  # Unraid keeps the Docker socket for root and the docker group. The user
  # joins the socket's group, so the storeroom can ask the engine.
  if [ -S /var/run/docker.sock ]; then
    sock_gid="$(stat -c %g /var/run/docker.sock)"
    if [ "$sock_gid" != 0 ]; then
      sock_group="$(awk -F: -v g="$sock_gid" '$3 == g { print $1; exit }' /etc/group)"
      if [ -z "$sock_group" ]; then
        sock_group=docker-host
        echo "$sock_group:x:$sock_gid:" >> /etc/group
      fi
      user="$(awk -F: -v u="$PUID" '$3 == u { print $1; exit }' /etc/passwd)"
      case " $(id -nG "$user") " in
        *" $sock_group "*) ;;
        *) addgroup "$user" "$sock_group" ;;
      esac
    fi
  fi
  # Only what the server writes itself, never the shares. The lost+found
  # mke2fs leaves at the root of a fresh volume stays as it is: on a Proxmox
  # mount point it belongs to the host's root, which an unprivileged LXC can
  # neither read nor hand over. Anything else that fails stops the start.
  find "$config_dir" -path "$config_dir/lost+found" -prune -o \( ! -user "$PUID" -o ! -group "$PGID" \) -exec chown "$PUID:$PGID" {} +

  # chown and fowner let "Set permissions the Unraid way" hand files to
  # nobody:users. Unraid keeps /boot/config readable for root alone, which
  # dac_read_search gets past, and /tmp/notifications writable for root
  # alone, which dac_override gets past. net_bind_service opens port 80
  # where ports below 1024 stay with root: Docker lowers that limit in a
  # container, an LXC on Proxmox cannot. Each is kept only when the
  # container has it, so a run without the template's capabilities still
  # starts.
  caps="+chown,+fowner"
  bounding="$(sed -n 's/^CapBnd:[[:space:]]*//p' /proc/self/status)"
  if [ $((0x$bounding & 2)) != 0 ]; then
    caps="$caps,+dac_override"
  fi
  if [ $((0x$bounding & 4)) != 0 ]; then
    caps="$caps,+dac_read_search"
  fi
  if [ $((0x$bounding & 0x400)) != 0 ]; then
    caps="$caps,+net_bind_service"
  fi
  as_user="setpriv --reuid=$PUID --regid=$PGID --init-groups --inh-caps=$caps --ambient-caps=$caps"
fi

# The server runs as a child rather than in place of this script, so the
# banner can be the last block of the startup log, printed once the server
# answers. tini hands a stop to this script and the trap passes it on.
$as_user /app/cannoncommander "$@" &
pid=$!
trap 'kill -TERM "$pid" 2>/dev/null' TERM INT

until curl -fsS -o /dev/null http://localhost:80/health 2>/dev/null; do
  kill -0 "$pid" 2>/dev/null || break
  sleep 1
done

if kill -0 "$pid" 2>/dev/null; then
  version="$(/app/cannoncommander version | sed -n 's/^[[:space:]]*Version[[:space:]]*:[[:space:]]*//p')"
  version="${version:-dev}"
  /app/print-banner.sh "CannonCommander $version" "two-pane file manager for Unraid"
  printf '  \033[0;32m✓ CANNONCOMMANDER %s IS READY\033[0m - Open the WebUI now (port 80)\n\n' "$version"
fi

status=0
wait "$pid" || status=$?
# A signal ends the wait before the server is done, so wait again for its own
# exit status.
while kill -0 "$pid" 2>/dev/null; do
  status=0
  wait "$pid" || status=$?
done
exit "$status"
