# Glossary

This document defines all domain-specific terms used across the Fortune Theorem product requirements. Terms are organized by category for quick reference.

---

## 1. Indian Market Terminology

- **NSE** (National Stock Exchange) — Primary stock exchange in India for equity and derivatives trading. All v1 features of Fortune Theorem target NSE instruments.

- **BSE** (Bombay Stock Exchange) — One of the oldest stock exchanges in the world, headquartered in Mumbai. Not in v1 scope.

- **NFO** (NSE Futures & Options) — The derivatives segment of the National Stock Exchange where futures and options contracts on indices and individual stocks are traded.

- **MCX** (Multi Commodity Exchange) — India's largest commodity derivatives exchange for trading in gold, silver, crude oil, and other commodities. Planned for future scope.

- **CDS** (Currency Derivatives Segment) — The segment for trading currency futures and options (e.g., USD/INR). Planned for future scope.

- **NIFTY 50** — The benchmark index of the National Stock Exchange, comprising 50 large-cap stocks across 13 sectors. Used as the primary underlying for index derivatives trading.

- **BANK NIFTY** — A sectoral index composed of 12 of the most liquid and large-cap banking stocks listed on NSE. One of the most actively traded derivative contracts in India.

- **FINNIFTY** (Nifty Financial Services) — A sectoral index comprising stocks from banks, financial institutions, insurance companies, and other financial services firms listed on NSE.

- **SENSEX** — The benchmark index of the Bombay Stock Exchange, comprising 30 of the largest and most actively traded stocks on BSE. Not in v1 scope.

- **Lot Size** — The minimum tradeable quantity for a derivative contract. Each derivative instrument has a fixed lot size defined by the exchange (e.g., NIFTY lot = 25 units, BANKNIFTY lot = 15 units). Orders must be placed in multiples of the lot size.

- **Expiry** — The date on which a derivative contract ceases to exist and must be settled. Index options have weekly expiry (every Thursday), while stock options and all futures contracts have monthly expiry (last Thursday of the month).

- **Strike Price** — The predetermined price at which an option contract can be exercised. For example, a NIFTY 24000 CE gives the holder the right to buy NIFTY at 24000.

- **CE** (Call Option) — A derivative contract that gives the buyer the right, but not the obligation, to buy the underlying asset at the strike price on or before expiry.

- **PE** (Put Option) — A derivative contract that gives the buyer the right, but not the obligation, to sell the underlying asset at the strike price on or before expiry.

- **OI** (Open Interest) — The total number of outstanding derivative contracts (futures or options) that have not been settled. An increase in OI indicates new money entering the market.

- **PCR** (Put-Call Ratio) — The ratio of total put open interest to total call open interest. A PCR above 1 is generally considered bullish (more puts being written), while below 1 is considered bearish. Used as a market sentiment indicator.

- **Max Pain** — The strike price at which option buyers collectively lose the maximum amount of money at expiry. Based on the theory that option sellers (who have an edge) drive the price toward max pain near expiry.

- **STT** (Securities Transaction Tax) — A tax levied by the Government of India on every purchase and sale of securities listed on recognized stock exchanges. Rates vary by instrument type.

- **Stamp Duty** — A state-level tax levied on the transfer of securities. Applied on the buy side of transactions. Rates vary by state but are capped by the central government.

- **SEBI** (Securities and Exchange Board of India) — The statutory regulatory body established to protect investor interests and regulate the securities market in India. All brokers, exchanges, and market participants operate under SEBI regulations.

- **FII/FPI** (Foreign Institutional Investors / Foreign Portfolio Investors) — Foreign entities registered with SEBI that invest in Indian securities markets. Their trading activity and net buy/sell data are closely watched as market-moving indicators.

- **DII** (Domestic Institutional Investors) — Indian institutional entities such as mutual funds, insurance companies, and pension funds that invest in the domestic securities market. DII activity often counterbalances FII flows.

- **VIX** (India VIX) — The volatility index computed by NSE based on NIFTY option prices. It represents the market's expectation of volatility over the next 30 days. Higher VIX indicates greater expected volatility and typically correlates with market fear.

