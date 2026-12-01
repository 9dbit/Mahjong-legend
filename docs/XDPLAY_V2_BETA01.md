# XDPLAY native Beta01 display qualification

This isolated branch integrates the real **mahjong-wild** UI with authenticated sandbox display metadata. Its native provider baseline is `b625703dec7b210fbb089a37413afc85f410c53b`. The shared SDK is pinned to [Soft-Tech commit 7d6339453a07dbcb9efa86a4810a56c9d2a1c167](https://github.com/9dbit/Soft-Tech/tree/7d6339453a07dbcb9efa86a4810a56c9d2a1c167/provider-dashboard/sdk); exact vendored hashes are recorded in `xdplay-sdk-provenance.json` and checked by CI.

## Session and amount contract

Native code projects a detached whitelist from stored authenticated session JSON. It includes canonical game/operator/session binding, XDPLAY identity and fingerprint, sandbox/synthetic markers, expiry, original transaction currency/scale and versioned display config. Raw launch tokens, wallet secrets, legacy player keys and unrelated attributes are excluded. Wallet status data cannot replace the pinned session identity or config.

Any V2 marker requires the complete valid V2 contract before launch admission or gameplay. Missing all V2 metadata retains the legacy UI. Partial or invalid V2 fails closed without silent legacy fallback. The browser rejects a changed or disappearing bound snapshot and disables gameplay on binding failure.

Authoritative balances use integer minor-unit strings. Mahjong and Skygate settled payouts use original minor-unit strings; UNO retains its existing bounded integer engine payouts and parses those major-unit integers exactly for display. Bounded numeric stake controls undergo exact decimal parsing; unsafe numbers, floating point tails and unrepresentable precision reject without rounding. Currency conversion is display-only: the ratio maps transaction minor units to display minor units and never feeds stake requests, reservations, settlements, engine rules or RNG. The fixture ratio 100/1 at scale 0 displays original stake 1 as Rp 100 while the wallet receives 1.

The actual HUD, selected stake, settlement and history use the renderer. UNO also routes its actual winning celebration through the formatter; V2 numeric count-up is suppressed. Its source lock updates only the reviewed orbit client digest, preserving the original reference and engine/HTML hashes. Mahjong applies checked replacements from `tools/xdplay_display_runtime.py` during the final stage of its existing seven-stage build so a later asset build cannot discard the integration.

## Reproducible browser evidence

`.github/workflows/xdplay-native-beta01.yml` runs only for the isolated feature branch or explicit dispatch. It asserts clean source before installing/building, verifies source locks and SDK digests, runs native regression tests, prepares the native runtime and executes `tests/xdplay-display-browser.mjs` using Playwright 1.58.2 and Chromium.

The loopback fixture runs the actual native HTTP handler, SQLite and engine with a synthetic wallet. Its proof endpoint exists only in test code. Tests cover desktop/mobile V2 balance and stake, real native round settlement, original-unit reserve and settle, session reload, legacy rendering, and malformed V2 rejected before wallet reservation. UNO additionally replays a hand sampled from the native generator to guarantee coverage of the winning overlay; that scenario is not RNG-distribution qualification.

The proof records actual CI HEAD, truthful source dirtiness before and after generation, explicit generated file paths/hashes, runtime and SDK hashes, and original stake/payout/balance units. Changes outside declared generated-asset paths fail CI. Screenshots originate from the GitHub Actions Chromium browser loading that exact source through a loopback server. They are not TradevicePC captures or evidence of public hosting.

Only a successful retrieved browser proof qualifies this gate. Unit results or an unexecuted workflow do not imply browser success. These sources were reconstructed from their pinned provider baseline after a transient workspace replacement and revalidated; no claim of byte identity to the lost temporary review manifest is made.

No public deployment, live callback-key change, production qualification, commercial-invoice eligibility, or real-wallet test is included.

### Positive-win evidence

A dedicated browser case selects a bounded winning seed by running and replay-verifying the unchanged native engine, then stores that seed before the test ticket commitment is published. The real HTTP, SQLite, settlement and UI paths process that ticket. Its evidence explicitly identifies fixture-only seed replay; it does not qualify RNG behavior. This guarantees a positive settled-win display assertion in addition to ordinary random rounds. Original PNG screenshots and source proof remain in the CI artifact; compact JPEG previews of the same native browser are emitted in chunked logs so reviewers can inspect them when the transient executor is unavailable.
