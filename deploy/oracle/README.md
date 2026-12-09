# Staging on one Oracle Cloud server (Mumbai)

One Always Free ARM server runs the website, the API (with background jobs inside it) and the malware scanner, behind automatic HTTPS. The database stays on Supabase (Mumbai, already migrated) and uploaded files go to S3 (Mumbai). Within the Always Free limits this costs nothing.

Addresses use the free `sslip.io` names built from the server's IP (`https://app.<ip>.sslip.io`, `https://api.<ip>.sslip.io`) until a real domain is pointed at the server.

## 1. Account and server (Oracle Cloud console)

1. Sign up at cloud.oracle.com with home region **India West (Mumbai)**. The home region cannot be changed later. Stay on the free account; no upgrade is needed.
2. **Compute > Instances > Create instance**.
3. Name: `makemeprepare-staging`.
4. Image: **Change image > Ubuntu > Canonical Ubuntu 24.04** (not Minimal).
5. Shape: **Change shape > Ampere > VM.Standard.A1.Flex**, **2 OCPUs**, **12 GB memory** (half of the free allowance).
6. Networking: **Create new virtual cloud network** and **Create new public subnet**; keep **Automatically assign public IPv4 address** on.
7. SSH keys: **Generate a key pair for me > Save private key**. Keep the file safe; it is the only way in.
8. Boot volume: keep the default (about 47 GB; 200 GB is free in total).
9. **Create**. If it says **Out of capacity**, try again later; this is common for free ARM servers and passes.

## 2. Network: open the web ports and fix the address

1. On the instance page, open the subnet link > its **Security List** (Default Security List) > **Add Ingress Rules**:
   - Source CIDR `0.0.0.0/0`, IP protocol **TCP**, destination port **80**;
   - **+ Another Ingress Rule**: same, destination port **443**.

   Port 80 is only used to obtain the HTTPS certificates. The server's own firewall is opened by `setup.sh` in step 3.
2. Fixed IP: instance page > **Attached VNICs** > the VNIC > **IPv4 Addresses** > **⋮ > Edit** > **No public IP** > **Update**. Then **⋮ > Edit** again > **Reserved public IP** > **Create new reserved IP address** > **Update**. Note the new IP.

## 3. Prepare the server

On your computer, in PowerShell (use the path of the key saved in step 1):

```powershell
ssh -i $HOME\Downloads\ssh-key-<date>.key ubuntu@<the reserved IP>
```

Answer `yes` to the first-connection question. On the server:

```bash
curl -fsSL https://raw.githubusercontent.com/ManjunathShendge/Test-series/main/deploy/oracle/setup.sh | sudo bash
```

It opens ports 80 and 443 in the server firewall, installs updates, Docker, git and fail2ban, and downloads the code to `/opt/makemeprepare`. Automatic security updates are on in Ubuntu by default; password login is off (key only).

## 4. S3 access for file uploads (AWS IAM console)

Uploaded files stay in S3 because browsers upload straight to the bucket, which needs bucket upload rules (CORS) that Oracle Object Storage does not offer.

1. IAM > **Users** > **Create user**, name `mmp-staging-s3`, no console access.
2. Permissions: **Attach policies directly** > **Create policy** > JSON, paste the policy below, name it `mmp-staging-s3`, then attach it to the user.
3. Open the user > **Security credentials** > **Create access key** > *Application running outside AWS*. Keep the two values for step 5; they are shown once.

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

## 5. Settings file

On your computer, in the repository folder:

```bash
node deploy/oracle/make-server-env.mjs <the reserved IP>
```

It writes `deploy/oracle/.env.server` (gitignored, never printed) from your local `.env` files. Open it, replace `PASTE_ACCESS_KEY_ID_HERE` and `PASTE_SECRET_ACCESS_KEY_HERE` with the key from step 4, and copy the whole file.

In the server terminal:

```bash
sudo nano /opt/makemeprepare/deploy/oracle/.env.server
```

Paste, save (Ctrl+O, Enter) and exit (Ctrl+X), then `sudo chmod 600 /opt/makemeprepare/deploy/oracle/.env.server`.

## 6. Deploy

```bash
sudo /opt/makemeprepare/deploy/oracle/deploy.sh
```

The first run takes 10-20 minutes. It ends by printing the website and API addresses.

## 7. Website sign-in

Firebase console > Authentication > Settings > **Authorized domains** > add `app.<ip-with-dashes>.sslip.io`.

## Updates

After new code is pushed to `main`, run `sudo /opt/makemeprepare/deploy/oracle/deploy.sh` again. To add a provider key (email, analytics, AI, payments), add it to `.env.server` (names in `.env.example`) and run the same command.

## If the server stops

On a free account Oracle may stop a server that has been almost unused for a week. Oracle console > Compute > Instances > the server > **Start**. The site comes back on its own a few minutes later (every service restarts with the server). If the server was removed instead, create a new one (steps 1-3, attach the same reserved IP) and run steps 5-6 again; all data is in Supabase and S3.

## Backups

Nothing on this server needs a backup to recover: the code is in git, the data is in Supabase and S3, and the settings file can be regenerated (step 5). For a quick restore of the whole server, Oracle console > the instance > **Boot volume** > **Boot volume backups** > **Create**; five backups are free.

## Useful commands

- Status: `sudo docker compose -f /opt/makemeprepare/deploy/oracle/compose.yaml ps`
- Logs: `sudo docker compose -f /opt/makemeprepare/deploy/oracle/compose.yaml logs --tail 100 api`

Database migrations are not run from this server (it holds only the restricted roles); run them from a developer machine as in SETUP "Supabase staging".