- **IST** (Indian Standard Time) — UTC+5:30. All Indian market hours, timestamps, and session timings are expressed in IST. The equity market operates from 9:15 AM to 3:30 PM IST on trading days.

- **Circuit Breaker** — An exchange-imposed mechanism that halts trading temporarily when a stock or index moves beyond a predefined percentage in a single session. Designed to prevent panic-driven extreme moves. Individual stocks have upper and lower circuit limits; indices trigger market-wide circuit breakers at 10%, 15%, and 20% moves.

- **ISIN** (International Securities Identification Number) — A 12-character alphanumeric code that uniquely identifies a specific security. Used for settlement and depository operations.

- **Demat** (Dematerialized Account) — An electronic account used to hold securities in digital form. Required for delivery-based equity trading in India. Managed by depositories (CDSL/NSDL).

---

## 2. Trading Terminology

- **Intraday (MIS)** — A trading style where positions are opened and closed within the same trading day. No overnight risk. Positions not squared off by the broker's cutoff time are auto-squared by the broker.

- **Positional (CNC/NRML)** — A trading style where positions are held overnight or for multiple days/weeks. Requires full margin for equity (CNC) or NRML margin for derivatives.

- **CNC** (Cash and Carry) — The product type used for delivery-based equity trades. Shares are delivered to the demat account (buy) or debited from it (sell). Requires full capital, no leverage.

- **MIS** (Margin Intraday Squareoff) — The product type for intraday equity and derivatives trades. Provides additional leverage but positions must be closed before market close. Broker auto-squares off open MIS positions near end of day.

- **NRML** (Normal) — The product type for carrying overnight positions in futures and options. Requires exchange-stipulated SPAN + exposure margin. No auto-squareoff at end of day.

- **Market Order (MKT)** — An order to buy or sell immediately at the best available price in the order book. Guarantees execution but not the price. Subject to slippage in volatile markets.

- **Limit Order (LMT)** — An order to buy or sell at a specified price or better. Buy limit orders execute at the limit price or lower; sell limit orders execute at the limit price or higher. Guarantees price but not execution.

- **Stop-Loss Limit (SL-LMT)** — A two-price order with a trigger price and a limit price. When the market reaches the trigger price, a limit order is placed at the specified limit price. Used to exit losing positions with price control.

- **Stop-Loss Market (SL-MKT)** — A single-trigger order. When the market reaches the trigger price, a market order is placed for immediate execution. Guarantees execution after trigger but not the fill price. Used when exit certainty is more important than price precision.

- **Bracket Order (BO)** — A compound order consisting of three legs: an entry order, a target (take-profit) order, and a stop-loss order. When the entry executes, the target and stop-loss are placed automatically. When one exits, the other is cancelled. In Flattrade, the product type is `prd="B"`.

- **Cover Order (CO)** — An order that combines an entry order with a mandatory stop-loss order. Provides additional leverage due to the built-in risk limit. In Flattrade, the product type is `prd="H"`.

- **GTT** (Good Till Triggered) — An order type that remains active in the system until a specified trigger condition is met, regardless of trading sessions. Once triggered, the order is placed in the market. Useful for setting alerts and entry/exit points in advance.

- **OCO** (One Cancels Other) — Two linked orders where the execution of one automatically cancels the other. Commonly used to set both a target and a stop-loss simultaneously, where hitting one cancels the other.

- **AMO** (After Market Order) — An order placed outside regular market hours (before 9:15 AM or after 3:30 PM IST) that gets queued for execution when the market opens on the next trading day.

- **Slippage** — The difference between the expected fill price of a trade and the actual fill price. Occurs due to market movement between order placement and execution, especially with market orders during volatile conditions.

- **Bid/Ask (Offer)** — The bid is the highest price a buyer is willing to pay; the ask (or offer) is the lowest price a seller is willing to accept. Together they form the two sides of the order book.

- **Spread** — The difference between the bid price and the ask price. A narrow spread indicates high liquidity; a wide spread indicates low liquidity. Important for estimating execution costs.

