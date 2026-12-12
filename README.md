<p align="left"><img src="public/favicon.svg" width="56" alt="WHAT IF? logo: a timeline forking into alternate paths" /></p>

# WHAT *if?* — the alternative-history simulator for crypto traders

> Traders judge their strategy by what actually happened. **WHAT IF?** lets them replay the market and find out what would have happened if they had decided differently.

**Track:** Long Tail — Trading & Financial Markets with CoinGecko Data
**Live demo:** https://hackathon-virid-five.vercel.app · **Demo video:** _add your Loom/YouTube link here_

Quick links for judges:
- With a real Solana wallet already loaded: https://hackathon-virid-five.vercel.app/?wallet=86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY
- Light mode: https://hackathon-virid-five.vercel.app/?theme=light

![Decision Timeline](docs/screenshots/02-pool-decisions.png)

## What it does

Pick any coin, any Solana DEX pool (including long-tail memecoins), or **import the tokens in your own Solana wallet**. Mark when you bought, then compare alternate histories side by side:

| Question | Scenario |
| --- | --- |
| What if I had sold 50% instead of holding? | **Partial sell** (size and timing) |
| What if I had entered 3 days earlier? | **Different entry** (± N candles) |
| What if I had used a 10% stop-loss? | **Stop-loss** (fixed or trailing) |
| What if I had provided liquidity instead of holding the token? | **LP** (constant-product x·y=k, impermanent loss and fee income) |
| What if I had exited when trading volume started declining? | **Volume-fade exit** (fast vs slow volume average) |
| What if I had taken profit at +50%? | **Take-profit** |
| What if I had averaged in? | **DCA** |
| What if I had made *these exact* trades? | **My timeline**: your own Sell and Buy-back decisions placed on the chart |

### The verdict

The top of the page answers the question in plain English and updates live: *"What if you'd **used a 20% trailing stop**? **+$553** more than holding, which lost 13.3%."* It also shows the perfect-hindsight exit as a reference point. When no alternative beats holding, it says so.

### The main feature: the Decision Timeline

- **Scrub through history.** Drag the scrubber (a mini price line with the entry flag and your decision ticks), click either chart, or use ← → keys. A synced cursor runs through the price/volume chart and through the *portfolio value by alternate history* chart.
- **Make decisions at the cursor.** Use *Set entry here*, *Sell X%* or *Buy back X%*. Each decision appears as a marker on the chart and the *My timeline* scenario updates right away.
- **Hide the future.** Everything after the cursor is blanked out (hatched on the scrubber). Press ▶ or <kbd>space</kbd> to replay history candle by candle and decide *blind*, the way you actually had to. The verdict and leaderboard show the outcome **as of the cursor**.
- **Leaderboard.** Every alternate history is ranked live, with an animated reorder as the replay runs. Each row shows value, $ gap to holding (with a diverging bar), return, max drawdown, number of fills and a sparkline of its equity curve.
- **Trade log.** Select a scenario to see each fill (date, side, size, price, reason). Its exits are marked on the price chart.
- **Share sim.** The whole setup (asset, entry, decisions, scenarios, replay point) is stored in the URL, so you can send someone the exact counterfactual.

### Finding something to simulate

Press <kbd>⌘K</kbd> (or click the asset name) to open the palette. You can search coins and Solana pools, paste any token or pool address, pick from trending Solana pools, or switch to **Your wallet** to choose one of your own holdings.

## Design

The interface uses an editorial "ink / ivory / signal" system: Instrument Serif for the questions, Bricolage Grotesque (condensed, heavy) for asset names and numbers, and Fragment Mono for data and numbered section labels. Details:

- **Logo:** the mark is a single timeline that forks at a decision node. The solid line is what happened, the dashed lines are paths not taken, and the orange branch is the better alternate history. The same fork is drawn behind the hero and animates on load.
- **Light and dark modes:** the toggle sits in the top bar and your choice is remembered. Light mode uses a warm paper palette, and scenario colors switch to higher-contrast versions so every line stays readable.
- **Motion:** built with [Motion](https://motion.dev). Numbers count up, leaderboard rows reorder smoothly, decisions pop onto the chart, and the palette and verdict ease in. Motion is turned down automatically for people who set "reduce motion" in their OS.
- **Responsive:** the layout adapts from wide desktop down to phone width.

## How the CoinGecko API is used

All market data comes from the CoinGecko API, through a small server-side proxy (`api/cg.ts`). The proxy keeps the key secret, allows only specific endpoints and caches responses to save quota.

| Endpoint | Used for |
| --- | --- |
| `GET /onchain/networks/solana/pools/{pool}/ohlcv/{day\|hour}` (`aggregate=1/4`, `currency=usd`, `token=base`) | Full OHLCV history for Solana DEX pools at 1D, 4H and 1H. Real intrabar high/low is used to fill stop-loss and take-profit orders. |
| `GET /coins/{id}/market_chart` | Price and volume history for listed coins (daily for 365 days; hourly for 1H/4H) |
| `GET /onchain/networks/solana/pools/{pool}` | Pool liquidity and 24h volume. Used to show pool health and to **estimate LP fee APR** (24h volume × fee tier ÷ liquidity × 365). |
| `GET /onchain/networks/solana/tokens/multi/{addresses}?include=top_pools` | Turns wallet mints into price, `coingecko_coin_id`, top pool and liquidity. Also resolves a pasted token address. |
| `GET /onchain/search/pools?network=solana` and `GET /search` | Asset search across Solana pools and coins |
| `GET /onchain/networks/solana/trending_pools?include=base_token` | "Trending on Solana" in the palette, with token images |

The data drives the product. Every number in the results table comes from replaying CoinGecko candles. Volume drives the volume-fade exit, liquidity and volume drive the LP APR, and the token data decides which wallet holdings are worth simulating. Data is attributed in the footer ("Data provided by CoinGecko", with the CoinGecko logo) and in the palette, following CoinGecko's attribution guide.

## How Solana is used

- **Wallet connection** (Phantom, Solflare, Backpack via the injected provider) from the **Connect wallet** button. You can also **paste any address**, click **Try a demo wallet**, or open the app with `?wallet=<address>`. Nothing is signed; only the public key is read.
- **Onchain holdings import** (`api/holdings.ts`): the server reads native SOL (`getBalance`) and every SPL Token and Token-2022 account (`getTokenAccountsByOwner`, jsonParsed) straight from Solana mainnet RPC.
- Each mint is enriched with CoinGecko onchain data. Holdings are ranked by **exitable value**, min(position value, pool liquidity), so that spam airdrops with fake prices do not dominate. Tokens in pools with less than $5k liquidity are hidden.
- Click a holding to run a **personalized simulation**. Position size switches to your actual token amount (a "Your wallet" badge shows it), and every scenario answers "what if I had managed *my* bag differently?". Tokens without a CoinGecko coin listing fall back to their top Solana pool's OHLCV, so long-tail memecoins work too.
- Every DEX pool you can simulate is a Solana pool (Raydium, Orca, Meteora, pump.fun AMM and others), using CoinGecko's `solana` network data.

## Are the numbers right? (methodology and risk handling)

- **No look-ahead.** Rules are evaluated candle by candle. A rule at candle *i* only sees candles 0…*i*.
- **Same capital, same window.** Every scenario starts with the same USD (or your wallet amount × entry price) and is measured over the same series. Scenarios that enter earlier hold cash until their entry.
- **Fees and slippage.** A configurable % (default 0.3%) is charged on every buy and sell, including the swap into an LP position.
- **Fills.** Discretionary decisions fill at the candle close. For pools with real OHLC, stops fill at the stop price, or at the open if price gapped through it. Take-profits fill at the target, or at the open if it gapped above. Coin series are close-only, so stops are evaluated on closes; the UI says so.
- **LP model.** Full-range constant product against USDC: value = V₀·√(P/P₀). Impermanent loss is reported against a 50/50 hold. Fees accrue at the given APR on the current position value and are not compounded. In pool mode the APR is prefilled from live pool volume and liquidity, assuming a 0.25% fee tier. You can edit it.
- **Max drawdown** is measured on each scenario's equity curve.
- **Tests.** `npm test` runs unit tests that check the engine against hand-computed results (fees, partial sells, close and intrabar stops, trailing stops, take-profit, volume exit, LP impermanent loss at 4×, shifted entry, DCA, timeline decisions, drawdown).

Not financial advice: this is a tool for reviewing past decisions.

## Setup (run it locally)

Requirements: Node 20+.

```bash
git clone https://github.com/reactjay/what-if-simulator
cd what-if-simulator
npm install
cp .env.example .env      # add your CoinGecko key (optional, see below)
npm run dev               # http://localhost:5173
npm test                  # engine unit tests
```

`.env`:

```
COINGECKO_API_KEY=        # Pro/Analyst key (or Demo key with COINGECKO_PLAN=demo)
COINGECKO_PLAN=pro        # pro | demo
SOLANA_RPC_URL=           # optional; defaults to public mainnet RPC
```

With no key, the app still runs on CoinGecko's public keyless endpoints (rate-limited). This lets a judge try it in under a minute. The header badge shows which data source is active.

### Deploy (Vercel)

```bash
npm i -g vercel
vercel                    # framework auto-detected: Vite + /api serverless functions
vercel env add COINGECKO_API_KEY
vercel env add COINGECKO_PLAN
vercel --prod
```

## Architecture

```
src/
  lib/engine.ts               simulation engine (pure TypeScript, unit-tested)
  lib/api.ts                  browser client → /api/cg proxy; candle normalization
  lib/scenarios.ts            scenario catalog, defaults and theme-aware colors
  lib/useWallet.ts            wallet connect / address import → holdings
  components/Logo.tsx         animated branching-timeline mark + wordmark
  components/BranchBackdrop   hero backdrop (the fork, drawn on load)
  components/Timeline.tsx     synced price/volume and equity charts, cursor, markers, blind replay
  components/Scrubber.tsx     range navigator: mini price line, entry flag, decision ticks, playhead
  components/Leaderboard.tsx  ranked alternate histories with animated reorder and sparklines
  components/AssetSwitcher    ⌘K palette: search, trending Solana pools, your wallet
  components/ScenarioCard     scenario builder cards
  App.tsx                     layout, verdict, decisions, theme, shareable URL state
api/
  cg.ts                CoinGecko proxy (allowlist, cache, retry on 429; key stays server-side)
  holdings.ts          Solana RPC holdings + CoinGecko enrichment
  status.ts            reports the active data source
tests/engine.test.ts   engine correctness tests
```

Stack: React 19, Vite, Motion, TradingView Lightweight Charts, Fontsource (Instrument Serif, Bricolage Grotesque, Fragment Mono), Vercel serverless functions. No database and no client-side secrets.

## Screenshots

| | |
| --- | --- |
| ![Coin timeline](docs/screenshots/01-timeline.png) | ![Pool with decisions](docs/screenshots/02-pool-decisions.png) |
| ![Blind replay](docs/screenshots/03-replay-blind.png) | ![Wallet import](docs/screenshots/04-wallet.png) |
| ![Light mode](docs/screenshots/05-light-mode.png) | |

## Built during the hackathon

This project was built from scratch for the Long Tail hackathon (December 2026). All code was written during the event.
