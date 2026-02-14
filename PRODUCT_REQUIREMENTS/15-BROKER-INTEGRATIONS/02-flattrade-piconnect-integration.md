# Flattrade PiConnect API Integration — Product Requirements

## Document Information

| Field              | Value                                              |
| ------------------ | -------------------------------------------------- |
| Document ID        | PRD-BROKER-FLT-002                                 |
| Version            | 1.0                                                |
| Date               | 2026-02-14                                         |
| Status             | Draft                                              |
| Module             | 15 — Broker Integrations                           |
| Sub-module         | 02 — Flattrade PiConnect                           |
| Base URL           | `https://piconnect.flattrade.in/PiConnectAPI`      |
| Auth URL           | `https://auth.flattrade.in/`                       |
| Token Exchange URL | `https://authapi.flattrade.in/trade/apitoken`      |
| HTTP Method        | POST (all endpoints)                               |
| Body Format        | `jData={URL-encoded JSON}&jKey={session_token}`    |
| Test Client ID     | FZ00066                                            |

---

## Table of Contents

1. [Purpose and Scope](#1-purpose-and-scope)
2. [Authentication Flow](#2-authentication-flow)
3. [Request / Response Format](#3-request--response-format)
4. [Order Placement Endpoints](#4-order-placement-endpoints)
5. [Order Management Endpoints](#5-order-management-endpoints)
6. [Order and Trade Book Endpoints](#6-order-and-trade-book-endpoints)
7. [Holdings and Limits](#7-holdings-and-limits)
8. [Margin Calculation](#8-margin-calculation)
9. [Scrip Search and Quotes](#9-scrip-search-and-quotes)
10. [Market Info Endpoints](#10-market-info-endpoints)
11. [GTT and OCO Orders](#11-gtt-and-oco-orders)
12. [Alerts](#12-alerts)
13. [Funds Management](#13-funds-management)
14. [User Details](#14-user-details)
15. [Error Handling](#15-error-handling)
16. [Internal Field Mapping](#16-internal-field-mapping)
17. [Rate Limiting and Throttling](#17-rate-limiting-and-throttling)
18. [Logging and Audit](#18-logging-and-audit)
19. [Requirement Traceability Matrix](#19-requirement-traceability-matrix)

---

## 1. Purpose and Scope

### 1.1 Why Flattrade

Flattrade provides **free API access** for order execution — there is no monthly subscription fee, no per-order API charge, and no platform fee. This makes it the preferred broker for automated order routing within the Fortune Theorem platform.

### 1.2 What Flattrade Handles

Flattrade PiConnect is used exclusively for the following capabilities:

| Capability                | Used | Notes                                              |
| ------------------------- | ---- | -------------------------------------------------- |
| Order placement           | Yes  | All order types: MKT, LMT, SL-LMT, SL-MKT        |
| Order modification        | Yes  | Modify pending orders                              |
| Order cancellation        | Yes  | Cancel pending orders                              |
| Cover Orders (CO)         | Yes  | Product type "H"                                   |
| Bracket Orders (BO)       | Yes  | Product type "B"                                   |
| GTT / OCO Orders          | Yes  | Good-Till-Triggered and One-Cancels-Other          |
| Order Book                | Yes  | All orders for the day                             |
| Trade Book                | Yes  | All executed trades for the day                    |
| Position Book             | Yes  | Current open positions                             |
| Holdings                  | Yes  | CNC / delivery holdings                            |
| Limits / Margins          | Yes  | Available margin, used margin, cash balance        |
| Margin calculation        | Yes  | Pre-trade margin check, basket margin, SPAN        |
| Scrip search              | Yes  | Instrument search / autocomplete                   |
| Quotes (snapshot)         | Yes  | Current price, OHLC, volume                        |
| Index list                | Yes  | List of indices per exchange                       |
| Top lists                 | Yes  | Gainers, losers, volume leaders                    |
| Intraday candle data      | Yes  | TPSeries endpoint (limited use)                    |
| EOD candle data           | Yes  | EODChartData endpoint (limited use)                |
| Option Greeks             | Yes  | Black-Scholes Greeks calculator                    |
| Alerts                    | Yes  | Price / indicator alerts                           |
| Funds management          | Yes  | Payout requests, payin/payout reports              |
| User details              | Yes  | Account info, exchange access, products            |
| Exchange / broker messages| Yes  | Exchange circulars, broker notifications           |

### 1.3 What Flattrade Does NOT Handle

| Capability                          | Handled By | Notes                                       |
| ----------------------------------- | ---------- | ------------------------------------------- |
| Historical candle data (primary)    | Zerodha    | Flattrade TPSeries/EOD are backup only      |
| Real-time WebSocket price streaming | Zerodha    | Tick-by-tick market data via Kite WebSocket  |
| Real-time order update streaming    | Zerodha    | Postback / WebSocket for order status        |

### 1.4 Architecture Position

```
┌─────────────────────────────────────────────────────────┐
│                   Fortune Theorem UI                     │
└───────────────┬─────────────────────────┬───────────────┘
                │                         │
        ┌───────▼───────┐         ┌───────▼───────┐
        │  Order Router │         │  Market Data  │
        │  (Flattrade)  │         │  (Zerodha)    │
        └───────┬───────┘         └───────┬───────┘
                │                         │
    ┌───────────▼───────────┐   ┌─────────▼─────────┐
    │  Flattrade PiConnect  │   │  Zerodha Kite API  │
    │  REST API             │   │  REST + WebSocket   │
    │  - Orders             │   │  - Historical data  │
    │  - Positions          │   │  - Live streaming   │
    │  - Holdings           │   │                     │
    │  - Margins            │   │                     │
    │  - GTT/OCO            │   │                     │
    │  - Alerts             │   │                     │
    │  - Funds              │   │                     │
    └───────────────────────┘   └─────────────────────┘
```

---

## 2. Authentication Flow

### 2.1 OAuth Authorization (Browser-Based)

**FR-FLT-001** — Initiate OAuth Authorization

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall open the Flattrade authorization URL in the user's default browser when the user clicks "Connect Flattrade" in the settings or header. |
| URL Format   | `https://auth.flattrade.in/?app_key={API_KEY}`                        |
| Parameters   | `app_key` — the registered Flattrade API key for the Fortune Theorem application |
| Trigger      | User clicks "Connect Flattrade" button                                |
| Precondition | API key and API secret are configured in application settings         |
| Postcondition| Browser opens with Flattrade login page                               |
| Priority     | P0 — Critical                                                         |

**FR-FLT-002** — User Enters Credentials on Flattrade

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The user must manually enter their Flattrade credentials on the Flattrade-hosted login page. The Fortune Theorem application never sees or stores broker login credentials. |
| Fields       | Client ID (UCC), Password, PAN number or Date of Birth (second factor) |
| Security     | Credentials are entered directly on `auth.flattrade.in` — never proxied through our servers |
| Priority     | P0 — Critical                                                         |

**FR-FLT-003** — Handle OAuth Redirect with Request Code

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | On successful authentication, Flattrade redirects the user's browser to the registered redirect URL with a `code` query parameter appended. The application backend must be listening on this redirect URL. |
| Redirect URL | The URL registered with Flattrade during API key creation (e.g., `https://app.fortunetheorem.com/auth/flattrade/callback`) |
| Query Param  | `?code={request_code}`                                                |
| Example      | `https://app.fortunetheorem.com/auth/flattrade/callback?code=abc123def456` |
| Priority     | P0 — Critical                                                         |

**FR-FLT-004** — Capture Request Code from Redirect

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The backend redirect handler shall extract the `code` query parameter from the incoming redirect request, validate it is non-empty, and immediately proceed to the token exchange step. |
| Validation   | Code must be a non-empty string; reject if missing or empty           |
| Expiry       | The request code is single-use and short-lived (typically expires within minutes) |
| Error Case   | If the redirect contains an `error` parameter instead of `code`, display the error to the user and log it |
| Priority     | P0 — Critical                                                         |

### 2.2 Token Exchange

**FR-FLT-005** — Exchange Request Code for Session Token

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The backend shall POST to the Flattrade token exchange endpoint to convert the one-time request code into a session token (jKey). |
| Endpoint     | `POST https://authapi.flattrade.in/trade/apitoken`                    |
| Content-Type | `application/json`                                                    |
| Request Body | See below                                                             |
| Priority     | P0 — Critical                                                         |

Request body:

```json
{
  "api_key": "your_api_key",
  "request_code": "one_time_request_code_from_redirect",
  "api_secret": "SHA-256_hash_of(api_key + request_code + api_secret)"
}
```

**FR-FLT-006** — Compute api_secret Hash

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The `api_secret` field in the token exchange request body is NOT the raw API secret. It must be computed as: `SHA256(api_key + request_code + raw_api_secret)` where `+` denotes string concatenation (no separator). |
| Algorithm    | SHA-256                                                               |
| Input        | Concatenation of: API key string + request code string + raw API secret string |
| Output       | Lowercase hexadecimal SHA-256 digest (64 characters)                  |
| Example      | If api_key = "abc", request_code = "def", raw_api_secret = "ghi", then compute SHA256("abcdefghi") |
| Security     | The raw API secret is never transmitted over the network; only the hash is sent |
| Priority     | P0 — Critical                                                         |

**FR-FLT-007** — Receive and Store Session Token

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | On successful token exchange, the response contains a `token` field. This is the session token (referred to as `jKey` throughout this document). It is valid for approximately 24 hours. |
| Response     | `{ "stat": "Ok", "susertoken": "<token_value>" }` (the token field name may vary; extract the token value) |
| Validity     | Approximately 24 hours from issuance                                  |
| Storage      | Encrypt and store in the `auth_tokens` database table (see FR-FLT-009) |
| Priority     | P0 — Critical                                                         |

**FR-FLT-008** — Token Daily Expiry Window

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | Flattrade clears all session tokens daily between 5:00 AM and 6:00 AM IST. The application must treat any token as invalid after this window and require re-authentication. |
| Expiry Time  | Between 05:00 IST and 06:00 IST daily                                |
| Behavior     | The application shall proactively mark the token as expired at 05:00 IST and prompt the user to re-login |
| Scheduler    | A background job running at 05:00 IST shall mark all Flattrade tokens as expired in the database |
| Priority     | P0 — Critical                                                         |

### 2.3 Token Management

**FR-FLT-009** — Encrypted Token Storage

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The jKey session token shall be stored in the `auth_tokens` database table, encrypted at rest using AES-256-GCM or equivalent. The encryption key shall be sourced from environment variables, never hardcoded. |
| Table        | `auth_tokens`                                                         |
| Fields       | `user_id`, `broker` ("flattrade"), `token` (encrypted), `client_id`, `created_at`, `expires_at`, `is_active` |
| Encryption   | AES-256-GCM with key from `ENCRYPTION_KEY` env var                    |
| Priority     | P0 — Critical                                                         |

**FR-FLT-010** — Daily Re-authentication Requirement

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | Since the token expires daily, the user must re-authenticate each trading morning. The application shall display a clear, non-dismissible prompt when the token is expired. |
| UX           | Show a banner/modal: "Flattrade session expired. Please log in to enable trading." |
| Blocking     | All order-related actions shall be disabled until a valid token is obtained |
| Priority     | P0 — Critical                                                         |

**FR-FLT-011** — Login Status Display in UI Header

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The application header shall prominently display the Flattrade connection status at all times. |
| States       | **Connected** (green indicator + client ID), **Expired** (yellow/amber indicator + "Re-login required"), **Disconnected** (red indicator + "Not connected") |
| Position     | Top-right area of the application header, visible on every page       |
| Click Action | Clicking the status indicator opens the broker connection settings    |
| Priority     | P1 — High                                                             |

**FR-FLT-012** — Pre-call Token Validity Check

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | Before making any order-related API call, the application shall verify jKey validity by calling the UserDetails endpoint as a health check. If the call returns "Not_Ok" or a session error, mark the token as invalid and prompt re-authentication. |
| Health Check | `POST /UserDetails` with `{"uid": "ClientId"}`                       |
| Frequency    | Before the first API call of the session, and every 30 minutes thereafter (cached result) |
| On Failure   | Mark token as expired, disable order actions, prompt re-login         |
| Priority     | P1 — High                                                             |

---

## 3. Request / Response Format

### 3.1 Request Construction

**FR-FLT-015** — HTTP Method and URL

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | All Flattrade PiConnect API calls shall use HTTP POST to `{BaseUrl}/{endpoint}`. |
| Base URL     | `https://piconnect.flattrade.in/PiConnectAPI`                         |
| Method       | POST (every endpoint, no exceptions)                                  |
| Example      | `POST https://piconnect.flattrade.in/PiConnectAPI/PlaceOrder`        |
| Priority     | P0 — Critical                                                         |

**FR-FLT-016** — Request Body Encoding

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The request body shall be formatted as: `jData={URL-encoded JSON string}&jKey={session_token}`. The JSON payload is URL-encoded and passed as the value of the `jData` parameter. The session token is passed as the value of the `jKey` parameter. |
| Format       | `jData={encodeURIComponent(JSON.stringify(payload))}&jKey={token}`    |
| Separator    | `&` between jData and jKey                                           |
| Encoding     | Standard URL encoding (percent-encoding) for the JSON string          |
| Example      | `jData=%7B%22uid%22%3A%22FZ00066%22%7D&jKey=abc123token`             |
| Priority     | P0 — Critical                                                         |

**FR-FLT-017** — Content-Type Header

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The `Content-Type` header for all requests shall be set to `text/plain`, despite the body containing structured key-value data. This is a Flattrade API requirement. |
| Header       | `Content-Type: text/plain`                                            |
| Note         | Do NOT use `application/x-www-form-urlencoded` or `application/json` — the API expects `text/plain` |
| Priority     | P0 — Critical                                                         |

### 3.2 Response Format

**FR-FLT-018** — Standard Response Structure

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | Every Flattrade API response is JSON. The `stat` field indicates success or failure. On failure, the `emsg` field contains the error message. |
| Success      | `{ "stat": "Ok", ...response_fields... }`                            |
| Failure      | `{ "stat": "Not_Ok", "emsg": "Error description" }`                  |
| Content-Type | Response Content-Type is `application/json`                           |
| Priority     | P0 — Critical                                                         |

**FR-FLT-019** — Response Parsing Rules

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The application shall: (1) Parse the response as JSON, (2) Check the `stat` field first, (3) If "Ok" proceed with data extraction, (4) If "Not_Ok" extract `emsg` and handle the error per Section 15. All numeric values in responses are returned as strings and must be parsed to numbers where needed. |
| Priority     | P0 — Critical                                                         |

---

## 4. Order Placement Endpoints

### 4.1 Place Order — `POST /PlaceOrder`

**FR-FLT-020** — Market Order (MKT)

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall support placing Market Orders through Flattrade. Market orders execute immediately at the best available price. |
| Endpoint     | `POST /PlaceOrder`                                                    |
| Price Type   | `MKT`                                                                 |
| Price Value  | `"0"` (price is not applicable for market orders)                     |
| Priority     | P0 — Critical                                                         |

Request body (jData):

```json
{
  "uid": "ClientId",
  "actid": "ClientId",
  "exch": "NSE",
  "tsym": "TCS-EQ",
  "qty": "1",
  "mkt_protection": "5",
  "prc": "0",
  "dscqty": "0",
  "prd": "C",
  "trantype": "B",
  "prctyp": "MKT",
  "ret": "DAY",
  "ordersource": "API"
}
```

Success response:

```json
{
  "stat": "Ok",
  "norenordno": "24061900012345"
}
```

| Field          | Value   | Notes                                             |
| -------------- | ------- | ------------------------------------------------- |
| uid            | ClientId| Flattrade User ID (e.g., "FZ00066")               |
| actid          | ClientId| Account ID (same as uid)                           |
| exch           | NSE     | Exchange code                                      |
| tsym           | TCS-EQ  | Trading symbol in Flattrade format                 |
| qty            | 1       | Quantity as string                                 |
| mkt_protection | 5       | Market protection percentage — max allowed slippage from LTP. Required for MKT and SL-MKT orders |
| prc            | 0       | Price is "0" for market orders                     |
| dscqty         | 0       | Disclosed quantity (0 = full quantity visible)     |
| prd            | C       | Product type: CNC (delivery)                       |
| trantype       | B       | Buy                                                |
| prctyp         | MKT     | Market order                                       |
| ret            | DAY     | Day order validity                                 |
| ordersource    | API     | Always "API" for programmatic orders               |

---

**FR-FLT-021** — Limit Order (LMT)

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall support placing Limit Orders. Limit orders specify the maximum buy price or minimum sell price. The order executes only at the specified price or better. |
| Endpoint     | `POST /PlaceOrder`                                                    |
| Price Type   | `LMT`                                                                 |
| Price Value  | Specified limit price as a string (e.g., `"1584.5"`)                  |
| Priority     | P0 — Critical                                                         |

Request body (jData):

```json
{
  "uid": "ClientId",
  "actid": "ClientId",
  "exch": "NSE",
  "tsym": "INFY-EQ",
  "qty": "1",
  "prc": "1584.5",
  "dscqty": "0",
  "prd": "C",
  "trantype": "B",
  "prctyp": "LMT",
  "ret": "DAY",
  "ordersource": "API"
}
```

| Key Difference from MKT | `prctyp` is `"LMT"`, `prc` is the desired limit price, no `mkt_protection` needed |
| ------------------------ | ----------------------------------------------------------------------------- |

---

**FR-FLT-022** — Stop-Loss Limit Order (SL-LMT)

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall support placing Stop-Loss Limit Orders. These orders become active limit orders once the trigger price is hit. Both a trigger price (`trgprc`) and a limit price (`prc`) must be specified. |
| Endpoint     | `POST /PlaceOrder`                                                    |
| Price Type   | `SL-LMT`                                                              |
| Priority     | P0 — Critical                                                         |

Request body (jData):

```json
{
  "uid": "ClientId",
  "actid": "ClientId",
  "exch": "NSE",
  "tsym": "INFY-EQ",
  "qty": "1",
  "prc": "1584.5",
  "trgprc": "1588.70",
  "dscqty": "0",
  "prd": "C",
  "trantype": "B",
  "prctyp": "SL-LMT",
  "ret": "DAY",
  "ordersource": "API"
}
```

| Field   | Description                                                                    |
| ------- | ------------------------------------------------------------------------------ |
| trgprc  | Trigger price — when the market price reaches this level, the limit order is activated |
| prc     | Limit price — once triggered, the order is placed at this price                |

---

**FR-FLT-023** — Stop-Loss Market Order (SL-MKT)

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall support placing Stop-Loss Market Orders. These orders become active market orders once the trigger price is hit. A trigger price and market protection percentage must be specified. |
| Endpoint     | `POST /PlaceOrder`                                                    |
| Price Type   | `SL-MKT`                                                              |
| Priority     | P0 — Critical                                                         |

Request body (jData):

```json
{
  "uid": "ClientId",
  "actid": "ClientId",
  "exch": "NSE",
  "tsym": "INFY-EQ",
  "qty": "1",
  "prc": "0",
  "trgprc": "1588.70",
  "mkt_protection": "5",
  "dscqty": "0",
  "prd": "C",
  "trantype": "B",
  "prctyp": "SL-MKT",
  "ret": "DAY",
  "ordersource": "API"
}
```

| Key Difference from SL-LMT | `prctyp` is `"SL-MKT"`, `prc` is `"0"`, `mkt_protection` is required |
| --------------------------- | -------------------------------------------------------------------- |

---

**FR-FLT-024** — Cover Order — Limit (CO-LMT)

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall support placing Cover Orders with limit pricing. Cover orders are intraday orders with a compulsory stop-loss. The `prd` field is set to `"H"` and a `blprc` (book loss price / stop-loss distance) is required. The `dscqty` field is NOT included for Cover Orders. |
| Endpoint     | `POST /PlaceOrder`                                                    |
| Product Type | `H` (Cover Order)                                                     |
| Priority     | P1 — High                                                             |

Request body (jData):

```json
{
  "uid": "ClientId",
  "actid": "ClientId",
  "exch": "NSE",
  "tsym": "INFY-EQ",
  "qty": "1",
  "prc": "1584.5",
  "prd": "H",
  "trantype": "B",
  "prctyp": "LMT",
  "ret": "DAY",
  "blprc": "2",
  "ordersource": "API"
}
```

| Field  | Description                                                                           |
| ------ | ------------------------------------------------------------------------------------- |
| prd    | `"H"` — Cover Order product type                                                      |
| blprc  | Book loss price — the stop-loss distance in absolute price points from the entry price |
| Note   | `dscqty` field is omitted for Cover Orders                                             |

---

**FR-FLT-025** — Cover Order — Market (CO-MKT)

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall support placing Cover Orders with market pricing. Same as CO-LMT but price type is MKT. |
| Endpoint     | `POST /PlaceOrder`                                                    |
| Priority     | P1 — High                                                             |

Request body (jData):

```json
{
  "uid": "ClientId",
  "actid": "ClientId",
  "exch": "NSE",
  "tsym": "INFY-EQ",
  "qty": "1",
  "prc": "0",
  "mkt_protection": "5",
  "prd": "H",
  "trantype": "B",
  "prctyp": "MKT",
  "ret": "DAY",
  "blprc": "2",
  "ordersource": "API"
}
```

---

**FR-FLT-026** — Cover Order — Stop-Loss Limit (CO-SL-LMT)

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall support placing Cover Orders with stop-loss limit pricing. Combines CO protective stop-loss with an SL-LMT entry. |
| Endpoint     | `POST /PlaceOrder`                                                    |
| Priority     | P1 — High                                                             |

Request body (jData):

```json
{
  "uid": "ClientId",
  "actid": "ClientId",
  "exch": "NSE",
  "tsym": "INFY-EQ",
  "qty": "1",
  "prc": "1585.50",
  "trgprc": "1583.80",
  "prd": "H",
  "trantype": "B",
  "prctyp": "SL-LMT",
  "ret": "DAY",
  "blprc": "2",
  "ordersource": "API"
}
```

---

**FR-FLT-027** — Bracket Order — Limit (BO-LMT)

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall support placing Bracket Orders with limit pricing. Bracket orders include both a stop-loss (blprc) and a target (bpprc), with an optional trailing stop-loss (trailprc). Product type is `"B"`. |
| Endpoint     | `POST /PlaceOrder`                                                    |
| Product Type | `B` (Bracket Order)                                                    |
| Priority     | P1 — High                                                             |

Request body (jData):

```json
{
  "uid": "ClientId",
  "actid": "ClientId",
  "exch": "NSE",
  "tsym": "INFY-EQ",
  "qty": "1",
  "prc": "1584.5",
  "dscqty": "0",
  "prd": "B",
  "trantype": "B",
  "prctyp": "LMT",
  "ret": "DAY",
  "blprc": "2.00",
  "bpprc": "2",
  "trailprc": "1",
  "ordersource": "API"
}
```

| Field    | Description                                                                      |
| -------- | -------------------------------------------------------------------------------- |
| prd      | `"B"` — Bracket Order product type                                                |
| blprc    | Book loss price — stop-loss distance in price points from entry                   |
| bpprc    | Book profit price — target distance in price points from entry                    |
| trailprc | Trailing stop-loss — the stop-loss trails by this many price points as the market moves in favor |

---

**FR-FLT-028** — Bracket Order — Market (BO-MKT)

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall support placing Bracket Orders with market pricing. Same as BO-LMT but with MKT price type. |
| Endpoint     | `POST /PlaceOrder`                                                    |
| Priority     | P1 — High                                                             |

Request body (jData):

```json
{
  "uid": "ClientId",
  "actid": "ClientId",
  "exch": "NSE",
  "tsym": "INFY-EQ",
  "qty": "1",
  "prc": "0",
  "mkt_protection": "5",
  "dscqty": "0",
  "prd": "B",
  "trantype": "B",
  "prctyp": "MKT",
  "ret": "DAY",
  "blprc": "2.00",
  "bpprc": "2",
  "trailprc": "1",
  "ordersource": "API"
}
```

---

**FR-FLT-029** — Bracket Order — Stop-Loss Limit (BO-SL-LMT)

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall support placing Bracket Orders with stop-loss limit entry. Combines BO target/stoploss with an SL-LMT entry trigger. |
| Endpoint     | `POST /PlaceOrder`                                                    |
| Priority     | P1 — High                                                             |

Request body (jData):

```json
{
  "uid": "ClientId",
  "actid": "ClientId",
  "exch": "NSE",
  "tsym": "INFY-EQ",
  "qty": "1",
  "prc": "1584.00",
  "trgprc": "1584.00",
  "dscqty": "0",
  "prd": "B",
  "trantype": "B",
  "prctyp": "SL-LMT",
  "ret": "DAY",
  "blprc": "2.00",
  "bpprc": "2",
  "trailprc": "1",
  "ordersource": "API"
}
```

### 4.2 PlaceOrder Field Reference

**FR-FLT-030** — Complete Field Reference

The following table documents every field accepted by the PlaceOrder endpoint:

| Field          | Required | Type   | Values / Format                                    | Description                                                         |
| -------------- | -------- | ------ | -------------------------------------------------- | ------------------------------------------------------------------- |
| `uid`          | Yes      | String | Client ID (e.g., "FZ00066")                        | Flattrade User ID / Client ID                                       |
| `actid`        | Yes      | String | Client ID (same as uid)                            | Account ID — always identical to uid for individual accounts         |
| `exch`         | Yes      | String | "NSE", "NFO", "BSE", "MCX"                        | Exchange segment code                                                |
| `tsym`         | Yes      | String | e.g., "TCS-EQ", "NIFTY23JUN24000CE"               | Trading symbol in Flattrade exchange-specific format                 |
| `qty`          | Yes      | String | Positive integer as string (e.g., "1", "50")       | Order quantity. Must be in valid lot sizes for F&O instruments       |
| `prc`          | Yes      | String | Decimal as string (e.g., "1584.5") or "0" for MKT  | Limit price. Set to "0" for MKT and SL-MKT order types              |
| `prctyp`       | Yes      | String | "MKT", "LMT", "SL-LMT", "SL-MKT"                 | Price type / order type                                              |
| `trantype`     | Yes      | String | "B" (Buy), "S" (Sell)                              | Transaction direction                                                |
| `prd`          | Yes      | String | "C" (CNC), "I" (Intraday/MIS), "B" (BO), "H" (CO) | Product type                                                         |
| `ret`          | Yes      | String | "DAY", "IOC", "EOS"                                | Order retention / validity. DAY = valid for the day, IOC = Immediate or Cancel, EOS = End of Session |
| `ordersource`  | Yes      | String | "API"                                               | Always set to "API" for programmatic orders from Fortune Theorem     |
| `dscqty`       | No       | String | Integer as string, default "0"                     | Disclosed quantity — the quantity visible in the order book. "0" means full quantity is visible. Omit for Cover Orders |
| `mkt_protection`| No      | String | Integer as string (e.g., "5")                      | Market protection percentage — maximum allowed slippage from LTP. Required for MKT and SL-MKT orders |
| `trgprc`       | No       | String | Decimal as string (e.g., "1588.70")                | Trigger price — required for SL-LMT and SL-MKT orders               |
| `blprc`        | No       | String | Decimal as string (e.g., "2.00")                   | Book loss price — stop-loss distance in price points. Required for BO and CO orders |
| `bpprc`        | No       | String | Decimal as string (e.g., "2")                      | Book profit price — target distance in price points. Required for BO orders only |
| `trailprc`     | No       | String | Decimal as string (e.g., "1")                      | Trailing stop-loss — trail distance in price points. Optional, BO orders only |
| `amo`          | No       | String | "Yes"                                               | After Market Order flag. Include with value "Yes" to place AMO. Omit for regular market-hours orders |

### 4.3 Exchange and Symbol Format Reference

**FR-FLT-031** — Exchange Codes

| Exchange Code | Full Name                         | Instruments                        |
| ------------- | --------------------------------- | ---------------------------------- |
| NSE           | National Stock Exchange           | Equities, ETFs                     |
| NFO           | NSE Futures & Options             | Index/Stock Futures, Options       |
| BSE           | Bombay Stock Exchange             | Equities, ETFs                     |
| MCX           | Multi Commodity Exchange          | Commodity Futures & Options        |

**FR-FLT-032** — Trading Symbol Format Examples

| Instrument Type     | Example tsym                    | Pattern                            |
| ------------------- | ------------------------------- | ---------------------------------- |
| NSE Equity          | `TCS-EQ`                       | `{SYMBOL}-EQ`                      |
| BSE Equity          | `INFY`                         | `{SYMBOL}`                         |
| Index Future        | `NIFTY23JUN24000FUT`           | `{INDEX}{YY}{MON}{STRIKE}FUT`     |
| Index Call Option   | `NIFTY23JUN24000CE`            | `{INDEX}{YY}{MON}{STRIKE}CE`      |
| Index Put Option    | `BANKNIFTY23JUN45000PE`        | `{INDEX}{YY}{MON}{STRIKE}PE`      |
| Stock Future        | `INFY23JUNFUT`                 | `{SYMBOL}{YY}{MON}FUT`            |
| Stock Option CE     | `INFY23JUN1600CE`              | `{SYMBOL}{YY}{MON}{STRIKE}CE`     |
| Stock Option PE     | `INFY23JUN1600PE`              | `{SYMBOL}{YY}{MON}{STRIKE}PE`     |

### 4.4 Product Type Reference

**FR-FLT-033** — Product Type Codes

| Code | Name              | Description                                                              | Auto Square-off |
| ---- | ----------------- | ------------------------------------------------------------------------ | ---------------- |
| C    | CNC (Cash & Carry)| Delivery / positional trades. No auto square-off. Full margin required.  | No               |
| I    | MIS (Intraday)    | Intraday trades. Auto squared-off before market close. Leverage available.| Yes (3:15 PM)   |
| B    | Bracket Order     | Intraday with compulsory target and stop-loss. Auto squared-off.          | Yes              |
| H    | Cover Order       | Intraday with compulsory stop-loss. Auto squared-off.                     | Yes              |

---

## 5. Order Management Endpoints

### 5.1 Modify Order — `POST /ModifyOrder`

**FR-FLT-035** — Modify Pending Order

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall support modifying pending (open/trigger-pending) orders. The modify request includes the original order number (`norenordno`) along with the fields to be changed. Only pending orders can be modified. |
| Endpoint     | `POST /ModifyOrder`                                                    |
| Note         | Not present in the Postman collection but is a standard PiConnect endpoint |
| Priority     | P0 — Critical                                                         |

Request body (jData):

```json
{
  "uid": "ClientId",
  "actid": "ClientId",
  "norenordno": "24061900012345",
  "exch": "NSE",
  "tsym": "INFY-EQ",
  "qty": "2",
  "prc": "1590.00",
  "prctyp": "LMT",
  "ret": "DAY"
}
```

| Field       | Description                                                               |
| ----------- | ------------------------------------------------------------------------- |
| norenordno  | The Flattrade order number of the order to modify                         |
| Other fields| Same as PlaceOrder — include the updated values for fields being changed  |

Modifiable fields: `qty`, `prc`, `trgprc`, `prctyp`, `ret`.

### 5.2 Cancel Order — `POST /CancelOrder`

**FR-FLT-036** — Cancel Pending Order

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall support cancelling pending orders. Only orders in "open" or "trigger pending" status can be cancelled. |
| Endpoint     | `POST /CancelOrder`                                                    |
| Note         | Not present in the Postman collection but is a standard PiConnect endpoint |
| Priority     | P0 — Critical                                                         |

Request body (jData):

```json
{
  "uid": "ClientId",
  "norenordno": "24061900012345"
}
```

Success response:

```json
{
  "stat": "Ok",
  "result": "24061900012345"
}
```

### 5.3 Exit SNO Order — `POST /ExitSNOOrder`

**FR-FLT-040** — Exit Cover Order or Bracket Order

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall support exiting Cover Orders (CO) and Bracket Orders (BO) using the ExitSNOOrder endpoint. This exits the entire order including the protective legs. |
| Endpoint     | `POST /ExitSNOOrder`                                                   |
| Priority     | P1 — High                                                             |

Request body (jData):

```json
{
  "uid": "ClientId",
  "norenordno": "24061900012345",
  "prd": "H"
}
```

| Field      | Values                                                                   |
| ---------- | ------------------------------------------------------------------------ |
| prd        | `"H"` for Cover Order exit, `"B"` for Bracket Order exit                |
| norenordno | The order number of the CO/BO to exit                                    |

---

## 6. Order and Trade Book Endpoints

### 6.1 Order Book — `POST /OrderBook`

**FR-FLT-050** — Retrieve Order Book

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall retrieve all orders placed during the current trading day. The order book includes all order statuses: open, completed, cancelled, rejected, trigger pending. |
| Endpoint     | `POST /OrderBook`                                                      |
| Refresh Rate | Poll every 5 seconds when the order monitor is open; every 30 seconds in background |
| Priority     | P0 — Critical                                                         |

Request body (jData):

```json
{
  "uid": "ClientId"
}
```

Response (array of orders):

```json
{
  "stat": "Ok",
  "norenordno": "24061900012345",
  "uid": "FZ00066",
  "actid": "FZ00066",
  "exch": "NSE",
  "tsym": "TCS-EQ",
  "qty": "1",
  "prc": "3500.00",
  "prctyp": "LMT",
  "trantype": "B",
  "prd": "C",
  "status": "OPEN",
  "ret": "DAY",
  "fillshares": "0",
  "avgprc": "0.00",
  "rejreason": "",
  "norentm": "14:30:25 19-06-2024",
  "ordenttm": "1718789425"
}
```

Key response fields:

| Field       | Description                                                               |
| ----------- | ------------------------------------------------------------------------- |
| norenordno  | Order number (unique identifier)                                          |
| status      | Order status: "OPEN", "COMPLETE", "CANCELLED", "REJECTED", "TRIGGER_PENDING" |
| fillshares  | Number of shares filled so far                                            |
| avgprc      | Average fill price                                                        |
| rejreason   | Rejection reason (empty if not rejected)                                  |
| norentm     | Order entry time (human-readable)                                         |
| ordenttm    | Order entry time (Unix timestamp)                                         |

### 6.2 Multi-Leg Order Book — `POST /MultiLegOrderBook`

**FR-FLT-051** — Retrieve Multi-Leg Orders

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall retrieve multi-leg orders (spread orders) from the multi-leg order book. These are combination orders involving multiple instruments. |
| Endpoint     | `POST /MultiLegOrderBook`                                              |
| Priority     | P2 — Medium                                                           |

Request body (jData):

```json
{
  "uid": "ClientId"
}
```

### 6.3 Single Order History — `POST /SingleOrdHist`

**FR-FLT-052** — Retrieve Single Order History

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall retrieve the complete history of a single order, including all state changes (placed, modified, triggered, filled, cancelled, rejected). Used for detailed order audit trail. |
| Endpoint     | `POST /SingleOrdHist`                                                  |
| Priority     | P1 — High                                                             |

Request body (jData):

```json
{
  "uid": "ClientId",
  "norenordno": "24061900012345"
}
```

Response: Array of order state snapshots ordered chronologically, showing each transition.

### 6.4 Trade Book — `POST /TradeBook`

**FR-FLT-053** — Retrieve Trade Book

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall retrieve all executed trades for the current trading day. Each trade represents a partial or full fill of an order. |
| Endpoint     | `POST /TradeBook`                                                      |
| Refresh Rate | Poll every 10 seconds when the trade monitor is open                   |
| Priority     | P0 — Critical                                                         |

Request body (jData):

```json
{
  "uid": "ClientId",
  "actid": "ClientId"
}
```

Key response fields per trade:

| Field       | Description                                                               |
| ----------- | ------------------------------------------------------------------------- |
| norenordno  | Parent order number                                                       |
| exch        | Exchange                                                                  |
| tsym        | Trading symbol                                                            |
| qty         | Traded quantity                                                           |
| prc         | Trade price                                                               |
| trantype    | B (Buy) or S (Sell)                                                       |
| prd         | Product type                                                              |
| flid        | Fill ID (unique trade identifier)                                         |
| fltm        | Fill time                                                                 |

### 6.5 Position Book — `POST /PositionBook`

**FR-FLT-054** — Retrieve Position Book

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall retrieve all current open positions. The position book request can optionally include product conversion parameters. The basic call requires only uid/actid. |
| Endpoint     | `POST /PositionBook`                                                   |
| Refresh Rate | Poll every 5 seconds when the position monitor is open                 |
| Priority     | P0 — Critical                                                         |

Minimal request body (jData) for fetching all positions:

```json
{
  "uid": "ClientId",
  "actid": "ClientId"
}
```

Full request body (for product conversion — e.g., converting MIS to CNC):

```json
{
  "uid": "ClientId",
  "actid": "ClientId",
  "exch": "NSE",
  "tsym": "INFY-EQ",
  "qty": "10",
  "prd": "C",
  "prevprd": "I",
  "trantype": "B",
  "postype": "DAY",
  "ordersource": "API"
}
```

| Field    | Description                                                                 |
| -------- | --------------------------------------------------------------------------- |
| prd      | Target product type for conversion                                           |
| prevprd  | Previous / current product type                                              |
| postype  | Position type — "DAY" for day positions, "CF" for carry-forward              |

Key response fields per position:

| Field       | Description                                                               |
| ----------- | ------------------------------------------------------------------------- |
| exch        | Exchange                                                                  |
| tsym        | Trading symbol                                                            |
| netqty      | Net quantity (positive = long, negative = short)                          |
| netavgprc   | Net average price                                                         |
| daybuyqty   | Day buy quantity                                                          |
| daysellqty  | Day sell quantity                                                         |
| daybuyavgprc| Day buy average price                                                     |
| daysellavgprc| Day sell average price                                                   |
| rpnl        | Realized P&L                                                              |
| urmtom      | Unrealized mark-to-market P&L                                             |
| prd         | Product type                                                              |
| lp          | Last traded price                                                         |

---

## 7. Holdings and Limits

### 7.1 Holdings — `POST /Holdings`

**FR-FLT-060** — Retrieve Holdings

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall retrieve the user's delivery holdings (CNC positions). These are stocks held in the demat account. |
| Endpoint     | `POST /Holdings`                                                       |
| Refresh Rate | On page load and on demand (user refresh)                              |
| Priority     | P1 — High                                                             |

Request body (jData):

```json
{
  "uid": "ClientId",
  "actid": "ClientId",
  "prd": "C"
}
```

| Field | Value | Description                                      |
| ----- | ----- | ------------------------------------------------ |
| prd   | "C"   | CNC product type — retrieves delivery holdings   |

Key response fields per holding:

| Field          | Description                                                          |
| -------------- | -------------------------------------------------------------------- |
| exch_tsym      | Exchange and trading symbol (e.g., "NSE:TCS-EQ")                    |
| holdqty        | Quantity held                                                        |
| btstqty        | BTST (Buy Today Sell Tomorrow) quantity                              |
| usedqty        | Quantity used (pledged or sold)                                      |
| upldprc        | Upload / average buy price                                           |
| brkcolqty      | Broker collateral quantity                                           |
| t1qty          | T+1 quantity (settlement pending)                                    |
| npoadqty       | Non-POA demat quantity                                               |

### 7.2 Limits — `POST /Limits`

**FR-FLT-061** — Retrieve Account Limits / Margins

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall retrieve the user's available margin, used margin, and cash balance. This is essential for pre-trade validation and displaying account status. |
| Endpoint     | `POST /Limits`                                                         |
| Refresh Rate | Every 30 seconds in background; immediately after any order placement  |
| Priority     | P0 — Critical                                                         |

Request body (jData):

```json
{
  "uid": "ClientId",
  "actid": "ClientId"
}
```

Key response fields:

| Field           | Description                                                         |
| --------------- | ------------------------------------------------------------------- |
| cash            | Available cash balance                                               |
| payin           | Total payin (funds added today)                                      |
| payout          | Total payout (funds withdrawn today)                                 |
| brkcollamt      | Broker collateral amount                                             |
| unclearedcash   | Uncleared cash                                                       |
| daycash         | Day cash                                                             |
| marginused      | Total margin used                                                    |
| mtomcurper      | Mark-to-market current percentage                                    |
| cashing         | Cash available for trading                                           |
| turnover        | Turnover for the day                                                 |
| pendordval      | Pending order value (margin blocked for open orders)                 |
| premium         | Premium used (for options buying)                                    |
| span            | SPAN margin used                                                     |
| expo            | Exposure margin used                                                 |
| varelm          | VAR/ELM margin used                                                  |
| grexpo          | Gross exposure                                                       |
| segment         | Segment-wise margin details                                          |

---

## 8. Margin Calculation

### 8.1 Get Order Margin — `POST /GetOrderMargin`

**FR-FLT-070** — Pre-trade Margin Check

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall check the margin requirement for a proposed order BEFORE placing it. This allows the UI to display the required margin and warn if insufficient funds are available. |
| Endpoint     | `POST /GetOrderMargin`                                                 |
| Use Case     | Display margin requirement on order confirmation dialog                |
| Priority     | P1 — High                                                             |

Request body (jData):

```json
{
  "uid": "ClientId",
  "actid": "ClientId",
  "exch": "BSE",
  "tsym": "INFY",
  "qty": "1",
  "prc": "1598",
  "prd": "C",
  "trantype": "B",
  "prctyp": "LMT",
  "rorgqty": "0",
  "rorgprc": "0"
}
```

| Field    | Description                                                                  |
| -------- | ---------------------------------------------------------------------------- |
| rorgqty  | Reorganized quantity — set to "0" for new orders; set to original quantity for modify margin calculation |
| rorgprc  | Reorganized price — set to "0" for new orders; set to original price for modify margin calculation |

Response:

```json
{
  "stat": "Ok",
  "cash": "1598.00",
  "marginused": "1598.00",
  "remarks": ""
}
```

### 8.2 Get Basket Margin — `POST /GetBasketMargin`

**FR-FLT-071** — Basket Margin Calculation

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall calculate margin requirements for a basket of multiple orders. This is useful for strategy deployment where multiple orders are placed simultaneously (e.g., option spreads). |
| Endpoint     | `POST /GetBasketMargin`                                                |
| Note         | Request parameters are the same structure as GetOrderMargin but applied to multiple legs |
| Priority     | P2 — Medium                                                           |

Request body (jData): Same structure as GetOrderMargin. Multiple calls can be batched or the endpoint may accept an array (verify with API).

### 8.3 SPAN Calculator — `POST /SpanCalc`

**FR-FLT-072** — F&O SPAN Margin Calculation

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall calculate SPAN margin requirements for F&O (Futures and Options) positions. This is used for portfolio-level margin calculation and "what-if" analysis. |
| Endpoint     | `POST /SpanCalc`                                                       |
| Priority     | P2 — Medium                                                           |

Request body (jData):

```json
{
  "actid": "ClientId",
  "pos": [
    {
      "exch": "NSE",
      "instname": "",
      "symname": "",
      "expd": "",
      "optt": "CE",
      "strprc": "",
      "buyqty": "",
      "sellqty": "",
      "netqty": ""
    }
  ]
}
```

| Field within `pos` array | Description                                                       |
| ------------------------ | ----------------------------------------------------------------- |
| exch                     | Exchange code                                                      |
| instname                 | Instrument name (e.g., "OPTIDX", "FUTIDX")                       |
| symname                  | Symbol name (e.g., "NIFTY", "BANKNIFTY")                         |
| expd                     | Expiry date                                                        |
| optt                     | Option type: "CE" (Call), "PE" (Put)                              |
| strprc                   | Strike price                                                       |
| buyqty                   | Buy quantity                                                       |
| sellqty                  | Sell quantity                                                      |
| netqty                   | Net quantity                                                       |

---

## 9. Scrip Search and Quotes

### 9.1 Search Scrip — `POST /SearchScrip`

**FR-FLT-080** — Instrument Search

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall support searching for trading instruments by name or symbol. This powers the instrument search/autocomplete feature in the UI. Results include the trading symbol (`tsym`), token, and exchange details needed for order placement. |
| Endpoint     | `POST /SearchScrip`                                                    |
| Use Case     | Autocomplete in order entry, instrument lookup, watchlist addition      |
| Debounce     | 300ms debounce on user input before triggering search                  |
| Priority     | P0 — Critical                                                         |

Request body (jData):

```json
{
  "uid": "ClientId",
  "stext": "TCS",
  "exch": "NSE"
}
```

| Field  | Description                                                                    |
| ------ | ------------------------------------------------------------------------------ |
| stext  | Search text — partial or full symbol/company name                               |
| exch   | Exchange to search in — "NSE", "NFO", "BSE", "MCX"                            |

Response (array of matching instruments):

```json
{
  "stat": "Ok",
  "values": [
    {
      "exch": "NSE",
      "tsym": "TCS-EQ",
      "token": "11536",
      "instname": "EQ",
      "pp": "2",
      "ls": "1",
      "ti": "0.05"
    }
  ]
}
```

| Response Field | Description                                                              |
| -------------- | ------------------------------------------------------------------------ |
| tsym           | Trading symbol (use this for order placement)                             |
| token          | Instrument token (numeric identifier used for quotes)                     |
| instname       | Instrument type (EQ, OPTIDX, FUTIDX, etc.)                              |
| pp             | Price precision (number of decimal places)                                |
| ls             | Lot size                                                                  |
| ti             | Tick size (minimum price increment)                                       |

### 9.2 Get Quotes — `POST /GetQuotes`

**FR-FLT-081** — Get Current Quotes / Snapshot

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall retrieve current market data snapshot for a specific instrument. This is a polling-based approach (not streaming) — used for on-demand price checks, not real-time ticks. |
| Endpoint     | `POST /GetQuotes`                                                      |
| Note         | For real-time streaming, use Zerodha WebSocket. This is for occasional snapshot lookups. |
| Priority     | P1 — High                                                             |

Request body (jData):

```json
{
  "uid": "ClientId",
  "token": "TCS-EQ",
  "exch": "NSE"
}
```

| Field  | Description                                                                    |
| ------ | ------------------------------------------------------------------------------ |
| token  | Instrument token or symbol                                                      |
| exch   | Exchange code                                                                   |

Key response fields:

| Field  | Description                                                                    |
| ------ | ------------------------------------------------------------------------------ |
| lp     | Last traded price                                                               |
| o      | Open price                                                                      |
| h      | High price                                                                      |
| l      | Low price                                                                       |
| c      | Previous close price                                                            |
| v      | Volume                                                                          |
| bp1    | Best bid price (level 1)                                                        |
| sp1    | Best ask/offer price (level 1)                                                  |
| bq1    | Best bid quantity (level 1)                                                     |
| sq1    | Best ask quantity (level 1)                                                     |
| oi     | Open interest (for F&O instruments)                                             |

---

## 10. Market Info Endpoints

### 10.1 Get Index List — `POST /GetIndexList`

**FR-FLT-090** — Retrieve Index List

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall retrieve the list of indices available on a given exchange. Used for populating index selection dropdowns and option chain views. |
| Endpoint     | `POST /GetIndexList`                                                   |
| Cache        | Cache for 24 hours (index list does not change intraday)               |
| Priority     | P2 — Medium                                                           |

Request body (jData):

```json
{
  "uid": "ClientId",
  "exch": "NSE"
}
```

### 10.2 Top List Name — `POST /TopListName`

**FR-FLT-091** — Retrieve Available Top List Categories

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall retrieve the names/categories of available "top lists" (e.g., gainers, losers, volume leaders) for a given exchange. |
| Endpoint     | `POST /TopListName`                                                    |
| Priority     | P3 — Low                                                              |

Request body (jData):

```json
{
  "uid": "ClientId",
  "exch": "NSE"
}
```

### 10.3 Top List — `POST /TopList`

**FR-FLT-092** — Retrieve Top List Data

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall retrieve the actual top list data (e.g., top gainers, top losers) for a given exchange, basket, and criteria. |
| Endpoint     | `POST /TopList`                                                        |
| Priority     | P3 — Low                                                              |

Request body (jData):

```json
{
  "uid": "ClientId",
  "exch": "NSE",
  "tb": "T",
  "bskt": "NSEALL",
  "crt": "LTP"
}
```

| Field  | Description                                                                    |
| ------ | ------------------------------------------------------------------------------ |
| tb     | Top/Bottom flag — "T" for top, "B" for bottom                                  |
| bskt   | Basket name — e.g., "NSEALL", "NIFTY50"                                       |
| crt    | Criteria — "LTP" (price), "PC" (% change), "VOL" (volume), "VAL" (value)      |

### 10.4 Time Price Series — `POST /TPSeries`

**FR-FLT-093** — Intraday Candle Data

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall retrieve intraday candle data for charting. Time range is specified using Unix timestamps and interval in minutes. This is a BACKUP source — primary historical data comes from Zerodha. |
| Endpoint     | `POST /TPSeries`                                                       |
| Use Case     | Fallback for intraday charting when Zerodha data is unavailable        |
| Priority     | P3 — Low                                                              |

Request body (jData):

```json
{
  "uid": "ClientId",
  "exch": "BSE",
  "token": "INFY",
  "st": "1750357800",
  "et": "1750674066",
  "intrv": "1"
}
```

| Field  | Description                                                                    |
| ------ | ------------------------------------------------------------------------------ |
| exch   | Exchange code                                                                   |
| token  | Instrument token                                                                |
| st     | Start time — Unix timestamp (seconds since epoch)                               |
| et     | End time — Unix timestamp (seconds since epoch)                                 |
| intrv  | Interval in minutes — "1" for 1-minute candles, "5" for 5-minute, etc.         |

Response: Array of candle data `[time, open, high, low, close, volume]`.

### 10.5 EOD Chart Data — `POST /EODChartData`

**FR-FLT-094** — End-of-Day Candle Data

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall retrieve end-of-day (daily) candle data for charting. This is a BACKUP source — primary historical data comes from Zerodha. |
| Endpoint     | `POST /EODChartData`                                                   |
| Use Case     | Fallback for daily charting when Zerodha data is unavailable           |
| Priority     | P3 — Low                                                              |

Request body (jData):

```json
{
  "sym": "BSE:SBIN",
  "from": "1690934400",
  "to": "1691107200"
}
```

| Field  | Description                                                                    |
| ------ | ------------------------------------------------------------------------------ |
| sym    | Symbol in `EXCHANGE:SYMBOL` format (e.g., "BSE:SBIN", "NSE:TCS-EQ")          |
| from   | Start date — Unix timestamp                                                     |
| to     | End date — Unix timestamp                                                       |

**Note:** This endpoint does NOT require `uid` or `jKey` in some implementations — verify during integration testing.

### 10.6 Get Option Greek — `POST /GetOptionGreek`

**FR-FLT-095** — Option Greeks Calculation

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall calculate option Greeks (Delta, Gamma, Theta, Vega, Rho) using the Black-Scholes model via Flattrade's server-side calculator. |
| Endpoint     | `POST /GetOptionGreek`                                                 |
| Use Case     | Options analysis, strategy builder, risk assessment                    |
| Priority     | P2 — Medium                                                           |

Request body (jData):

```json
{
  "exd": "27-JUN-2024",
  "strprc": "24000",
  "sptprc": "23500",
  "int_rate": "10",
  "volatility": "15",
  "optt": "CE"
}
```

| Field      | Description                                                                 |
| ---------- | --------------------------------------------------------------------------- |
| exd        | Expiry date (format: "DD-MON-YYYY" or similar — verify with API)           |
| strprc     | Strike price                                                                |
| sptprc     | Spot price (current underlying price)                                       |
| int_rate   | Interest rate (annualized, as percentage, e.g., "10" for 10%)              |
| volatility | Implied volatility (as percentage, e.g., "15" for 15%)                     |
| optt       | Option type — "CE" for Call, "PE" for Put                                  |

Response fields: `delta`, `gamma`, `theta`, `vega`, `rho`, `iv` (implied volatility).

### 10.7 Exchange Messages — `POST /ExchMsg`

**FR-FLT-096** — Retrieve Exchange Messages

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall retrieve exchange circulars and messages for a given exchange. |
| Endpoint     | `POST /ExchMsg`                                                        |
| Priority     | P3 — Low                                                              |

Request body (jData):

```json
{
  "uid": "ClientId",
  "exch": "NSE"
}
```

### 10.8 Broker Messages — `POST /GetBrokerMsg`

**FR-FLT-097** — Retrieve Broker Messages

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall retrieve broker-specific messages and notifications from Flattrade. |
| Endpoint     | `POST /GetBrokerMsg`                                                   |
| Priority     | P3 — Low                                                              |

Request body (jData):

```json
{
  "uid": "ClientId"
}
```

---

## 11. GTT and OCO Orders

### 11.1 Place GTT Order — `POST /PlaceGTTOrder`

**FR-FLT-100** — Place Good-Till-Triggered Order

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall support placing GTT (Good-Till-Triggered) orders. GTT orders remain active until the trigger condition is met, at which point a regular order is placed automatically. GTT orders persist across trading sessions (unlike regular day orders). |
| Endpoint     | `POST /PlaceGTTOrder`                                                  |
| Use Case     | Long-term buy-on-dip or sell-on-rise orders, automated entry/exit       |
| Priority     | P1 — High                                                             |

Request body (jData):

```json
{
  "uid": "ClientId",
  "actid": "ClientId",
  "tsym": "INFY",
  "exch": "BSE",
  "ai_t": "LTP_B_O",
  "validity": "GTT",
  "d": "1700",
  "trantype": "B",
  "prctyp": "LMT",
  "prd": "C",
  "ret": "DAY",
  "qty": "1",
  "prc": "1600.55"
}
```

| Field     | Description                                                                  |
| --------- | ---------------------------------------------------------------------------- |
| ai_t      | Alert indicator type — defines the trigger condition                          |
|           | `"LTP_B_O"` = LTP Below Or Equal (trigger when price drops to or below `d`) |
|           | `"LTP_A_O"` = LTP Above Or Equal (trigger when price rises to or above `d`) |
| validity  | `"GTT"` — Good Till Triggered (persists across sessions)                     |
| d         | Trigger value — the price threshold that activates the order                  |
| prc       | Limit price for the order that gets placed when triggered                     |

Success response:

```json
{
  "stat": "Ok",
  "al_id": "25062400000776"
}
```

| Field  | Description                                                                    |
| ------ | ------------------------------------------------------------------------------ |
| al_id  | Alert/GTT order ID — used for modification and cancellation                    |

### 11.2 Modify GTT Order — `POST /ModifyGTTOrder`

**FR-FLT-101** — Modify Existing GTT Order

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall support modifying an existing GTT order. The request includes the `al_id` of the GTT order to modify along with the updated parameters. |
| Endpoint     | `POST /ModifyGTTOrder`                                                 |
| Priority     | P1 — High                                                             |

Request body (jData): Same as PlaceGTTOrder with the addition of:

```json
{
  "al_id": "25062400000776",
  "uid": "ClientId",
  "actid": "ClientId",
  "tsym": "INFY",
  "exch": "BSE",
  "ai_t": "LTP_B_O",
  "validity": "GTT",
  "d": "1650",
  "trantype": "B",
  "prctyp": "LMT",
  "prd": "C",
  "ret": "DAY",
  "qty": "1",
  "prc": "1600.55"
}
```

### 11.3 Cancel GTT Order — `POST /CancelGTTOrder`

**FR-FLT-102** — Cancel GTT Order

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall support cancelling a pending GTT order by its alert ID. |
| Endpoint     | `POST /CancelGTTOrder`                                                 |
| Priority     | P1 — High                                                             |

Request body (jData):

```json
{
  "uid": "ClientId",
  "al_id": "25062400000776"
}
```

### 11.4 Place OCO Order — `POST /PlaceOCOOrder`

**FR-FLT-103** — Place One-Cancels-Other Order

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall support placing OCO (One-Cancels-Other) orders. An OCO order has two legs with different trigger conditions. When one leg is triggered and executed, the other leg is automatically cancelled. This is used for target + stop-loss combinations on existing positions. |
| Endpoint     | `POST /PlaceOCOOrder`                                                  |
| Use Case     | Set both target and stop-loss on an existing position                   |
| Priority     | P1 — High                                                             |

Request body (jData):

```json
{
  "uid": "ClientId",
  "ai_t": "LMT_BOS_O",
  "validity": "GTT",
  "tsym": "INFY",
  "exch": "BSE",
  "oivariable": [
    {"d": "1700", "var_name": "x"},
    {"d": "1500", "var_name": "y"}
  ],
  "place_order_params": {
    "tsym": "INFY",
    "exch": "BSE",
    "trantype": "B",
    "prctyp": "LMT",
    "prd": "C",
    "ret": "DAY",
    "actid": "ClientId",
    "uid": "ClientId",
    "ordersource": "WEB",
    "qty": "1",
    "prc": "1602.8"
  },
  "place_order_params_leg2": {
    "tsym": "INFY",
    "exch": "BSE",
    "trantype": "B",
    "prctyp": "LMT",
    "prd": "C",
    "ret": "DAY",
    "actid": "ClientId",
    "uid": "ClientId",
    "ordersource": "WEB",
    "qty": "1",
    "prc": "1602.8"
  }
}
```

| Field                   | Description                                                          |
| ----------------------- | -------------------------------------------------------------------- |
| ai_t                    | `"LMT_BOS_O"` — Limit Buy Or Sell OCO trigger type                  |
| oivariable              | Array of two trigger conditions                                       |
| oivariable[0].d         | Upper trigger value (target price) with variable name "x"             |
| oivariable[1].d         | Lower trigger value (stop-loss price) with variable name "y"          |
| place_order_params      | Order parameters for leg 1 (triggered when first condition met)       |
| place_order_params_leg2 | Order parameters for leg 2 (triggered when second condition met)      |

### 11.5 Modify OCO Order — `POST /ModifyOCOOrder`

**FR-FLT-104** — Modify Existing OCO Order

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall support modifying an existing OCO order. The request includes the `al_id` of the OCO order to modify along with updated parameters for both legs. |
| Endpoint     | `POST /ModifyOCOOrder`                                                 |
| Priority     | P1 — High                                                             |

Request body (jData): Same as PlaceOCOOrder with the addition of `"al_id": "25062400000793"`.

### 11.6 Cancel OCO Order — `POST /CancelOCOOrder`

**FR-FLT-105** — Cancel OCO Order

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall support cancelling a pending OCO order by its alert ID. Both legs are cancelled. |
| Endpoint     | `POST /CancelOCOOrder`                                                 |
| Priority     | P1 — High                                                             |

Request body (jData):

```json
{
  "uid": "ClientId",
  "al_id": "25062400000793"
}
```

### 11.7 Get Pending GTT Orders — `POST /GetPendingGTTOrder`

**FR-FLT-106** — Retrieve Pending GTT Orders

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall retrieve all pending (not yet triggered) GTT orders for the user. |
| Endpoint     | `POST /GetPendingGTTOrder`                                             |
| Use Case     | GTT order management UI, displaying active GTT orders                  |
| Priority     | P1 — High                                                             |

Request body (jData):

```json
{
  "uid": "ClientId"
}
```

### 11.8 Get Enabled GTTs — `POST /GetEnabledGTTs`

**FR-FLT-107** — Retrieve Enabled GTT Configuration

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall retrieve the GTT types and configurations enabled for the user's account. |
| Endpoint     | `POST /GetEnabledGTTs`                                                 |
| Priority     | P2 — Medium                                                           |

Request body (jData):

```json
{
  "uid": "ClientId"
}
```

---

## 12. Alerts

### 12.1 Set Alert — `POST /SetAlert`

**FR-FLT-110** — Create Price Alert

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall support creating price alerts. When the alert condition is met, the user is notified (alerts do not automatically place orders — that is GTT). |
| Endpoint     | `POST /SetAlert`                                                       |
| Priority     | P2 — Medium                                                           |

Request body (jData):

```json
{
  "uid": "ClientId",
  "tsym": "INFY-EQ",
  "exch": "NSE",
  "ai_t": "LTP_A_O",
  "validity": "DAY",
  "remarks": "Testing alert for INFY above 1600",
  "d": "1600"
}
```

| Field    | Description                                                                   |
| -------- | ----------------------------------------------------------------------------- |
| ai_t     | Alert indicator type (same values as GTT: LTP_A_O, LTP_B_O, etc.)           |
| validity | "DAY" for intraday alerts, "GTT" for persistent alerts                        |
| remarks  | User-defined description/notes for the alert                                  |
| d        | Trigger value — price threshold                                               |

### 12.2 Modify Alert — `POST /ModifyAlert`

**FR-FLT-111** — Modify Existing Alert

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall support modifying an existing alert by its alert ID. |
| Endpoint     | `POST /ModifyAlert`                                                    |
| Priority     | P2 — Medium                                                           |

Request body (jData): Same as SetAlert with the addition of `"al_id": "{alert_id}"`.

### 12.3 Cancel Alert — `POST /CancelAlert`

**FR-FLT-112** — Cancel Alert

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall support cancelling an active alert by its alert ID. |
| Endpoint     | `POST /CancelAlert`                                                    |
| Priority     | P2 — Medium                                                           |

Request body (jData):

```json
{
  "uid": "ClientId",
  "al_id": "{alert_id}"
}
```

### 12.4 Get Pending Alerts — `POST /GetPendingAlert`

**FR-FLT-113** — Retrieve Pending Alerts

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall retrieve all pending (active, not yet triggered) alerts for the user. |
| Endpoint     | `POST /GetPendingAlert`                                                |
| Priority     | P2 — Medium                                                           |

Request body (jData):

```json
{
  "uid": "ClientId"
}
```

### 12.5 Get Enabled Alert Types — `POST /GetEnabledAlertTypes`

**FR-FLT-114** — Retrieve Available Alert Types

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall retrieve the alert types enabled for the user's account. |
| Endpoint     | `POST /GetEnabledAlertTypes`                                           |
| Priority     | P3 — Low                                                              |

Request body (jData):

```json
{
  "uid": "ClientId"
}
```

### 12.6 Get Unsettled Trading Date — `POST /GetUnStledTradingDate`

**FR-FLT-115** — Retrieve Unsettled Trading Dates

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall retrieve unsettled trading dates. This is used for settlement-related calculations and T+1/T+2 processing. |
| Endpoint     | `POST /GetUnStledTradingDate`                                          |
| Priority     | P3 — Low                                                              |

Request body (jData):

```json
{
  "uid": "ClientId"
}
```

---

## 13. Funds Management

### 13.1 Get Max Payout Amount — `POST /GetMaxPayoutAmount`

**FR-FLT-120** — Retrieve Maximum Withdrawable Amount

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall retrieve the maximum amount that can be withdrawn (paid out) from the trading account. |
| Endpoint     | `POST /GetMaxPayoutAmount`                                             |
| Priority     | P2 — Medium                                                           |

Request body (jData):

```json
{
  "uid": "ClientId",
  "actid": "ClientId"
}
```

### 13.2 Funds Payout Request — `POST /FundsPayOutReq`

**FR-FLT-121** — Request Fund Withdrawal

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall support submitting fund withdrawal (payout) requests. The user specifies the amount and optional remarks. |
| Endpoint     | `POST /FundsPayOutReq`                                                 |
| Security     | Requires user confirmation before submission                           |
| Priority     | P2 — Medium                                                           |

Request body (jData):

```json
{
  "uid": "ClientId",
  "actid": "ClientId",
  "payout": "10",
  "remarks": ""
}
```

| Field   | Description                                                                   |
| ------- | ----------------------------------------------------------------------------- |
| payout  | Amount to withdraw as string (e.g., "10" for Rs. 10, "5000" for Rs. 5000)   |
| remarks | Optional remarks for the withdrawal request                                   |

### 13.3 Get Payin Report — `POST /GetPayinReport`

**FR-FLT-122** — Retrieve Fund Deposit History

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall retrieve the history of fund deposits (payins) for a date range. |
| Endpoint     | `POST /GetPayinReport`                                                 |
| Priority     | P3 — Low                                                              |

Request body (jData):

```json
{
  "actid": "ClientId",
  "from_date": "01-01-2024",
  "to_date": "30-06-2024"
}
```

### 13.4 Get Payout Report — `POST /GetPayoutReport`

**FR-FLT-123** — Retrieve Fund Withdrawal History

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall retrieve the history of fund withdrawals (payouts) for a date range. |
| Endpoint     | `POST /GetPayoutReport`                                                |
| Priority     | P3 — Low                                                              |

Request body (jData):

```json
{
  "actid": "ClientId",
  "from_date": "01-01-2024",
  "to_date": "30-06-2024"
}
```

### 13.5 Cancel Payout — `POST /CancelPayout`

**FR-FLT-124** — Cancel Pending Withdrawal

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall support cancelling a pending payout (withdrawal) request that has not yet been processed. |
| Endpoint     | `POST /CancelPayout`                                                   |
| Priority     | P3 — Low                                                              |

Request body (jData):

```json
{
  "actid": "ClientId",
  "uid": "ClientId",
  "trans_ref_num": "",
  "brkname": ""
}
```

| Field         | Description                                                               |
| ------------- | ------------------------------------------------------------------------- |
| trans_ref_num | Transaction reference number of the payout to cancel                       |
| brkname       | Broker name identifier                                                     |

---

## 14. User Details

### 14.1 User Details — `POST /UserDetails`

**FR-FLT-130** — Retrieve User Account Information

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall retrieve user account details including name, email, exchange access permissions, and available product types. This endpoint also serves as a health check for token validity (see FR-FLT-012). |
| Endpoint     | `POST /UserDetails`                                                    |
| Dual Purpose | (1) Retrieve user info, (2) Validate session token health              |
| Priority     | P0 — Critical                                                         |

Request body (jData):

```json
{
  "uid": "ClientId"
}
```

Key response fields:

| Field        | Description                                                              |
| ------------ | ------------------------------------------------------------------------ |
| uname        | User's full name                                                          |
| email        | User's registered email                                                   |
| actid        | Account ID                                                                |
| exarr        | Array of exchanges the user has access to (e.g., ["NSE", "NFO", "BSE"]) |
| orarr        | Array of order types available                                            |
| prarr        | Array of product types available (e.g., ["C", "I", "B", "H"])           |
| brnchid      | Branch ID                                                                 |
| brkname      | Broker name                                                               |

---

## 15. Error Handling

**FR-FLT-140** — Response Status Check

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | Every Flattrade API response shall be checked for the `stat` field. The value `"Ok"` indicates success. The value `"Not_Ok"` indicates failure. Any other value or a missing `stat` field shall be treated as an error. |
| Priority     | P0 — Critical                                                         |

**FR-FLT-141** — Error Message Extraction

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | When `stat` is `"Not_Ok"`, the error message shall be extracted from the `emsg` field. This message shall be: (1) Logged to the application log with full request context, (2) Displayed to the user in a user-friendly format, (3) Mapped to internal error codes where applicable. |
| Priority     | P0 — Critical                                                         |

**FR-FLT-142** — Common Error Scenarios

| Error Message                  | Internal Code     | User Action                                          | Auto-Recovery       |
| ------------------------------ | ----------------- | ---------------------------------------------------- | -------------------- |
| "Session Expired"              | `AUTH_EXPIRED`    | Redirect to re-authentication flow                   | Prompt re-login      |
| "Invalid Session"              | `AUTH_INVALID`    | Redirect to re-authentication flow                   | Prompt re-login      |
| "Insufficient Funds"           | `MARGIN_LOW`      | Display margin shortfall, suggest reducing quantity   | No                   |
| "Invalid Symbol"               | `SYMBOL_INVALID`  | Prompt user to verify symbol                         | No                   |
| "Order rejected by exchange"   | `EXCHANGE_REJECT` | Display exchange rejection reason                    | No                   |
| "Market is closed"             | `MARKET_CLOSED`   | Inform user, suggest AMO if applicable               | No                   |
| "Quantity exceeds freeze limit" | `QTY_FREEZE`     | Inform user of max allowed quantity, suggest splitting | No                 |
| "Price out of range"           | `PRICE_RANGE`     | Inform user of valid price range                     | No                   |
| Network timeout                | `NETWORK_TIMEOUT` | Retry automatically per FR-FLT-143                   | Yes (3 retries)      |
| HTTP 5xx                       | `SERVER_ERROR`    | Retry automatically per FR-FLT-143                   | Yes (3 retries)      |
| Connection refused             | `CONN_REFUSED`    | Retry automatically, then alert user                 | Yes (3 retries)      |

**FR-FLT-143** — Retry Logic

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall implement differentiated retry logic based on error type. |
| Priority     | P0 — Critical                                                         |

| Error Category    | Retry | Max Retries | Backoff Strategy              | Notes                           |
| ----------------- | ----- | ----------- | ----------------------------- | ------------------------------- |
| Network errors    | Yes   | 3           | Exponential: 1s, 2s, 4s      | Timeout, connection reset, DNS  |
| HTTP 5xx          | Yes   | 3           | Exponential: 1s, 2s, 4s      | Server-side errors              |
| HTTP 429          | Yes   | 3           | Respect Retry-After header    | Rate limiting                   |
| Session expired   | No    | 0           | N/A                           | Requires re-authentication      |
| Insufficient funds| No    | 0           | N/A                           | Business logic error            |
| Invalid symbol    | No    | 0           | N/A                           | Business logic error            |
| Exchange rejected | No    | 0           | N/A                           | Exchange-level rejection        |
| Price out of range| No    | 0           | N/A                           | Business logic error            |

**FR-FLT-144** — Audit Logging

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | Every Flattrade API request and response shall be logged for audit trail purposes. |
| Priority     | P0 — Critical                                                         |

Log entry structure:

| Field            | Description                                                           |
| ---------------- | --------------------------------------------------------------------- |
| timestamp        | ISO 8601 timestamp of the request                                      |
| request_id       | Unique UUID for the request                                            |
| endpoint         | API endpoint called (e.g., "/PlaceOrder")                             |
| method           | HTTP method (always "POST")                                           |
| request_body     | Full jData payload (with sensitive fields masked)                      |
| response_status  | HTTP status code                                                       |
| response_body    | Full response body                                                     |
| stat             | Flattrade stat field value ("Ok" or "Not_Ok")                         |
| emsg             | Error message (if any)                                                 |
| latency_ms       | Round-trip time in milliseconds                                        |
| user_id          | Internal user ID                                                       |
| client_id        | Flattrade client ID                                                    |

Sensitive field masking:

| Field  | Masking Rule                                                               |
| ------ | -------------------------------------------------------------------------- |
| jKey   | Show first 4 and last 4 characters only: `"abcd****wxyz"`                 |
| uid    | No masking (needed for debugging)                                          |
| actid  | No masking (needed for debugging)                                          |

---

## 16. Internal Field Mapping

**FR-FLT-150** — Flattrade-to-Internal Model Mapping

The application maintains an internal order model that is broker-agnostic. The following table maps Flattrade PiConnect API fields to the internal order model:

### 16.1 Order Fields — Outbound (Internal to Flattrade)

| Internal Field            | Flattrade Field | Transformation                                          |
| ------------------------- | --------------- | ------------------------------------------------------- |
| settings.client_id        | uid             | Direct mapping from user settings                        |
| settings.client_id        | actid           | Same as uid (for individual accounts)                    |
| order.exchange            | exch            | Direct mapping: "NSE", "NFO", "BSE", "MCX"             |
| order.tradingsymbol       | tsym            | Convert to Flattrade symbol format (exchange-specific)   |
| order.quantity            | qty             | Convert integer to string                                |
| order.price               | prc             | Convert float to string; use "0" for MKT orders         |
| order.order_type          | prctyp          | Map: "MARKET"→"MKT", "LIMIT"→"LMT", "SL-LIMIT"→"SL-LMT", "SL-MARKET"→"SL-MKT" |
| order.side                | trantype        | Map: "BUY"→"B", "SELL"→"S"                              |
| order.product             | prd             | Map: "CNC"→"C", "MIS"→"I", "BO"→"B", "CO"→"H"         |
| order.validity            | ret             | Map: "DAY"→"DAY", "IOC"→"IOC"                           |
| (constant)                | ordersource     | Always "API"                                             |
| order.disclosed_quantity  | dscqty          | Convert integer to string; default "0"                   |
| order.trigger_price       | trgprc          | Convert float to string; include only for SL orders      |
| order.stoploss_distance   | blprc           | Convert float to string; for BO/CO orders only           |
| order.target_distance     | bpprc           | Convert float to string; for BO orders only              |
| order.trailing_stoploss   | trailprc        | Convert float to string; for BO orders only              |
| order.market_protection   | mkt_protection  | Convert integer to string; for MKT/SL-MKT only          |
| order.is_amo              | amo             | If true, include "Yes"; otherwise omit field             |

### 16.2 Order Fields — Inbound (Flattrade to Internal)

| Flattrade Field | Internal Field            | Transformation                                          |
| --------------- | ------------------------- | ------------------------------------------------------- |
| norenordno      | order.broker_order_id     | Direct mapping — unique order identifier from Flattrade  |
| stat            | order.api_status          | "Ok" or "Not_Ok"                                         |
| emsg            | order.api_error_message   | Error message text                                       |
| status          | order.status              | Map: "OPEN"→"PENDING", "COMPLETE"→"FILLED", "CANCELLED"→"CANCELLED", "REJECTED"→"REJECTED", "TRIGGER_PENDING"→"TRIGGER_PENDING" |
| fillshares      | order.filled_quantity     | Convert string to integer                                |
| avgprc          | order.average_price       | Convert string to float                                  |
| rejreason       | order.rejection_reason    | Direct mapping                                           |
| norentm         | order.order_timestamp     | Parse "HH:mm:ss DD-MM-YYYY" to ISO 8601                 |
| ordenttm        | order.order_unix_timestamp| Convert string to integer                                |
| exch            | order.exchange            | Direct mapping                                           |
| tsym            | order.tradingsymbol       | Convert from Flattrade format to internal format         |
| qty             | order.quantity            | Convert string to integer                                |
| prc             | order.price               | Convert string to float                                  |
| trgprc          | order.trigger_price       | Convert string to float                                  |
| trantype        | order.side                | Map: "B"→"BUY", "S"→"SELL"                              |
| prd             | order.product             | Map: "C"→"CNC", "I"→"MIS", "B"→"BO", "H"→"CO"         |
| prctyp          | order.order_type          | Map: "MKT"→"MARKET", "LMT"→"LIMIT", "SL-LMT"→"SL-LIMIT", "SL-MKT"→"SL-MARKET" |

### 16.3 Position Fields — Inbound

| Flattrade Field  | Internal Field                  | Transformation                  |
| ---------------- | ------------------------------- | ------------------------------- |
| exch             | position.exchange               | Direct mapping                  |
| tsym             | position.tradingsymbol          | Convert format                  |
| netqty           | position.net_quantity           | String to integer               |
| netavgprc        | position.net_average_price      | String to float                 |
| daybuyqty        | position.day_buy_quantity       | String to integer               |
| daysellqty       | position.day_sell_quantity      | String to integer               |
| daybuyavgprc     | position.day_buy_avg_price      | String to float                 |
| daysellavgprc    | position.day_sell_avg_price     | String to float                 |
| rpnl             | position.realized_pnl           | String to float                 |
| urmtom           | position.unrealized_pnl         | String to float                 |
| prd              | position.product                | Map product codes               |
| lp               | position.last_price             | String to float                 |

### 16.4 Holdings Fields — Inbound

| Flattrade Field | Internal Field               | Transformation                    |
| --------------- | ---------------------------- | --------------------------------- |
| exch_tsym       | holding.exchange_symbol      | Split on ":" for exchange/symbol  |
| holdqty         | holding.quantity             | String to integer                 |
| btstqty         | holding.btst_quantity        | String to integer                 |
| usedqty         | holding.used_quantity        | String to integer                 |
| upldprc         | holding.average_price        | String to float                   |
| t1qty           | holding.t1_quantity          | String to integer                 |

---

## 17. Rate Limiting and Throttling

**FR-FLT-160** — API Rate Limiting

| Attribute    | Detail                                                                |
| ------------ | --------------------------------------------------------------------- |
| Requirement  | The system shall implement client-side rate limiting to prevent exceeding Flattrade's API limits and to ensure fair usage. |
| Priority     | P1 — High                                                             |

| Endpoint Category     | Max Requests/Second | Max Requests/Minute | Notes                          |
| --------------------- | ------------------- | ------------------- | ------------------------------ |
| PlaceOrder            | 10                  | 200                 | Throttle order placement       |
| ModifyOrder           | 10                  | 200                 | Same as PlaceOrder             |
| CancelOrder           | 10                  | 200                 | Same as PlaceOrder             |
| OrderBook             | 5                   | 60                  | Polling endpoint               |
| TradeBook             | 5                   | 60                  | Polling endpoint               |
| PositionBook          | 5                   | 60                  | Polling endpoint               |
| Holdings              | 2                   | 20                  | Low frequency                  |
| Limits                | 5                   | 60                  | After orders and periodic      |
| SearchScrip           | 10                  | 120                 | Autocomplete — frequent calls  |
| GetQuotes             | 10                  | 120                 | Snapshot requests              |
| All other endpoints   | 5                   | 60                  | Default limit                  |

Implementation:

- Use a token bucket or sliding window algorithm per endpoint category
- Queue excess requests and process them when capacity is available
- Log rate-limit throttle events for monitoring

---

## 18. Logging and Audit

**FR-FLT-170** — Comprehensive Logging Requirements

All Flattrade API interactions shall produce structured log entries. Logs serve three purposes: (1) debugging, (2) regulatory audit trail, (3) performance monitoring.

### 18.1 Log Levels

| Level | Usage                                                                        |
| ----- | ---------------------------------------------------------------------------- |
| DEBUG | Full request/response bodies (development/staging only)                       |
| INFO  | Successful API calls with key identifiers (order number, endpoint, latency)  |
| WARN  | Retriable errors (network timeouts, 5xx), rate limiting events               |
| ERROR | Non-retriable errors (rejected orders, invalid tokens, business errors)      |

### 18.2 Log Retention

| Environment | Retention  | Storage                                                    |
| ----------- | ---------- | ---------------------------------------------------------- |
| Production  | 90 days    | Structured log storage (e.g., ELK, CloudWatch)             |
| Staging     | 30 days    | Same as production                                          |
| Development | 7 days     | Local file or console                                       |

### 18.3 Order Audit Trail

Every order lifecycle event shall be captured in the `order_audit_log` table:

| Field             | Description                                                          |
| ----------------- | -------------------------------------------------------------------- |
| audit_id          | Auto-increment primary key                                            |
| order_id          | Internal order ID                                                     |
| broker_order_id   | Flattrade `norenordno`                                                |
| action            | "PLACE", "MODIFY", "CANCEL", "EXIT_SNO"                             |
| request_payload   | Full jData sent (masked)                                              |
| response_payload  | Full response received                                                |
| stat              | "Ok" or "Not_Ok"                                                      |
| emsg              | Error message if any                                                  |
| latency_ms        | Round-trip latency                                                    |
| created_at        | Timestamp                                                             |

---

## 19. Requirement Traceability Matrix

| Req ID       | Category          | Endpoint            | Priority | Description                              |
| ------------ | ----------------- | ------------------- | -------- | ---------------------------------------- |
| FR-FLT-001   | Auth              | Browser redirect    | P0       | Open authorization URL                   |
| FR-FLT-002   | Auth              | Browser             | P0       | User enters credentials                  |
| FR-FLT-003   | Auth              | Redirect callback   | P0       | Handle redirect with code                |
| FR-FLT-004   | Auth              | Redirect callback   | P0       | Capture request code                     |
| FR-FLT-005   | Auth              | /trade/apitoken     | P0       | Token exchange POST                      |
| FR-FLT-006   | Auth              | /trade/apitoken     | P0       | SHA-256 hash computation                 |
| FR-FLT-007   | Auth              | /trade/apitoken     | P0       | Receive session token                    |
| FR-FLT-008   | Auth              | N/A                 | P0       | Daily token expiry 5-6 AM IST           |
| FR-FLT-009   | Token Mgmt        | N/A                 | P0       | Encrypted token storage                  |
| FR-FLT-010   | Token Mgmt        | N/A                 | P0       | Daily re-authentication                  |
| FR-FLT-011   | Token Mgmt        | N/A                 | P1       | Login status in UI header                |
| FR-FLT-012   | Token Mgmt        | /UserDetails        | P1       | Pre-call token validity check            |
| FR-FLT-015   | Request Format    | All                 | P0       | POST method and URL format               |
| FR-FLT-016   | Request Format    | All                 | P0       | jData + jKey body encoding               |
| FR-FLT-017   | Request Format    | All                 | P0       | Content-Type: text/plain                 |
| FR-FLT-018   | Response Format   | All                 | P0       | stat / emsg response structure           |
| FR-FLT-019   | Response Format   | All                 | P0       | Response parsing rules                   |
| FR-FLT-020   | Order Placement   | /PlaceOrder         | P0       | Market Order                             |
| FR-FLT-021   | Order Placement   | /PlaceOrder         | P0       | Limit Order                              |
| FR-FLT-022   | Order Placement   | /PlaceOrder         | P0       | Stop-Loss Limit Order                    |
| FR-FLT-023   | Order Placement   | /PlaceOrder         | P0       | Stop-Loss Market Order                   |
| FR-FLT-024   | Order Placement   | /PlaceOrder         | P1       | Cover Order — LMT                        |
| FR-FLT-025   | Order Placement   | /PlaceOrder         | P1       | Cover Order — MKT                        |
| FR-FLT-026   | Order Placement   | /PlaceOrder         | P1       | Cover Order — SL-LMT                     |
| FR-FLT-027   | Order Placement   | /PlaceOrder         | P1       | Bracket Order — LMT                      |
| FR-FLT-028   | Order Placement   | /PlaceOrder         | P1       | Bracket Order — MKT                      |
| FR-FLT-029   | Order Placement   | /PlaceOrder         | P1       | Bracket Order — SL-LMT                   |
| FR-FLT-030   | Order Placement   | /PlaceOrder         | P0       | Complete field reference                 |
| FR-FLT-031   | Order Placement   | /PlaceOrder         | P0       | Exchange codes reference                 |
| FR-FLT-032   | Order Placement   | /PlaceOrder         | P0       | Symbol format reference                  |
| FR-FLT-033   | Order Placement   | /PlaceOrder         | P0       | Product type reference                   |
| FR-FLT-035   | Order Mgmt        | /ModifyOrder        | P0       | Modify pending order                     |
| FR-FLT-036   | Order Mgmt        | /CancelOrder        | P0       | Cancel pending order                     |
| FR-FLT-040   | Order Mgmt        | /ExitSNOOrder       | P1       | Exit CO/BO order                         |
| FR-FLT-050   | Order Book        | /OrderBook          | P0       | Retrieve order book                      |
| FR-FLT-051   | Order Book        | /MultiLegOrderBook  | P2       | Retrieve multi-leg orders                |
| FR-FLT-052   | Order Book        | /SingleOrdHist      | P1       | Single order history                     |
| FR-FLT-053   | Trade Book        | /TradeBook          | P0       | Retrieve trade book                      |
| FR-FLT-054   | Position Book     | /PositionBook       | P0       | Retrieve positions                       |
| FR-FLT-060   | Holdings          | /Holdings           | P1       | Retrieve holdings                        |
| FR-FLT-061   | Limits            | /Limits             | P0       | Retrieve account limits                  |
| FR-FLT-070   | Margin            | /GetOrderMargin     | P1       | Pre-trade margin check                   |
| FR-FLT-071   | Margin            | /GetBasketMargin    | P2       | Basket margin calculation                |
| FR-FLT-072   | Margin            | /SpanCalc           | P2       | SPAN margin calculator                   |
| FR-FLT-080   | Search            | /SearchScrip        | P0       | Instrument search                        |
| FR-FLT-081   | Quotes            | /GetQuotes          | P1       | Current price snapshot                   |
| FR-FLT-090   | Market Info       | /GetIndexList       | P2       | Index list                               |
| FR-FLT-091   | Market Info       | /TopListName        | P3       | Top list categories                      |
| FR-FLT-092   | Market Info       | /TopList            | P3       | Top list data                            |
| FR-FLT-093   | Market Info       | /TPSeries           | P3       | Intraday candle data                     |
| FR-FLT-094   | Market Info       | /EODChartData       | P3       | EOD candle data                          |
| FR-FLT-095   | Market Info       | /GetOptionGreek     | P2       | Option Greeks calculation                |
| FR-FLT-096   | Market Info       | /ExchMsg            | P3       | Exchange messages                        |
| FR-FLT-097   | Market Info       | /GetBrokerMsg       | P3       | Broker messages                          |
| FR-FLT-100   | GTT               | /PlaceGTTOrder      | P1       | Place GTT order                          |
| FR-FLT-101   | GTT               | /ModifyGTTOrder     | P1       | Modify GTT order                         |
| FR-FLT-102   | GTT               | /CancelGTTOrder     | P1       | Cancel GTT order                         |
| FR-FLT-103   | OCO               | /PlaceOCOOrder      | P1       | Place OCO order                          |
| FR-FLT-104   | OCO               | /ModifyOCOOrder     | P1       | Modify OCO order                         |
| FR-FLT-105   | OCO               | /CancelOCOOrder     | P1       | Cancel OCO order                         |
| FR-FLT-106   | GTT               | /GetPendingGTTOrder | P1       | Get pending GTT orders                   |
| FR-FLT-107   | GTT               | /GetEnabledGTTs     | P2       | Get enabled GTT types                    |
| FR-FLT-110   | Alerts            | /SetAlert           | P2       | Create alert                             |
| FR-FLT-111   | Alerts            | /ModifyAlert        | P2       | Modify alert                             |
| FR-FLT-112   | Alerts            | /CancelAlert        | P2       | Cancel alert                             |
| FR-FLT-113   | Alerts            | /GetPendingAlert    | P2       | Get pending alerts                       |
| FR-FLT-114   | Alerts            | /GetEnabledAlertTypes| P3      | Get enabled alert types                  |
| FR-FLT-115   | Alerts            | /GetUnStledTradingDate| P3     | Get unsettled trading dates              |
| FR-FLT-120   | Funds             | /GetMaxPayoutAmount | P2       | Max withdrawable amount                  |
| FR-FLT-121   | Funds             | /FundsPayOutReq     | P2       | Fund withdrawal request                  |
| FR-FLT-122   | Funds             | /GetPayinReport     | P3       | Payin history                            |
| FR-FLT-123   | Funds             | /GetPayoutReport    | P3       | Payout history                           |
| FR-FLT-124   | Funds             | /CancelPayout       | P3       | Cancel payout                            |
| FR-FLT-130   | User              | /UserDetails        | P0       | User account information                 |
| FR-FLT-140   | Error Handling    | All                 | P0       | Response status check                    |
| FR-FLT-141   | Error Handling    | All                 | P0       | Error message extraction                 |
| FR-FLT-142   | Error Handling    | All                 | P0       | Common error scenarios                   |
| FR-FLT-143   | Error Handling    | All                 | P0       | Retry logic                              |
| FR-FLT-144   | Logging           | All                 | P0       | Audit trail logging                      |
| FR-FLT-150   | Field Mapping     | All                 | P0       | Internal model mapping                   |
| FR-FLT-160   | Rate Limiting     | All                 | P1       | Client-side rate limiting                |
| FR-FLT-170   | Logging           | All                 | P1       | Comprehensive logging                    |

---

## Appendix A: Postman Collection Variables

The following variables are referenced throughout the Postman collection and should be configured in the application environment:

| Variable   | Value / Source                                       | Description                     |
| ---------- | ---------------------------------------------------- | ------------------------------- |
| BaseUrl    | `https://piconnect.flattrade.in/PiConnectAPI`        | API base URL                    |
| ClientId   | `FZ00066` (test) / from user settings (production)   | Flattrade User/Client ID        |
| jKey       | From token exchange response                          | Session token                   |

## Appendix B: Endpoint Summary

Quick reference of all endpoints:

| # | Endpoint                | Category       | Description                    |
| - | ----------------------- | -------------- | ------------------------------ |
| 1 | POST /PlaceOrder        | Orders         | Place new order                |
| 2 | POST /ModifyOrder       | Orders         | Modify pending order           |
| 3 | POST /CancelOrder       | Orders         | Cancel pending order           |
| 4 | POST /ExitSNOOrder      | Orders         | Exit CO/BO order               |
| 5 | POST /OrderBook         | Book           | All orders for the day         |
| 6 | POST /MultiLegOrderBook | Book           | Multi-leg orders               |
| 7 | POST /SingleOrdHist     | Book           | Single order history           |
| 8 | POST /TradeBook         | Book           | Executed trades                |
| 9 | POST /PositionBook      | Book           | Current positions              |
| 10| POST /Holdings          | Portfolio      | Delivery holdings              |
| 11| POST /Limits            | Portfolio      | Margins and limits             |
| 12| POST /GetOrderMargin    | Margin         | Pre-trade margin check         |
| 13| POST /GetBasketMargin   | Margin         | Basket margin                  |
| 14| POST /SpanCalc          | Margin         | SPAN margin calculator         |
| 15| POST /SearchScrip       | Market         | Instrument search              |
| 16| POST /GetQuotes         | Market         | Price snapshot                 |
| 17| POST /GetIndexList      | Market         | Index list                     |
| 18| POST /TopListName       | Market         | Top list categories            |
| 19| POST /TopList           | Market         | Top list data                  |
| 20| POST /TPSeries          | Market         | Intraday candles               |
| 21| POST /EODChartData      | Market         | EOD candles                    |
| 22| POST /GetOptionGreek    | Market         | Option Greeks                  |
| 23| POST /ExchMsg           | Market         | Exchange messages              |
| 24| POST /GetBrokerMsg      | Market         | Broker messages                |
| 25| POST /PlaceGTTOrder     | GTT/OCO        | Place GTT order                |
| 26| POST /ModifyGTTOrder    | GTT/OCO        | Modify GTT order               |
| 27| POST /CancelGTTOrder    | GTT/OCO        | Cancel GTT order               |
| 28| POST /PlaceOCOOrder     | GTT/OCO        | Place OCO order                |
| 29| POST /ModifyOCOOrder    | GTT/OCO        | Modify OCO order               |
| 30| POST /CancelOCOOrder    | GTT/OCO        | Cancel OCO order               |
| 31| POST /GetPendingGTTOrder| GTT/OCO        | Pending GTT orders             |
| 32| POST /GetEnabledGTTs    | GTT/OCO        | Enabled GTT types              |
| 33| POST /SetAlert          | Alerts         | Create alert                   |
| 34| POST /ModifyAlert       | Alerts         | Modify alert                   |
| 35| POST /CancelAlert       | Alerts         | Cancel alert                   |
| 36| POST /GetPendingAlert   | Alerts         | Pending alerts                 |
| 37| POST /GetEnabledAlertTypes| Alerts       | Enabled alert types            |
| 38| POST /GetUnStledTradingDate| Settlement  | Unsettled dates                |
| 39| POST /GetMaxPayoutAmount| Funds          | Max withdrawable amount        |
| 40| POST /FundsPayOutReq    | Funds          | Withdrawal request             |
| 41| POST /GetPayinReport    | Funds          | Deposit history                |
| 42| POST /GetPayoutReport   | Funds          | Withdrawal history             |
| 43| POST /CancelPayout      | Funds          | Cancel withdrawal              |
| 44| POST /UserDetails       | User           | Account information            |
