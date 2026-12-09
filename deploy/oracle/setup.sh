#!/bin/bash
# One-time preparation of a fresh Oracle Cloud Ubuntu 24.04 ARM server (deploy/oracle/README.md, step 3).
# Run on the server:
#   curl -fsSL https://raw.githubusercontent.com/ManjunathShendge/Test-series/main/deploy/oracle/setup.sh | sudo bash
set -euo pipefail

REPO=https://github.com/ManjunathShendge/Test-series.git
DIR=/opt/makemeprepare

echo "== Package lists"
apt-get update -q

echo "== Server firewall: allow web traffic (Oracle's Ubuntu image blocks everything except SSH)"
# Insert before the image's catch-all REJECT rule. Done before Docker is installed so the saved
# rules contain only the image's own rules plus these two.
for port in 80 443; do
  if ! iptables -C INPUT -p tcp -m state --state NEW --dport "$port" -j ACCEPT 2>/dev/null; then
    reject=$(iptables -L INPUT --line-numbers -n | awk '$2 == "REJECT" { print $1; exit }')
    iptables -I INPUT "${reject:-1}" -p tcp -m state --state NEW --dport "$port" -j ACCEPT
  fi
done
DEBIAN_FRONTEND=noninteractive apt-get install -y -q iptables-persistent >/dev/null
netfilter-persistent save >/dev/null

echo "== Updates, git and fail2ban (blocks repeated SSH login attempts)"
DEBIAN_FRONTEND=noninteractive apt-get upgrade -y -q
DEBIAN_FRONTEND=noninteractive apt-get install -y -q ca-certificates curl git fail2ban unattended-upgrades
systemctl enable --now fail2ban

echo "== Docker and Docker Compose (Docker's own package repository)"
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc
. /etc/os-release
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu ${VERSION_CODENAME} stable" \
  > /etc/apt/sources.list.d/docker.list
apt-get update -q
DEBIAN_FRONTEND=noninteractive apt-get install -y -q docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
systemctl enable --now docker
usermod -aG docker ubuntu

echo "== Code"
if [ -d "$DIR/.git" ]; then
  git -c safe.directory="$DIR" -C "$DIR" pull --ff-only
else
  git clone --depth 1 "$REPO" "$DIR"
fi
chown -R ubuntu:ubuntu "$DIR"

echo
echo "Server prepared."
echo "Next: create $DIR/deploy/oracle/.env.server (README step 5), then run:"
echo "  sudo $DIR/deploy/oracle/deploy.sh"
