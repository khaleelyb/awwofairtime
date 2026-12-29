# Awoof Airtime

A mobile-friendly Nigerian airtime checkout built with React, Vite, Vercel Functions, Supabase, Paystack, and VTpass. It supports MTN, Airtel, Glo, and 9mobile.

The app defaults to provider sandbox mode. Live mode can move real money and vend airtime; do not enable it until both providers have approved your accounts and the webhook is deployed and tested.

## Architecture

- `client/`: browser app. It never receives provider secrets or the Supabase service-role key.
- `api/`: Vercel serverless functions for order creation, order status, and Paystack webhooks.
- `supabase/migrations/`: database schema and atomic order-claim function.
- `shared/`: order validation shared by the browser and server.

Payment flow: the server creates a pending Supabase order, initializes Paystack checkout, verifies the signed webhook and transaction with Paystack, atomically claims the order, then calls the matching VTpass environment once. Duplicate webhooks cannot claim a second vend.

## 1. Create Supabase project and schema

1. Create a Supabase project in your Supabase dashboard.
2. Open **SQL Editor**, paste and run `supabase/migrations/20261229000000_create_airtime_orders.sql`.
3. Copy the project URL and the **service_role** key into server environment variables only. Never put the service-role key in the browser app, GitHub, or a variable prefixed with `VITE_`.

The order table has row-level security enabled without public policies. The API uses the service-role key on the server.

## 2. Configure provider credentials

For initial setup, use:

- Paystack **test secret key** (`sk_test_...`)
- VTpass **sandbox** API key and secret
- `AIRTIME_ENVIRONMENT=sandbox`

Copy `.env.example` to `.env.local` for Vercel local development, then fill in the values. Keep `.env.local` private; `.gitignore` excludes it. The example contains blank placeholders only.

Required server-side variables:

| Variable | Purpose |
| --- | --- |
| `AIRTIME_ENVIRONMENT` | `sandbox` by default; `live` selects both live providers |
| `PAYSTACK_SECRET_KEY` | Paystack secret key matching the selected environment |
| `VTPASS_API_KEY` | API key for the matching VTpass environment |
| `VTPASS_SECRET_KEY` | Secret key for the matching VTpass environment |
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase server-only service-role key |
| `APP_BASE_URL` | Public app URL; must use HTTPS in live mode |

Never commit `.env.local`, `.env.txt`, database files, or credentials. If credentials were saved in the old Python project's files, rotate them before using this app.

## 3. Install and run

Requires Node.js 22 or newer.

```powershell
npm install
npm test
npm run typecheck
npm run build
npm run dev
```

`npm run dev` starts the Vite browser app. For local serverless-function development, use the Vercel CLI (`npx vercel dev`) from this folder after configuring Vercel and `.env.local`. Do not test provider calls with live credentials locally.

## 4. Deploy through GitHub and Vercel

1. Push this repository to GitHub.
2. In Vercel, choose **Add New → Project** and import the repository.
3. Add all required variables above in **Project Settings → Environment Variables**. Start with sandbox values and redeploy after changing variables.
4. Set `APP_BASE_URL` to the deployed HTTPS URL.
5. In Paystack's webhook settings for the matching environment, set the endpoint to `https://YOUR-DOMAIN/api/paystack-webhook`.
6. Confirm the Vercel plan allows the configured webhook function duration and that a sandbox payment reaches the webhook before considering live mode.

`vercel.json` builds the Vite app and configures the Paystack webhook function duration. This project has not been linked to a Supabase or Vercel account; the cloud project, environment variables, and webhook still need to be configured.

## 5. Enable live transactions

Only after a successful sandbox end-to-end test:

1. Confirm Paystack has activated your live account.
2. Ask VTpass to provision your live API access and fund your live VTU wallet.
3. Rotate any credentials that were entered into the old `.env.example` or `.env.txt`.
4. In Vercel's **Production** environment variables, set `AIRTIME_ENVIRONMENT=live`, use the matching Paystack `sk_live_...` secret and VTpass live credentials, and keep `APP_BASE_URL` on HTTPS.
5. Redeploy and confirm the live Paystack webhook URL before accepting customer orders.

Changing the environment variable alone does not provision either provider account. A successful Paystack verification triggers a real VTpass purchase in live mode. If VTpass times out after the request was sent, the order stays claimed to prevent duplicate airtime; check the VTpass transaction history before any manual recovery.

## Scope and limitations

This is an MVP, not a fully operated production service. It has no customer accounts, admin dashboard, automated refunds, rate limiting, or automatic failed-vend reconciliation. Order status responses expose only the status, network, amount, and timestamp—not phone or email. Add operational monitoring and abuse controls before broad public promotion.
