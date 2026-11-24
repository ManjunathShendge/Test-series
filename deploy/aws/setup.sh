#!/bin/bash
# One-time preparation of a fresh Amazon Linux 2023 server (deploy/aws/README.md, step 3).
# Run on the server:
#   curl -fsSL https://raw.githubusercontent.com/ManjunathShendge/Test-series/main/deploy/aws/setup.sh | sudo bash
set -euo pipefail

REPO=https://github.com/ManjunathShendge/Test-series.git
DIR=/opt/makemeprepare
COMPOSE_VERSION=v5.8.0
COMPOSE_SHA256=b8840f5008c447f41fce0a57ae3adeab42c89b1eb6e6012524bcabbfb4ffbaf6

echo "== Swap (2 GB): building the images needs more memory than a 2 GB server has"
if ! swapon --show | grep -q /swapfile; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile >/dev/null
  swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

echo "== Docker and git"
dnf install -y -q docker git
systemctl enable --now docker
usermod -aG docker ec2-user

echo "== Docker Compose ${COMPOSE_VERSION} (checksum verified)"
mkdir -p /usr/local/lib/docker/cli-plugins
curl -fsSL -o /tmp/docker-compose "https://github.com/docker/compose/releases/download/${COMPOSE_VERSION}/docker-compose-linux-x86_64"
echo "${COMPOSE_SHA256}  /tmp/docker-compose" | sha256sum -c -
install -m 0755 /tmp/docker-compose /usr/local/lib/docker/cli-plugins/docker-compose

echo "== Code"
if [ -d "$DIR/.git" ]; then
  git -c safe.directory="$DIR" -C "$DIR" pull --ff-only
else
  git clone --depth 1 "$REPO" "$DIR"
fi
chown -R ec2-user:ec2-user "$DIR"

echo
echo "Server prepared."
echo "Next: create $DIR/deploy/aws/.env.server (README step 4), then run:"
echo "  sudo $DIR/deploy/aws/deploy.sh"
