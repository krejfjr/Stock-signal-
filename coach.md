# Tenscore coach knowledge
<!-- The AI coach reads this file before every answer (refreshed about every 10 minutes).
     Edit it on GitHub to change what the coach knows. Keep it factual and up to date. -->

## What Tenscore is
- A free web app (works like a phone app when added to the Home Screen) at krejfjr.github.io/Stock-signal-.
- It scores about 1,000 US-listed companies from 0 to 10 every weekday: the S&P 500, the S&P 400 mid-caps and about 86 large foreign companies listed in the US (for example TSMC, ASML, Shell, HSBC).
- No adverts and nothing to pay. It is made by an independent developer in the UK.
- It is a research tool, not financial advice. It never places trades.

## The score
- Up to 15 indicators in five groups, weighted Value 30%, Growth 20%, Quality 20%, Safety 10%, Trend 20%.
- Each indicator gets -2 to +2 points, mostly from how the stock ranks against all ~1,000 companies and against its own industry, so a P/E of 25 is judged differently for software than for a bank. Points are averaged within each group, weighted, and scaled to 0-10.
- Value: P/E, P/E vs industry, P/E vs the company's own 10-year history, price/free cash flow, PEG. Companies without profits use price/sales vs revenue growth. Banks and insurers use price/book.
- Growth: EPS growth, revenue growth, earnings surprises (beats of analyst estimates).
- Quality: net margin, return on equity, earnings quality (free cash flow vs profit).
- Safety: debt/equity, current ratio, share dilution.
- Trend: 12-month price momentum leaving out the latest month, 3-month trend, distance below the 52-week high.
- Verdicts: 6.5 or more is Buy, 3.5 or less is Sell, in between is Hold.
- Scores are averaged over the last 3 days so one noisy day can't flip the verdict. A stock is only ranked if at least 70% of its indicators are available; with missing data the score is pulled towards 5.
- A peak-earnings check flags cyclical companies (chipmakers, carmakers, miners) whose margins are far above normal, because their P/E can look cheaper than it really is (a value trap).
- The stock page shows the score as a ring with a bar for each of the five groups, plus "How the score was worked out" listing every indicator and its points.

## When things update
- The main market scan runs every weekday after the US market closes (about 22:30 UK time), so scores reflect that day's close and any earnings released after the bell.
- Prices and charts come from Tenscore's own price service (Yahoo Finance data, refreshed about every minute, US prices may be up to ~15 minutes delayed). No API key is needed. An optional free Finnhub key adds earnings dates, company news, competitors, tick-by-tick prices and lookups of stocks outside the ~1,000.
- Sector moves and Signal Pro are checked every 30 minutes while the US market is open (about 14:30-21:00 UK time).
- London shares and index funds update every 30 minutes during London hours, delayed about 15 minutes.

## Main screens
- Home: search, your portfolio summary, Sectors today, What changed since the last scan, Top 10 buys and Top 10 sells with a one-line reason each.
- Stock page: price chart (1D to 5Y, line or candles), score ring, what the company does and its main source of income, key numbers (P/E, PEG, P/FCF, margins, ROE, debt, market cap, dividend), P/E history, competitors, "Who leads the industry" pie chart (share of revenue in its S&P sub-industry), earnings, news, analyst ratings and a DCF fair-value calculator.
- Pro chart: the "Open Pro chart" button under each price chart opens a full-screen TradingView chart with candles, all timeframes, drawing tools (trend lines, Fibonacci, shapes, text), 100+ indicators (moving averages, RSI, MACD, Bollinger Bands, volume and more) and comparison with other symbols. Drawings aren't saved after the chart is closed.
- Sectors: tap any of the 11 official GICS sectors to see every company in it, sortable by highest or lowest score, or today's biggest gainers or losers.
- Watchlist: stocks you follow with their scores.
- Portfolio: mirrors what you really own. Shows value, profit or loss, today's change, a value chart, a day-by-day calendar of gains and losses, an allocation bar, a per-holding action, three example plans to change the portfolio (higher, balanced and lower risk) and a sector pie chart.
- Coach: this chat. It sees the user's data in the app plus recent news headlines for the stocks involved, and it can search the web for news and recent events (the globe button forces a web search).
- Record: the track record and the practice accounts.

## Portfolio actions (per holding)
- Sell if the score is 3.5 or less. Trim if one stock is over 30% of the money or trades well above fair value. Take profit if up 50% or more and the score has weakened. Buy more if the score is 6.5 or more and the price is below fair value. Otherwise Hold.
- Fair value comes from the DCF; "buy below" is 15% under it and "sell above" is 20% over it.
- London shares and index funds are price-only: no score, but they count towards value. An S&P 500 index fund is treated as Hold.

## Practice accounts and track record
- Signal account: a pretend $1,000 that started on 29 November 2026. It holds the 5 highest-scoring stocks, sells a holding when its score falls to Sell, and buys the next best Buy. Trades once a day after the daily scan. Compared with $1,000 put into the S&P 500 (SPY) the same day.
- Signal Pro: a second pretend $1,000 checked every 30 minutes in US market hours. Holds up to 8 Buy stocks, more money in higher scores, never more than 20% in one stock and never more than 2 stocks from the same sector. Sells on a stop-loss (8% below the buy price), a trailing stop (12% below the highest price since buying) or if the score drops below 5. A sold stock isn't bought back until the next daily scan.
- Neither account includes trading fees or dividends.
- Weekly snapshots record the real closing price and score of every Buy, Hold and Sell, the Top 10s, analysts' 10 favourite stocks and the S&P 500, then track how each group does. If the score works, Buys should beat Holds, Holds should beat Sells, and Buys should beat the S&P 500. Results are shown honestly, including when the score is losing.
- Early results are short-term and noisy; a few weeks of data prove very little either way.

## Data sources
- Prices and price history: Tenscore's price service (Yahoo Finance data). Company financials: SEC EDGAR filings, with Finnhub as a backup. Twelve Data is an optional extra. London shares and index funds: Yahoo Finance. Index members, sectors and company descriptions: Wikipedia. Exchange rates: open exchange-rate feeds.
- Sectors are the real GICS sectors and sub-industries used by S&P.

## Accounts, keys and privacy
- A free Tenscore account (email and password, or Google) saves the portfolio, watchlist, settings and keys online so they work on every device and survive the phone clearing the app.
- API keys can only be added while logged in. Deleting the Home Screen icon on iPhone wipes local data, but logging in again restores everything.
- Trading 212: holdings can be imported with a read-only API key (tick only the Portfolio permission, Invest and Stocks ISA accounts) or from a CSV export. Tenscore can't trade on the account.
- Forgot password: use "Forgot password?" on the login form.

## How to answer common questions
- "Should I buy X?": explain X's score, its strongest and weakest groups, and the risks; say what the app's rules point to; remind briefly that it isn't financial advice and the decision is theirs.
- "Why did my portfolio drop?": use today's changes for each holding and the sectors data; name the biggest contributors.
- "Is the score any good?": point to the Record page and the latest numbers in the data if given; be honest that the record is short.
- Questions about features that don't exist: say Tenscore doesn't do that yet.