- **LTP** (Last Traded Price) — The price at which the most recent transaction occurred for a given instrument. The primary real-time price reference displayed to users.

- **OHLCV** (Open, High, Low, Close, Volume) — The standard candle data format representing the opening price, highest price, lowest price, closing price, and total volume traded during a specific time period.

- **Candle/Bar** — A single unit of OHLCV data representing price action over a specific time period (e.g., 1-minute candle, 5-minute candle, daily candle). The visual building block of price charts.

- **Tick** — An individual price update from the exchange representing a single trade or quote change. The most granular level of market data. Multiple ticks aggregate into candles.

- **Market Depth** — The top 5 bid and ask price levels with their corresponding quantities, as provided by the exchange. Shows the supply-demand structure at the best prices. Also known as Level 2 data.

- **Squareoff** — The act of closing an open position by executing an opposite trade. A long position is squared off by selling; a short position is squared off by buying.

- **Long** — A position created by buying an instrument with the expectation that its price will rise. Profit is made when the selling price exceeds the buying price.

- **Short** — A position created by selling an instrument first with the expectation that its price will fall. Profit is made when the buying-back price is lower than the initial selling price.

- **P&L** (Profit & Loss) — The financial result of trading activity. Can be expressed per trade, per strategy, per day, or across any time period.

- **Unrealized P&L** — The theoretical profit or loss on currently open positions, calculated based on the current market price versus the entry price. Changes with every tick. Also called "paper profit/loss" or "MTM" (Mark to Market).

- **Realized P&L** — The actual profit or loss on positions that have been closed (squared off). This is the booked result and does not change after the trade is completed.

- **Drawdown** — The decline in portfolio or strategy value from a peak to a subsequent trough, expressed as a percentage or absolute value. Measures the downside risk experienced during a period.

- **Max Drawdown (MDD)** — The largest peak-to-trough decline observed during the entire measurement period. A key risk metric that indicates the worst-case loss an investor would have experienced.

- **Sharpe Ratio** — A risk-adjusted return metric calculated as (return - risk-free rate) / standard deviation of returns. Higher values indicate better risk-adjusted performance. A Sharpe above 1 is generally considered good; above 2 is very good.

- **Sortino Ratio** — A variation of the Sharpe Ratio that only penalizes downside volatility (negative returns) rather than total volatility. More relevant for strategies where upside volatility is desirable.

- **Win Rate** — The percentage of total trades that are profitable. Expressed as a percentage (e.g., 60% win rate means 6 out of 10 trades are winners). Must be evaluated alongside risk-reward ratio for meaningful analysis.

- **Profit Factor** — The ratio of gross profits to gross losses. A profit factor above 1 indicates a profitable strategy. For example, a profit factor of 2.0 means the strategy makes 2 rupees for every 1 rupee lost.

- **CAGR** (Compound Annual Growth Rate) — The annualized rate of return that accounts for compounding. Represents the constant annual growth rate that would take an investment from its starting value to its ending value over the specified period.

- **Expectancy** — The average expected profit (or loss) per trade, calculated as (win rate x average win) - (loss rate x average loss). A positive expectancy indicates a profitable system over time.

---

## 3. Technical Indicators

- **SMA** (Simple Moving Average) — The arithmetic mean of the last N closing prices. Each data point carries equal weight. Used to identify trend direction and support/resistance levels. Common periods: 20, 50, 200.

- **EMA** (Exponential Moving Average) — A weighted moving average that gives exponentially more weight to recent prices. Reacts faster to price changes than SMA. Common periods: 9, 12, 21, 26.

- **RSI** (Relative Strength Index) — A momentum oscillator ranging from 0 to 100 that measures the speed and magnitude of recent price changes. Readings above 70 indicate overbought conditions; below 30 indicate oversold conditions. Default period: 14.

- **MACD** (Moving Average Convergence Divergence) — A trend-following momentum indicator calculated as the difference between a fast EMA (12) and a slow EMA (26). A signal line (9-period EMA of MACD) is used for crossover signals. Includes a histogram showing the difference between MACD and signal line.

