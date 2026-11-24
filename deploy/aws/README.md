# Staging on one AWS server (Mumbai)

One small EC2 server runs the website, the API (with background jobs inside it) and the malware scanner, behind automatic HTTPS. The database stays on Supabase (Mumbai, already migrated) and uploaded files go to S3 (Mumbai). Paid from the AWS free-plan credits; expect roughly USD 20 a month (server, disk and public IP), so check the credit balance on the EC2 dashboard.

Addresses use the free `sslip.io` names built from the server's IP (`https://app.<ip>.sslip.io`, `https://api.<ip>.sslip.io`) until a real domain is pointed at the server.

## 1. Launch the server (EC2 console, region Asia Pacific (Mumbai))

1. EC2 > **Launch instance**.
2. Name: `makemeprepare-staging`.
3. Image: **Amazon Linux 2023** (64-bit x86).
4. Instance type: **t3.small** (2 GB; the malware scanner needs it).
5. Key pair: **Proceed without a key pair** (you connect from the browser).
6. Network settings: allow **SSH**, **HTTPS** and **HTTP** traffic from the internet (HTTP is only used to obtain the certificates).
7. Storage: **20 GiB gp3**.
8. **Launch instance**.
9. EC2 > **Elastic IPs** > **Allocate Elastic IP address** > **Allocate**, then **Actions > Associate**, choose the instance. This keeps the address fixed. Note the IP.

## 2. S3 access for file uploads (IAM console)

1. IAM > **Users** > **Create user**, name `mmp-staging-s3`, no console access.
2. Permissions: **Attach policies directly** > **Create policy** > JSON, paste the policy below, name it `mmp-staging-s3`, then attach it to the user.
3. Open the user > **Security credentials** > **Create access key** > *Application running outside AWS*. Keep the two values for step 4; they are shown once.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:CreateBucket", "s3:ListBucket", "s3:GetBucketLocation", "s3:PutBucketCORS", "s3:GetBucketCORS", "s3:PutBucketPublicAccessBlock", "s3:GetBucketPublicAccessBlock"],
      "Resource": "arn:aws:s3:::mmp-staging-*"
    },
    {
      "Effect": "Allow",
      "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
      "Resource": "arn:aws:s3:::mmp-staging-*/*"
    }
  ]
}
```

The key can only touch buckets named `mmp-staging-*`.

## 3. Prepare the server

EC2 > Instances > select the server > **Connect** > **EC2 Instance Connect** > **Connect**. In the browser terminal:

```bash
curl -fsSL https://raw.githubusercontent.com/ManjunathShendge/Test-series/main/deploy/aws/setup.sh | sudo bash
```

## 4. Settings file

On your computer, in the repository folder:

```bash
node deploy/aws/make-server-env.mjs <the Elastic IP>
```

It writes `deploy/aws/.env.server` (gitignored, never printed) from your local `.env` files. Open it, replace `PASTE_ACCESS_KEY_ID_HERE` and `PASTE_SECRET_ACCESS_KEY_HERE` with the key from step 2, and copy the whole file.

In the server terminal:

```bash
sudo nano /opt/makemeprepare/deploy/aws/.env.server
```

Paste, save (Ctrl+O, Enter) and exit (Ctrl+X), then `sudo chmod 600 /opt/makemeprepare/deploy/aws/.env.server`.

## 5. Deploy

```bash
sudo /opt/makemeprepare/deploy/aws/deploy.sh
```

The first run takes 10-20 minutes. It ends by printing the website and API addresses.

## 6. Website sign-in

Firebase console > Authentication > Settings > **Authorized domains** > add `app.<ip-with-dashes>.sslip.io`.

## Updates

After new code is pushed to `main`, run `sudo /opt/makemeprepare/deploy/aws/deploy.sh` again. To add a provider key (email, analytics, AI, payments), add it to `.env.server` (names in `.env.example`) and run the same command.

## Useful commands

- Status: `sudo docker compose -f /opt/makemeprepare/deploy/aws/compose.yaml ps`
- Logs: `sudo docker compose -f /opt/makemeprepare/deploy/aws/compose.yaml logs --tail 100 api`

Database migrations are not run from this server (it holds only the restricted roles); run them from a developer machine as in SETUP "Supabase staging".
