# GreenCity — React UI Starter

Responsive React + TypeScript UI for Web and Android (via Capacitor), based on the supplied GreenCity blueprint.

## Run
```bash
npm install
npm run dev
```

## Production build
```bash
npm run build
```

## Android wrapper
Install the Capacitor CLI when ready:
```bash
npm install -D @capacitor/cli
npx cap add android
npm run build
npx cap sync android
npx cap open android
```

## Included
- Responsive glossy dashboard and mobile bottom navigation
- Check-in, quiz, scratch card, tree plantation, wallet, live TV, leaderboard, missions and profile screens
- Local demo interactions and mock data only
- No real coin issuance, ad SDK, Google OAuth, withdrawals, or backend API is connected yet

## Backend integration required before production
Implement the blueprint's Cloudflare Workers API, D1 database, R2 image storage, Google Sign-In, Turnstile, server-side reward validation, coin ledger, ad-network policy review, monthly settlement and admin controls. Never trust client-side coin calculations.
