# Callora — Influencer Video Calling & Coin-Based Platform

A full-stack, production-ready creator economy platform where fans discover verified influencers, recharge prepaid coins via Razorpay, and have 1-to-1 live video calls priced independently by each influencer in coins per minute.

## Monorepo Layout

```
callora/
├── apps/
│   ├── api/                 # NestJS + Prisma + PostgreSQL + Socket.IO + LiveKit + Razorpay
│   └── web/                 # Next.js 14 App Router + Tailwind + Framer Motion + Recharts
├── infrastructure/          # Docker Compose, Dockerfiles, Nginx reverse proxy
├── .github/workflows/       # CI pipeline (build, Prisma push/seed, Jest tests)
└── .env.example             # Full environment template
```

## Key Capabilities

1. **Dynamic Influencer-Wise Coin Pricing** — Every creator independently sets their coins/min rate (bounded by admin min/max). Rate is locked onto `video_calls.agreed_coins_per_minute` at call creation so ongoing calls are never affected by later price edits.
2. **Prepaid Coin Wallet & Razorpay Integration** — Server-created orders, HMAC-SHA256 payment signature verification, idempotent webhook handler (`payment_webhook_events`), immutable double-entry-style `wallet_transactions` ledger, tax/gateway fee accounting breakdown, printable receipts, and referral rewards.
3. **Real-Time 1-to-1 Video Calling** — LiveKit WebRTC server SDK token generation strictly on the backend (with built-in WebRTC peer-to-peer fallback signaling via Socket.IO for zero-infra local dev).
4. **Authoritative Server-Side Billing Engine** — Periodic server-side sweep using PostgreSQL row-level locks (`SELECT ... FOR UPDATE`), unique interval constraints (`call_billing_transactions`), low-balance warnings, automatic disconnect when balance is exhausted, and guaranteed non-negative balances.
5. **Role-Based Dashboards** — User marketplace/wallet/calls, Influencer studio (pricing, availability, earnings, encrypted bank details, KYC, payout requests), and Super Admin console (approvals, overrides, commissions, finance CSV export, payouts, packages, call monitor, audit logs).

## Quick Start (Local Development)

```bash
cp .env.example apps/api/.env
# Configure DATABASE_URL to your PostgreSQL instance

npm install
npm --workspace=@callora/api run prisma:generate
npm --workspace=@callora/api exec prisma db push
npm --workspace=@callora/api run prisma:seed

# Start API (http://localhost:4000/api, Swagger at /api/docs)
npm run dev:api

# Start Web (http://localhost:3000)
npm run dev:web
```

## Demo Accounts (Seeded)

| Role | Email | Password | Notes |
|---|---|---|---|
| Super Admin | `admin@callora.app` | `Admin@1234` | Full platform control |
| User / Fan | `arjun@callora.app` | `Demo@1234` | 600 coins preloaded |
| Influencer | `rahul@callora.app` | `Demo@1234` | 25 coins/min (Online) |
| Influencer | `ananya@callora.app` | `Demo@1234` | 15 coins/min (Online) |
| Influencer | `priya@callora.app` | `Demo@1234` | 100 coins/min (Online) |
| Pending Creator | `tara@callora.app` | `Demo@1234` | Awaiting admin approval |

## External Service Setup

- **Razorpay**: Set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, and `PAYMENTS_SIMULATION_MODE=false`. Point webhook to `POST /api/payments/webhook` for `payment.captured`, `order.paid`, and `payment.failed`.
- **LiveKit**: Set `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` (and `NEXT_PUBLIC_LIVEKIT_URL`).
- **AWS S3**: Set `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_S3_BUCKET`.
- **SSL (Production)**: Terminate TLS via Certbot/Let's Encrypt or AWS ACM/ALB in front of `infrastructure/nginx.conf`.
- **Docker**: Run `docker compose -f infrastructure/docker-compose.yml up --build`.
