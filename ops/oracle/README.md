# LYNQQ API on Oracle Cloud Always Free

No sleep, no SMTP block, real CPU for FFmpeg — the free tier is enough for
this workload. Estimated setup time: ~30–45 minutes (mostly waiting for the
instance to be allocated).

## 1. Create the Oracle account + instance

1. Sign up at cloud.oracle.com (card verification, no charge — Always Free
   resources only). Pick home region **Mumbai (ap-mumbai-1)** if available.
2. **Compute → Instances → Create instance**
   - Image: **Ubuntu 24.04**
   - Shape: **VM.Standard.A1.Flex** (ARM) — OCPU `4`, Memory `24 GB`
     (this is the Always Free ceiling). If you see "out of capacity",
     try another Availability Domain, or fall back to
     **VM.Standard.E2.1.Micro** (AMD, 1 OCPU / 1 GB — works, slower clips).
   - SSH key: generate one (`ssh-keygen -t ed25519`), upload the public key.
   - Networking: keep the default public subnet; note the **public IP**.
3. In the VCN **Security List** add ingress rules:
   - `22/tcp` from `0.0.0.0/0` (SSH — restrict to your IP later)
   - `80/tcp`, `443/tcp` from `0.0.0.0/0`

## 2. Server bootstrap (SSH in)

```bash
sudo apt update && sudo apt install -y git nginx certbot python3-certbot-nginx ufw
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
sudo npm install -g pm2
sudo ufw allow 22 && sudo ufw allow 80 && sudo ufw allow 443 && sudo ufw --force enable
```

## 3. App deploy

```bash
git clone https://github.com/omprakashnahak9/Lynqq.git ~/lynqq
cd ~/lynqq/backend
cp .env.example .env   # then fill EVERY value from Render's environment
npm install --include=dev && npm run build
```

Copy the production env from Render (dashboard → Environment), including the
secrets we added: `ACCESS_TOKEN_SECRET`, `MEETING_TOKEN_SECRET`,
`PAYOUT_ENCRYPTION_SECRET`, `DATABASE_URL`, Cloudinary/Razorpay/Gemini/Groq
keys, SMTP or `RESEND_API_KEY`, `COOKIE_SECURE=true`, `COOKIE_SAMESITE=none`,
`TRUST_PROXY=1` (nginx proxy), `FRONTEND_URL=https://www.lynqq.space`.

> MongoDB Atlas: allow `0.0.0.0/0` in Network Access (the instance has an
> ephemeral public IP unless you reserve one).

## 4. Run under PM2 + nginx

```bash
sudo mkdir -p /var/log/lynqq && sudo chown $USER /var/log/lynqq
pm2 start ~/lynqq/ops/oracle/ecosystem.config.cjs
pm2 save && pm2 startup   # run the printed command to survive reboots
sudo cp ~/lynqq/ops/oracle/nginx.conf /etc/nginx/sites-available/lynqq-api
sudo ln -s ../sites-available/lynqq-api /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```

## 5. DNS + TLS

1. Point `api.lynqq.space` (A record) at the instance public IP in your DNS
   provider. Optionally reserve the IP in Oracle (Networking → Reserved
   Public IPs) so it survives instance restarts.
2. ```bash
   sudo certbot --nginx -d api.lynqq.space
   ```
3. Point the frontend at it: Vercel env `VITE_BACKEND_URL=https://api.lynqq.space`,
   and set the same in Render if you keep it as fallback — then redeploy the
   frontend.

## 6. Verify

```bash
curl https://api.lynqq.space/health
pm2 logs lynqq-api
```

## 7. Keep the free instance from being reclaimed

Oracle may reclaim Always-Free instances that look idle. The running API
plus normal traffic usually counts as active; for safety add a lightweight
cron ping every 5 minutes:

```bash
crontab -e
# */5 * * * * curl -fs https://api.lynqq.space/health >/dev/null 2>&1
```

## Updates later

```bash
cd ~/lynqq && git pull
cd backend && npm install --include=dev && npm run build
pm2 restart lynqq-api
```