- **Bollinger Bands** — A volatility indicator consisting of three lines: a middle band (20-period SMA), an upper band (SMA + 2 standard deviations), and a lower band (SMA - 2 standard deviations). Bands widen during high volatility and contract during low volatility.

- **VWAP** (Volume Weighted Average Price) — The average price of an instrument weighted by trading volume, calculated cumulatively from market open. Institutional traders often use VWAP as a benchmark. Price above VWAP suggests bullish bias; below suggests bearish bias.

- **SuperTrend** — A trend-following overlay indicator based on ATR. Plots a line above or below price that flips direction when the trend reverses. Default parameters: period 10, multiplier 3. Green line below price indicates uptrend; red line above price indicates downtrend.

- **ATR** (Average True Range) — A volatility indicator that measures the average range of price movement over a specified period. True range considers gaps. Used for setting stop-loss distances and position sizing. Default period: 14.

- **Stochastic Oscillator** — A momentum indicator that compares the closing price to the high-low range over a specified period, producing %K and %D lines ranging from 0 to 100. Readings above 80 indicate overbought; below 20 indicate oversold.

- **ADX** (Average Directional Index) — A trend strength indicator ranging from 0 to 100. ADX above 25 indicates a strong trend; below 20 indicates a weak or absent trend. Does not indicate trend direction, only strength. Used alongside +DI and -DI for directional bias.

---

## 4. Flattrade-Specific Terms (PiConnect API)

- **jKey** — The session token (authentication key) returned by the Flattrade API after successful login. Must be included in every subsequent API request for authentication. Expires at end of trading day.

- **jData** — The JSON data payload used in Flattrade API requests. All API calls send parameters as a JSON-encoded string in the `jData` field.

- **uid** — The User ID or Client ID assigned to a Flattrade account. Used to identify the user in API requests.

- **actid** — The Account ID associated with the trading account. For individual accounts, this is the same as `uid`.

- **exch** — The exchange code parameter in API requests. Valid values: `NSE` (equities), `NFO` (derivatives), `BSE` (Bombay Stock Exchange), `MCX` (commodities).

- **tsym** — The trading symbol string that uniquely identifies an instrument on a given exchange. Format varies by instrument type (e.g., `"TCS-EQ"` for equity, `"NIFTY23JUN24000CE"` for options).

- **prd** — The product type parameter in API requests. Valid values: `C` (CNC / Cash and Carry for delivery), `I` (Intraday / MIS), `B` (Bracket Order), `H` (Cover Order / High Leverage).

- **trantype** — The transaction type parameter indicating the direction of the trade. Valid values: `B` (Buy), `S` (Sell).

- **prctyp** — The price type parameter specifying the order type. Valid values: `MKT` (Market), `LMT` (Limit), `SL-LMT` (Stop-Loss Limit), `SL-MKT` (Stop-Loss Market).

- **ret** — The order retention type parameter specifying how long the order stays active. Valid values: `DAY` (valid for the trading day), `IOC` (Immediate or Cancel — execute immediately or cancel), `EOS` (End of Session).

- **norenordno** — The Noren order number, which is Flattrade's internal unique identifier for each order. Used for order modification, cancellation, and tracking.

- **ordersource** — A field indicating the source from which an order was placed. Values include `API` (programmatic), `WEB` (web platform), `MOB` (mobile app).

- **blprc** — Book Loss Price. The stop-loss price parameter used in Bracket Orders and Cover Orders. Defines the price at which the position will be exited to limit losses.

- **bpprc** — Book Profit Price. The target price parameter used in Bracket Orders. Defines the price at which the position will be exited to book profits.

- **trailprc** — Trailing stop-loss value for Bracket Orders. The stop-loss price trails the market price by this fixed amount, locking in profits as the market moves favorably.

- **mkt_protection** — Market protection percentage for Market orders. Defines the maximum acceptable slippage as a percentage from the last traded price.

