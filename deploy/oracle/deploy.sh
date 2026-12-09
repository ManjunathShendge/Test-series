#!/bin/bash
# Deploys (or updates) the site on the server: latest code, S3 buckets, build, start, check.
# Run on the server after setup.sh and once .env.server exists:
#   sudo /opt/makemeprepare/deploy/oracle/deploy.sh
set -euo pipefail

# AWS command line in a container (no install on the server; runs on ARM). Used only for the S3 buckets.
AWS_CLI_IMAGE=amazon/aws-cli:2.43.5@sha256:3919b7efc68a94246b3b602a2dfb80ebfe4335374bce8132ba2f5fea6892e184

DIR=/opt/makemeprepare
ENV_FILE="$DIR/deploy/oracle/.env.server"
cd "$DIR"

[ -f "$ENV_FILE" ] || { echo "Missing $ENV_FILE (README step 5)"; exit 1; }
# Read the settings without echoing them.
set -a; . "$ENV_FILE"; set +a
for v in API_HOST WEB_HOST DATABASE_URL STORAGE_ACCESS_KEY STORAGE_SECRET_KEY STORAGE_BUCKET_PREFIX STORAGE_REGION; do
  [ -n "${!v:-}" ] || { echo "Set $v in .env.server"; exit 1; }
done

echo "== Latest code"
git -c safe.directory="$DIR" pull --ff-only

echo "== S3 buckets (private, encrypted, browser uploads only from the website)"
export AWS_ACCESS_KEY_ID="$STORAGE_ACCESS_KEY" AWS_SECRET_ACCESS_KEY="$STORAGE_SECRET_KEY" AWS_DEFAULT_REGION="$STORAGE_REGION"
# Passing the names alone (-e NAME) hands the values over without putting them on the command line.
docker pull -q "$AWS_CLI_IMAGE" >/dev/null
aws() { docker run --rm -e AWS_ACCESS_KEY_ID -e AWS_SECRET_ACCESS_KEY -e AWS_DEFAULT_REGION "$AWS_CLI_IMAGE" "$@"; }
cors=$(printf '{"CORSRules":[{"AllowedOrigins":["https://%s"],"AllowedMethods":["PUT","GET"],"AllowedHeaders":["*"],"ExposeHeaders":["ETag"],"MaxAgeSeconds":3000}]}' "$WEB_HOST")
for name in question-assets examiner-kyc payout-documents public-media; do
  bucket="${STORAGE_BUCKET_PREFIX}${name}"
  if ! aws s3api head-bucket --bucket "$bucket" 2>/dev/null; then
    aws s3api create-bucket --bucket "$bucket" --create-bucket-configuration "LocationConstraint=$STORAGE_REGION" >/dev/null
    echo "  created $bucket"
  fi
  aws s3api put-public-access-block --bucket "$bucket" \
    --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
  aws s3api put-bucket-cors --bucket "$bucket" --cors-configuration "$cors"
done
unset AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY

echo "== Build and start (first run takes 10-20 minutes; the malware scanner downloads its signatures)"
docker compose --env-file "$ENV_FILE" -f deploy/oracle/compose.yaml up -d --build --remove-orphans
docker image prune -f >/dev/null

echo "== Waiting for the API"
for i in $(seq 1 60); do
  if curl -fsS "https://$API_HOST/health/ready" >/dev/null 2>&1; then
    echo
    echo "Live:"
    echo "  Website: https://$WEB_HOST"
    echo "  API:     https://$API_HOST/v1"
    exit 0
  fi
  sleep 10
done
echo "The API did not become ready in 10 minutes. Logs: docker compose -f deploy/oracle/compose.yaml logs --tail 50 api caddy"
exit 1
