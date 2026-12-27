# Trade Journal

A personal trading journal with a calendar dashboard, trade review, strategy tracking, reports, screenshot notes and manual candle replay. This independent implementation uses the public TradeZella workflows as a reference. All sample trades and candles are synthetic.

## Broker integrations · v1.1

This release prioritizes USD stocks/ETFs and standard equity options on Robinhood and IBKR. It supports IBKR futures where the Flex contract multiplier is provided, but the example tests focus on stocks and options. Imports are strictly read-only: nothing places, modifies or cancels orders.

### Upgrade an existing Pi deployment

1. Export a full JSON backup from Settings and keep it outside the Pi.
2. Extract this release into the **same** Compose folder as your earlier release. Keep your existing private `.env` and Compose project name; do not replace the database volume.
3. Run `docker compose up -d --build` from that folder. Existing manual accounts and trades remain available.
4. Open Settings → Broker connections, or Import → Robinhood CSV / IBKR Flex CSV.

### Interactive Brokers: one-time Flex setup

Use the official [Flex Web Service documentation](https://www.interactivebrokers.com/docs/web-api/flex-web-service/introduction) and [Trades field reference](https://ibkrguides.com/reportingreference/reportguide/tradesfq.htm).

In IBKR Client Portal:

1. Go to Performance & Reports → Flex Queries. Create an **Activity Flex Query**, selecting only the **Trades** section and **Executions** level of detail.
2. Choose CSV (comma separated), one header row, no totals, no section prefixes. Include account ID, currency, asset category, symbol, contract ID (Conid), execution date/time with seconds, buy/sell, quantity, trade price, multiplier, IB commission, commission currency, IB execution ID (or unique trade ID), open/close indicator, and level of detail. Include original trade ID if available for correction detection. See [synthetic example](examples/ibkr-flex.csv) for accepted headers. Date/time may be YYYYMMDD;HHMMSS or ISO-like with seconds.
3. For initial history, select a date range that includes all opening executions, starting with no positions in the imported contracts. Export the CSV and import in the journal. Select a rolling report period (e.g. last 30 days) for automatic syncing afterwards. If offline longer than the report period, import missing days before resuming.
4. Enable Flex Web Service and copy the reporting token and query ID into your Pi's existing private `.env` using a text editor:

```dotenv
IBKR_FLEX_TOKEN=YOUR_TOKEN
IBKR_FLEX_QUERY_ID=YOUR_QUERY_ID
IBKR_AUTO_SYNC=false
IBKR_FIRST_REPORT_STARTS_FLAT=false
```

Use real numeric values, not the placeholders. Do not send your token to anyone or commit it to GitHub. The server reads it from its private environment and makes outbound HTTPS requests only to IBKR's Flex service. The browser never receives the token. Docker administrators can inspect container environment variables, so protect server access. Tokens can expire; renew in Client Portal as needed.

If the *first* rolling report genuinely starts flat, you may explicitly set `IBKR_FIRST_REPORT_STARTS_FLAT=true` instead of importing a historical file first. Otherwise leave it false. This guard applies to each new IBKR account.

5. Rebuild/restart with `docker compose up -d --build`. Go to Settings → IBKR sync. Click Sync now, wait and click Refresh status. After success, click Reload journal and choose the new IBKR account in the account selector. Review against your broker's statement before enabling scheduled sync.
6. Set `IBKR_AUTO_SYNC=true` and run `docker compose up -d --build` again to enable automatic collection. The server checks eligibility hourly and attempts synchronization approximately every 24 hours. It does not stream live trades. Flex report availability depends on IBKR's reporting cycle. A failed attempt is visible in sync status; you can retry manually after one minute.

US stock and standard option contracts are grouped using contract IDs and executions with stable IDs. Partial exits remain part of the open trade until it is flat. The journal calculates P&L using moving average cost and fees, not tax-lot FIFO or broker tax statements. Only USD is supported, no currency conversion. Combined open/close rows, corrections and unsupported assets are rejected rather than guessed. For rebates or complex fee corrections reconcile manually. Multi-leg options are separate contracts/legs, not automatically grouped into spreads.

### Robinhood: account activity CSV

Use [Robinhood's official report export](https://robinhood.com/us/en/support/articles/finding-your-reports-and-statements/). Generate an Account activity report in Reports and statements, download CSV, and use Settings → Robinhood CSV. The parser supports one Robinhood brokerage account, stock buys/sells and standard 100-share options (BTO/STO/BTC/STC), plus zero-price expirations with identifiable contracts and quantities. It calculates fees from execution cash amounts. It rejects assignment, exercise, splits, unknown activity and inconsistent cash amounts for reconciliation; remove only clearly non-position-affecting unsupported rows after checking them. Known cash-only entries are reported as skipped. A report containing unsupported events is not partially saved. Robinhood futures and crypto are not included in its brokerage activity CSV.

Select newest-first or oldest-first to match your export's actual row order. Export full completed days from the earliest opening positions onward. When adding reports, only already known executions may overlap past dates; new rows must have later activity dates. Robinhood CSV has no unique execution ID or exact fill timestamp: matching uses execution fields and identical-row occurrence counts, so incomplete/edited reports may require manual reconciliation. Same-day ordering and intraday metrics cannot be verified from date-only reports. Time-of-day/hold-time reports show unknown for these records. For original chronological ordering, refer to the broker history. Do not mix separate Robinhood accounts in one ledger. Unsupported exports and footer formats may need a cleaned copy; see [synthetic example](examples/robinhood-activity.csv).

Robinhood **automatic synchronization is not implemented**. Robinhood's public crypto API is not a stocks/options API. An authorized data connection with stock and option execution access would be needed; this version does not use unofficial login automation or store your Robinhood password.

### Data and verification

Broker accounts are created separately from your manual accounts. Do not re-import the same fills using the generic importer. Broker-managed execution fields are locked in the editor; strategy, notes, targets, reviews and screenshots can still be edited. Ledger rebuilding retains annotations where trade boundaries remain unchanged. If a backfill/correction would change an existing boundary the import is blocked, so reconcile against a backup before changing historical records. Full JSON backup includes the broker execution ledger, but not private Flex credentials or sync logs. The 32 MB shared workspace limit still applies.

Run `node scripts/test-brokers.mjs` and `node scripts/test-server.mjs` on Node 24. Synthetic tests cover fee calculations, partial stock exits, option transactions, expiration, duplicates, preserved notes, mock Flex polling and persistence. Real broker responses, browser UI and Docker on physical Pi require verification. No broker account was connected during development.

## Raspberry Pi / Docker (shared journal)

Use a single source tree on 64-bit Raspberry Pi OS (ARM64), Apple Silicon or an x86-64 Linux Docker host. No Pi-specific source or Node installation is needed. The Docker build uses Node 24 and its built-in SQLite module. A 32-bit ARMv7 build is not verified; use 64-bit Raspberry Pi OS where possible.

On your Pi, check the architecture and Docker Compose installation:

```sh
uname -m
getconf LONG_BIT
docker info --format '{{.Architecture}}'
docker compose version
hostname -I
```

Expected architecture is `aarch64` (64-bit); use the actual LAN IP from the last command. If the existing Pi is 32-bit, do not reinstall or change Homebridge just for this app until you have backed up that installation.

1. Transfer this ZIP to the Pi and unzip it into a dedicated folder, separate from Homebridge. Enter the folder containing `compose.yaml`.
2. Create your private config:

   ```sh
   cp .env.example .env
   chmod 600 .env
   openssl rand -hex 24
   nano .env
   ```

   Set `JOURNAL_PASSWORD` to the generated value (keep this private). Set `JOURNAL_BIND_IP` to the Pi's current LAN IP (for example, 192.168.50.111). The default is loopback only. Leave `JOURNAL_PORT=4173` unless it is occupied.
3. Build and launch:

   ```sh
   docker compose up -d --build
   docker compose ps
   docker compose logs --tail=30 journal
   ```

4. Visit `http://192.168.50.111:4173` (substitute your Pi IP and configured port). The browser prompts for username `journal` and your chosen password. All devices using this URL share the same SQLite workspace. Reload before editing on another device: simultaneous edits are rejected instead of silently overwriting a newer revision.

**Security:** This is a single-user home-network deployment. HTTP Basic authentication does not encrypt credentials or journal data over plain HTTP. Use it only on a trusted private network; do not forward the port to the Internet. For remote access or untrusted Wi-Fi, use a private VPN and appropriately configured HTTPS reverse proxy. Do not commit .env or personal data. The container runs without root privileges, and the app binds only to your selected Pi address. Homebridge and its ports/volumes are not changed.

### Migrate existing trading journal

In the current browser or standalone edition, go to Settings → Full backup and save the JSON. In the Docker-hosted version, go to Settings → Restore, select that same JSON and confirm. This replaces the server workspace (including the sample accounts). Keep a separate backup; browser data is not transferred automatically.

### Updates and persistence

Copy updated source into that same folder, keeping .env and the same Compose project name. Then run:

```sh
docker compose up -d --build
```

The named volume `journal-data` persists across rebuilds and container restarts. Do not use `docker compose down -v`, which deletes that database. For backups, use Settings → Full backup and save the file outside the Pi regularly. The backup includes all accounts, screenshots, candle sessions, strategies, and notes. This release does not schedule automatic off-device backups. To stop the app without losing data, use `docker compose down`.

The server stores validated full snapshots (maximum 32 MB per request) in SQLite with revision checks. Reload after editing elsewhere. The included server integration test can be run on Node 24 with `node scripts/test-server.mjs`. Docker and physical Pi verification are still required on the target host.

## Open the app (standalone / browser storage mode)

Unzip the source archive. Open `index.html` directly in a recent desktop browser, keeping the `src` folder beside it. For regular use, run the local server below. It gives IndexedDB a consistent address for your journal. File-based storage varies by browser.

From the folder containing `package.json`, using Node.js 18 or newer, run

```sh
npm start
```

Visit [http://127.0.0.1:4173](http://127.0.0.1:4173). Press Ctrl+C in Terminal to stop the server. No package installation, API keys, subscription or database service is required.

To build the single-file edition, run

```sh
npm run build
```

The build compiles the JavaScript syntax and embeds all scripts and CSS in `dist/Trade-Journal.html`. The static source and the standalone edition use the same journal format. **Export a full backup before changing address, file, browser, device or profile.** Each origin has its own browser storage.

## First session

1. Explore **Demo account**. Use the top-right account selector and switch to **My account** to start empty. Set the opening balance through **Settings → Manage accounts**.
2. Select **Add trade** or press **N**. Enter a symbol and check the instrument and USD value per point. Change the time, size and price for each fill. Remove the exit row to leave the position open. Add another fill to scale in or out.
3. In **Trades**, choose Day, Week or All. Open a row to edit, close, annotate, attach a screenshot, review the trade or replay it using a matching candle file.
4. **Strategies** holds playbooks and rule checklists. **Notebook** holds personal notes, daily reviews and templates. **Progress tracker** compares each trading day to personal rules. **Reports** groups closed trades in ten ways.
5. Use the dashboard sliders icon to choose widgets. Filter by date, symbol, instrument, side, outcome, tag, review state or strategy. The calendar arrows change the visible month. The date filter applies independently across journal views.
6. Use **Settings → Full backup** regularly. Store the resulting JSON outside the repository. Restore replaces every account after confirmation. A CSV export carries trade records only.

## Upload the source to GitHub

Create an empty private repository. Upload the extracted files and folders with `index.html`, `package.json` and `README.md` at the repository root. The zip itself is just the delivery format.

Alternatively, open Terminal in the extracted folder and substitute your GitHub username and repository name below.

```sh
git init -b main
git add .gitignore .dockerignore .env.example Dockerfile compose.yaml README.md index.html package.json src scripts examples
git commit -m "Add personal trading journal"
git remote add origin https://github.com/YOUR-USERNAME/YOUR-REPOSITORY.git
git push -u origin main
```

In standalone mode, personal journal entries stay in the browser; in Docker mode, they live in the named SQLite volume. Keep private screenshots, broker exports and backup files outside the source folder. The example files are fictional. The repository includes a `.gitignore` for generated output and local data.

## Import trades

Use **Import trades**. Choose a destination account, select a CSV, review the preview and confirm. Make a backup before large imports. All formats use USD and one consistent wall-clock time zone. The parser accepts comma or tab separators, quoted fields and multiline notes.

| Example | How the rows are interpreted |
| --- | --- |
| [trades.csv](examples/trades.csv) | One trade per row. Works with the earlier journal’s `date,symbol,side,setup,qty,entry,exit,risk,notes` layout. Extra fields are optional. |
| [executions.csv](examples/executions.csv) | Individual buys and sells. The importer sorts by time, groups by contract and builds positions from flat to flat. It splits a reversal into a closing fill and a new opposite position, prorating fees. |
| [history.csv](examples/history.csv) | Generic trade history. Select gross, already-net, or calculation from prices. Blank broker results use the fills. |
| [candles.csv](examples/candles.csv) | Import in **Backtesting**, or use **Replay** on the sample NQ trade from January 5, 2026. |

### Import conventions

- Native dates use `YYYY-MM-DD`. Time fields accept `HH:MM` or `HH:MM:SS`. Generic executions also accept `M/D/YY` as US month/day/year, with two-digit years interpreted as 20xx. Generic history uses `YYYY-MM-DD HH:MM:SS`.
- Use `status=Open` with a blank exit for an open native trade. If a native CSV has a `fills` JSON field, it is authoritative. For a simple spreadsheet edit of the entry and exit columns, omit the fills column first. A full JSON backup retains images, sessions, and account-level information.
- Supply a complete execution ledger starting from a flat position in one file. Each upload is grouped independently. Unmatched fills become open trades. An invalid execution stops the batch to avoid shifting all later positions. For the other layouts, the preview lists invalid records and imports valid rows only. Compare the counts before confirming.
- Duplicate detection compares symbol, direction, asset, point value, first contract tag for futures or options, and execution timestamps, prices and sizes. Review possible duplicates before including them. Overlapping partial files may group differently.
- Generic commission and fee fields are treated as costs regardless of sign. Swap is a signed cash flow. A gross reported result is adjusted by subtracting costs and adding swap. A net reported result is used directly. Clear the broker override in **Edit trade → Broker adjustments** to calculate from prices again.
- Supported automatic point values include NQ 20, MNQ 2, ES 50 and MES 5. A stock or ETF such as QQQ defaults to 1. Options default to 100 per quoted point. Confirm adjusted contract values. Add a `Multiplier` column for other futures and FX when calculating from prices. A broker result can be recorded without a known multiplier but an accurate stop-based risk estimate still needs the correct point value. Currency conversion, broker-specific lot sizing and corporate actions are outside the model.

## Calculation reference

The journal uses weighted average entry cost for open inventory. Exits realize the signed price difference multiplied by quantity and USD per point. Fees are per trade in the journal. Net results are rounded to cents. A partial position remains in Open positions until its final exit. Completed trades are grouped by exit date. The example NQ long from 21,000 to 21,010 with one contract and $4.50 total fees yields $195.50 net.

| Metric | Computation |
| --- | --- |
| Trade win rate | Winners divided by all closed trades, including flat trades |
| Day win rate | Profitable days divided by days with closed trades |
| Profit factor | Sum of winning results divided by absolute sum of losing results |
| Average win/loss | Mean win divided by absolute mean loss |
| Expectancy | Net result divided by closed trades |
| R | Net USD divided by entered initial risk, or the distance from average entry to stop times total entry quantity and multiplier. Missing risk is excluded. |
| Points | Direction-adjusted average exit minus average entry, before quantity, point value or fees |
| Drawdown | Decline from the highest end-of-day cumulative result in the selected period, including a zero starting point |

The score estimates the six-metric public model. Profit factor contributes 25%, win/loss ratio and drawdown each 20%, win rate 15%, and recovery and consistency each 10%. The implementation interpolates the published bands, uses population deviation of daily results, and assigns a zero drawdown score to a decline from a zero peak. Private platform rounding and edge cases may differ. See `src/model.js`.

## Replay

Select **Backtesting → Try sample** or create a session with 2 to 100,000 OHLC bars. Use increasing exchange-local timestamps without timezone suffixes. The app sorts timestamps and rejects duplicates. When replaying a journal trade, provide data covering the entire trade. A purple marker shows an execution once its timestamp has been reached.

Market orders fill at the visible close. One position can be held at a time. Stops and targets take effect on the next bar. A gap through a level fills at the open. If both levels are reached inside one bar, the stop takes precedence. The last candle closes any position. Round-trip fees apply per unit. Liquidity, slippage, intrabar sequencing and tick data are not simulated. Replay records and exports remain separate from live journal statistics.

## Source map and limits

| Path | Responsibility |
| --- | --- |
| `src/model.js` | Fills, P&L, series, filters and scoring |
| `src/store.js` | IndexedDB or shared server snapshots, conflict detection, demo data, backup validation |
| `src/import.js` and `src/executions.js` | CSV parsing, export, position grouping and broker history |
| `src/dashboard.js` | Interactive SVG charts, calendar and widgets |
| `src/trades.js` | Journal table, trade detail, entries and import preview |
| `src/journal.js` | Notes, strategies, progress and reports |
| `src/replay.js` | Candlestick chart and manual simulation engine |
| `src/app.js`, `src/ui.js` and `src/styles.css` | Navigation, dialogs, display, themes and layout |
| `scripts/` | Local/shared server, server test and offline bundler |

This is a single-user app. In standalone mode, browser storage can be cleared or evicted. The app shows a warning if it has to work in memory. Large image collections and candle sessions increase save times because a full journal snapshot is stored on each change. Use a single active tab for edits. Reload on a concurrent save warning.

The project contains original code. It has no TradeZella account integration, proprietary backend, hosted AI, licensed market feed, team sharing or cloud replication. IBKR Flex synchronization is optional in Docker mode. The replay tool is a manual simulator. TradeZella is a reference product and this project is unaffiliated.

## Public references

- [Dashboard and widgets](https://help.tradezella.com/en/articles/7118437-understanding-dashboard-widgets-and-stats)
- [Performance score components](https://help.tradezella.com/en/articles/10305642-introducing-the-all-new-zella-score)
- [Generic CSV formats](https://help.tradezella.com/en/articles/8239862-how-to-import-trades-from-unsupported-broker-into-tradezella-via-generic-csv-file-upload)
- [CME equity index contract sizes](https://www.cmegroup.com/education/articles-and-reports/trading-micro-e-mini-options)

## v1.2 upgrade
Keep the same Compose project, journal-data volume, journal.sqlite and .env. Export a backup first. New optional variables are in .env.example. IBKR_SYNC_HOURS and ROBINHOOD_SYNC_HOURS accept 1–168 hours. Robinhood report sync requires an independently authorized HTTPS provider returning complete Robinhood activity CSV (text/csv), with a read-only bearer token. No such provider is bundled or verified; CSV import remains available. Reports must have consistent row ordering and complete history from a flat starting position. Credentials remain server-side in .env, not encrypted at rest. Do not commit .env. No private API or browser capture is used. Existing assignment/exercise and multi-leg limitations remain.