- **dscqty** — Disclosed quantity. The portion of the total order quantity visible to other market participants. The remaining quantity is hidden in the order book.

- **trgprc** — Trigger price. The price at which a Stop-Loss order becomes active and gets placed in the market as a limit or market order.

- **al_id** — Alert ID. A unique identifier assigned to GTT (Good Till Triggered) and OCO (One Cancels Other) alert orders in the Flattrade system.

- **ai_t** — Alert indicator type. Defines the condition type for GTT/OCO alerts. Example values: `"LTP_B_O"` (LTP Below Or equal), `"LTP_A_O"` (LTP Above Or equal).

- **SpanCalc** — The SPAN (Standard Portfolio Analysis of Risk) margin calculation endpoint provided by the Flattrade API. Used to compute the margin required for a given set of positions or orders before placing them.

- **SNO** (Stop and Reverse Order) — An order type in Flattrade used internally for Cover Order and Bracket Order legs. Represents the stop-loss or target leg of a compound order.

---

## 5. Zerodha-Specific Terms

- **enctoken** — The encrypted authentication token extracted from Zerodha Kite login session cookies. Used by Fortune Theorem for data-only access to Zerodha APIs (historical data, instruments list). Not used for order placement.

- **instrument_token** — A unique numeric identifier assigned by Zerodha to each tradeable instrument. Used in API calls and WebSocket subscriptions for efficient data retrieval. Changes when contracts expire and new ones are listed.

- **tradingsymbol** — The human-readable symbol string used by Zerodha to identify instruments (e.g., `"INFY"`, `"NIFTY23JUN24000CE"`). Used in display and some API calls.

- **exchange_token** — The numeric token assigned by the exchange to each instrument. Different from Zerodha's `instrument_token`. Used for mapping between exchange data and Zerodha data.

- **Kite** — Zerodha's flagship trading and investment platform. Fortune Theorem leverages Kite's data APIs (via enctoken) for historical candle data and instrument master downloads.

- **TOTP** (Time-based One-Time Password) — A time-based 2FA code generated by an authenticator app (e.g., Google Authenticator). Required during Zerodha login as the second factor of authentication.

---

## 6. Platform-Specific Terms (Fortune Theorem)

- **Strategy** — A complete trading algorithm definition within Fortune Theorem, consisting of entry rules, exit rules, risk parameters, position sizing logic, and instrument selection. Strategies can be created in Visual Mode, Code Mode, or AI Mode.

- **Visual Mode** — The drag-and-drop strategy builder interface in Fortune Theorem. Users construct strategies by connecting pre-built nodes (indicators, conditions, actions) on a visual canvas without writing code.

- **Code Mode** — The TypeScript/JavaScript code editor within Fortune Theorem for users who prefer to write strategy logic programmatically. Provides access to the full strategy API, syntax highlighting, auto-completion, and real-time error checking.

- **AI Mode** — The natural language strategy generation interface powered by Claude CLI. Users describe their trading strategy in plain English, and the system generates executable strategy code or visual node configurations.

- **Paper Trading** — Simulated trading mode in Fortune Theorem that uses live market data but virtual capital. Orders are simulated (not sent to the exchange) to test strategy performance in real-time without financial risk.

- **Live Trading** — Real trading mode in Fortune Theorem where strategy signals generate actual orders submitted to the exchange via the Flattrade API. Involves real money and real market impact.

- **Backtest** — The process of running a strategy against historical market data to evaluate how it would have performed in the past. Produces performance metrics including P&L, drawdown, win rate, Sharpe ratio, and trade logs.

- **Strategy Signal** — A discrete buy, sell, or exit decision generated by a running strategy based on its defined rules and current market conditions. Signals are the output of strategy evaluation and the input to order execution.

- **Kill Switch** — An emergency control in Fortune Theorem that immediately cancels all pending orders and closes all open positions across all active strategies. Designed for risk management in unexpected market conditions.

- **Auto-start** — A feature that automatically activates selected strategies at market open (9:15 AM IST) without manual intervention. Strategies begin evaluating signals and placing orders as soon as the market session begins.

