# NERIVA VPN

Telegram Mini App / web panel starter for the NERIVA VPN project.

## Included
- Russian responsive interface
- Five planned locations: Germany, Netherlands, Poland, Finland and Germany gaming
- Express API: `/api/health`, `/api/servers`, `/api/connect`
- Telegram Web App SDK initialization

## Run
```bash
npm install
npm start
```

## Important: not a live VPN yet
This repository contains the client panel and starter API only. No VPN nodes, HAPP subscription links, user billing, Telegram bot, or live VPN tunnel are provisioned. The connect endpoint intentionally does not generate fake configurations.

## Required next integrations
1. Provision and secure VPN nodes in the selected regions.
2. Configure a VPN control plane and real per-user subscription/config generation.
3. Create a Telegram bot and validate Telegram Web App initData server-side.
4. Add account/subscription management and payment provider after choosing a compliant provider.
5. Set Railway environment variables only after the services and secrets exist.

Never commit API keys, bot tokens, private keys, or VPN credentials.
