# NERIVA VPN

Telegram Mini App / web panel starter for the NERIVA VPN project.

## Public links
- Telegram bot: https://t.me/NerivaVPN_bot
- Web panel: https://neriva-vpn-production.up.railway.app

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
This repository contains the client panel and starter API only. No VPN nodes, HAPP subscription links, user billing, or live VPN tunnel are provisioned. The connect endpoint intentionally does not generate fake configurations.

## Telegram Mini App setup
The public bot username is `@NerivaVPN_bot`. The bot's Mini App launch button still needs to be configured in BotFather to point to:
`https://neriva-vpn-production.up.railway.app/`

## Required next integrations
1. Provision and secure VPN nodes in the selected regions.
2. Configure a VPN control plane and real per-user subscription/config generation.
3. Set the bot's Web App menu button in BotFather to the deployed HTTPS panel URL.
4. Add account/subscription management and payment provider after choosing a compliant provider.
5. Set Railway environment variables only after the services and secrets exist.

Never commit API keys, bot tokens, private keys, or VPN credentials.

## Deployment verification
The Railway production deployment was verified: `/api/health` returned HTTP 200, and the browser check confirmed the home page, `#servers`, and the Germany entry are visible. The current app is a frontend/API starter; server locations are planned, not live VPN endpoints.