- **Auto-stop** — A feature that automatically deactivates running strategies at market close (3:30 PM IST). Ensures no unintended orders are placed after market hours and optionally squares off remaining intraday positions.

---

## 7. OI Analysis Terms

- **OI Chain** — A tabular display showing strike-wise open interest data for both call and put options of an underlying instrument, organized around the current market price. The primary view for options analysis in Fortune Theorem.

- **OI Change / Change in OI** — The difference in open interest between the current session and the previous session for a given contract. Indicates whether new positions are being created or existing positions are being closed.

- **Long Buildup** — A market condition where open interest is increasing along with an increase in price. Indicates that new long (buy) positions are being created, which is a bullish signal.

- **Short Buildup** — A market condition where open interest is increasing along with a decrease in price. Indicates that new short (sell) positions are being created, which is a bearish signal.

- **Short Covering** — A market condition where open interest is decreasing along with an increase in price. Indicates that existing short positions are being closed (covered), which is a bullish signal.

- **Long Unwinding** — A market condition where open interest is decreasing along with a decrease in price. Indicates that existing long positions are being closed, which is a bearish signal.

- **Max Pain Theory** — The theory that the price of an underlying asset tends to gravitate toward the strike price where option buyers (both call and put) would collectively lose the maximum amount of money at expiry. Based on the premise that option sellers (market makers) have the resources to influence price movement.

- **ATM** (At The Money) — An option whose strike price is closest to the current market price of the underlying asset. ATM options have the highest time value and are most sensitive to price changes.

- **ITM** (In The Money) — An option that has intrinsic value. For call options, the strike price is below the current market price. For put options, the strike price is above the current market price.

- **OTM** (Out of The Money) — An option that has no intrinsic value, only time value. For call options, the strike price is above the current market price. For put options, the strike price is below the current market price. OTM options expire worthless if they remain OTM at expiry.

- **Rollover** — The process of closing a position in an expiring derivative contract and simultaneously opening the same position in the next expiry contract. Rollover data near expiry indicates whether market participants expect trends to continue.

- **Option Greeks** — A set of mathematical measures that describe the sensitivity of an option's price to various factors:
  - **Delta** — Sensitivity to underlying price change (range: 0 to 1 for calls, -1 to 0 for puts)
  - **Gamma** — Rate of change of delta per unit change in underlying price
  - **Theta** — Rate of time decay (how much value an option loses per day)
  - **Vega** — Sensitivity to changes in implied volatility

---

## 8. Indian Market Charges

- **Brokerage** — The fee charged by a stock broker for executing trades on behalf of the client. Flattrade operates on a flat-fee model (fixed amount per executed order regardless of trade size).

- **STT** (Securities Transaction Tax) — A tax levied by the Government of India on securities transactions. Rates differ by segment:
  - Equity delivery: 0.1% on both buy and sell
  - Equity intraday: 0.025% on sell side only
  - F&O (futures): 0.0125% on sell side only
  - F&O (options): 0.0625% on sell side (on premium)

- **Exchange Transaction Charges** — Fees charged by the exchange (NSE/BSE) for providing the trading platform. Approximately 0.00325% of turnover for NSE. Varies slightly between equity and derivative segments.

- **SEBI Turnover Fee** — A regulatory fee charged by SEBI on all exchange transactions. Currently 0.0001% (Rs 10 per crore) of turnover. Applied uniformly across all segments.

- **Stamp Duty** — A state-level tax on the transfer of securities, charged on the buy side of transactions. Rates are capped by the central government at approximately 0.003% for equity delivery and 0.002% for other segments.

- **GST** (Goods and Services Tax) — An 18% tax applied on the sum of brokerage and exchange transaction charges. Not applied on STT, stamp duty, or SEBI turnover fee.

- **DP Charges** (Depository Participant Charges) — Charges levied by the depository (CDSL/NSDL) through the broker when shares are sold from the demat account. Typically Rs 15.93 per ISIN per day (inclusive of GST). Applicable only to delivery-based equity sells.
