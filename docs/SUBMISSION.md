# Superteam Earn submission — copy/paste kit

**Project name:** WHAT IF? — the alternative-history simulator for crypto traders

**One-liner:** Replay any Solana pool, coin, or your own wallet's tokens on CoinGecko history, and see what would have happened if you had made a different decision.

**Links**
- Live app: https://what-if-sim.vercel.app
- GitHub (public): https://github.com/reactjay/what-if-simulator
- Demo video (≤3 min): https://x.com/jayonnchain/status/2131762042344448070

**Description (paste into the form)**

Traders judge their strategy by what actually happened. They rarely check what would have happened if they had decided differently. WHAT IF? rebuilds historical market conditions from CoinGecko data and replays alternate decisions against them, side by side.

- Decision Timeline: scrub through history, mark your entry, and place Sell / Buy-back decisions on the chart. Turn on "Hide the future" and press ▶ to replay candle by candle and decide blind, the way you actually had to.
- Alternate histories: hold vs partial sell, earlier/later entry, fixed or trailing stop-loss, take-profit, volume-fade exit, LP instead of hold (impermanent loss + fee APR estimated from live pool data), and DCA. Each scenario gets value, return, $ vs hold, max drawdown and a trade log.
- Long tail: works on any Solana DEX pool through CoinGecko onchain OHLCV (1D/4H/1H), including memecoins that have no CEX listing.
- Solana: connect Phantom, Solflare or Backpack, or paste any address. Holdings are read from mainnet (SOL, SPL and Token-2022), priced with CoinGecko onchain token data, and filtered by pool liquidity so spam airdrops don't count. One click runs a simulation on your real position.
- Design: an editorial interface with its own branching-timeline logo, a plain-English verdict ("What if you'd used a trailing stop? +$553 vs holding"), an animated leaderboard, a ⌘K palette, and light and dark modes.
- The numbers: no look-ahead, fees and slippage on every fill, intrabar stop fills on pool OHLC, and an engine covered by unit tests. Every setup can be shared as a link.

**CoinGecko endpoints used:** onchain pool OHLCV, onchain pool details, onchain tokens/multi (with top_pools), onchain search/pools, onchain trending_pools, coins/{id}/market_chart, search.

---

# 3-minute demo video script

**0:00–0:20 — Problem.** "Every trader has asked: what if I had sold half? What if I had used a stop? We review trades by what happened, not by what *could* have happened. WHAT IF? replays the market so you can test the decisions you didn't make."

**0:20–0:50 — Wallet → personal sim.** Click *Try a demo wallet* (or connect Phantom). "Holdings are read straight from Solana mainnet and priced with CoinGecko onchain data. Spam tokens with fake prices are filtered out by pool liquidity." Click a holding: the position size switches to that wallet's amount.

**0:50–1:40 — Decision Timeline.** Pick a long-tail Solana pool (e.g. $WIF/SOL). "This is CoinGecko onchain OHLCV for the pool." Drag the cursor, click *Set entry here*. Turn on **Hide the future** and press ▶: the future disappears and the market replays. Pause near a pump → *Sell 60%*. Continue → *Buy back 100%* after the dump. Turn Hide the future off: "Here's how my timeline did against holding."

**1:40–2:25 — Side-by-side alternate histories.** Show the equity chart and the results table. "Trailing stop, volume-fade exit, LP instead of hold. The LP fee APR comes from this pool's live volume and liquidity, and impermanent loss is shown separately." Change the stop to 15% and watch the results update. Click a row to show its trade log and exit markers.

**2:25–2:50 — Are the numbers right?** "No look-ahead, fees and slippage on every fill, stops filled intrabar using real highs and lows, and an engine checked by unit tests." Click *Share sim*: "the whole counterfactual is in the link."

**2:50–3:00 — Close.** "WHAT IF? Stop judging your trades only by what happened. Powered by CoinGecko data on Solana."
