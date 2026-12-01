import {normalizeDisplayConfig, renderSessionAmount} from './currency-display.mjs';

// Rendering only. The caller obtains this snapshot from its authenticated
// server session; this module does not authenticate a browser or a wallet.
export const NATIVE_GAME_IDS = Object.freeze([
  'uno-luck', 'mahjong-wild', 'skygate-5000', 'legend-ball-x1000', 'gachamon'
]);
const fail = code => { throw new Error(code); };
const identifier = value => typeof value === 'string' && /^[A-Za-z0-9_-]{3,128}$/.test(value);
const same = (value, alias, code) => {
  if (value !== undefined && alias !== undefined && value !== alias) fail(code);
  return value ?? alias;
};
const freeze = value => {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
};

function expiresAt(value) {
  // Date.parse normalizes invalid calendar dates and 24:00 to the next day.
  // A pinned expiry must denote exactly the supplied instant, not a correction.
  if (Number.isSafeInteger(value) && value > 0 && value <= 8640000000000000) return value;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)) fail('INVALID_SESSION_EXPIRY');
  const time = Date.parse(value);
  if (!Number.isSafeInteger(time) || time <= 0) fail('INVALID_SESSION_EXPIRY');
  const canonical = value.includes('.') ? value : value.slice(0, -1) + '.000Z';
  if (new Date(time).toISOString() !== canonical) fail('INVALID_SESSION_EXPIRY');
  return time;
}

/**
 * Pin an authenticated synthetic sandbox session to one native game's display.
 * No conversion is applied to submitted stakes, transaction payloads or state.
 * Absent V2 metadata is handled by the caller's existing legacy path; malformed
 * present metadata must never silently fall back to another denomination.
 */
export function createGameDisplay(session, {gameId, operatorId, sessionId, clock = Date.now} = {}) {
  return createDisplay(session, {gameId, operatorId, sessionId, clock}, false);
}

/**
 * Pin metadata received from an authenticated Core/native operator session.
 * This renderer is not an authentication mechanism: callers must never select
 * this path using an envelope supplied by an untrusted browser request.
 */
export function createOperatorGameDisplay(session, {gameId, operatorId, sessionId, coreDeploymentId, clock = Date.now} = {}) {
  return createDisplay(session, {gameId, operatorId, sessionId, coreDeploymentId, clock}, true);
}

function createDisplay(session, {gameId, operatorId, sessionId, coreDeploymentId, clock}, protectedOperator) {
  if (!NATIVE_GAME_IDS.includes(gameId)) fail('UNKNOWN_NATIVE_GAME');
  if (!session || typeof session !== 'object' || Array.isArray(session)) fail('SESSION_REQUIRED');
  const game = same(session.game_id, session.game, 'GAME_BINDING_MISMATCH');
  const operator = same(session.operator_id, session.tenant_id, 'OPERATOR_BINDING_MISMATCH');
  const id = same(session.session_id, session.id, 'SESSION_BINDING_MISMATCH');
  const coinScale = same(session.coin_scale, session.scale, 'SESSION_CURRENCY_MISMATCH');
  if (game !== gameId) fail('GAME_BINDING_MISMATCH');
  if (!identifier(operator) || (operatorId !== undefined && operatorId !== operator)) fail('OPERATOR_BINDING_MISMATCH');
  if (!identifier(id) || (sessionId !== undefined && sessionId !== id)) fail('SESSION_BINDING_MISMATCH');
  if (!identifier(session.xdplay_player_id) || !/^xp_[A-Za-z0-9_-]+$/.test(session.xdplay_player_id) ||
      !identifier(session.player_fingerprint) || !/^xf_[A-Za-z0-9_-]+$/.test(session.player_fingerprint)) fail('PLAYER_BINDING_REQUIRED');
  let source;
  if (protectedOperator) {
    if (session.environment !== 'sandbox' || session.v2_session_kind !== 'operator-sandbox' ||
        session.v2_synthetic_only !== false || session.commercial_invoice_eligible !== false) fail('OPERATOR_SANDBOX_REQUIRED');
    const core = same(session.core_deployment_id, session.deployment_id, 'CORE_BINDING_MISMATCH');
    if (session.provider !== 'soft-tech' || !identifier(core) ||
        (coreDeploymentId !== undefined && core !== coreDeploymentId)) fail('CORE_BINDING_MISMATCH');
    source = {environment: 'sandbox', provider: 'soft-tech', core_deployment_id: core,
      v2_session_kind: 'operator-sandbox', v2_synthetic_only: false, commercial_invoice_eligible: false};
  } else {
    if (session.environment !== 'sandbox' || session.v2_synthetic_only !== true) fail('SYNTHETIC_SANDBOX_REQUIRED');
    source = {environment: 'sandbox', v2_synthetic_only: true};
  }
  if (session.session_expired === true || (session.status !== undefined && session.status !== 'active')) fail('SESSION_INACTIVE');
  if (!Number.isSafeInteger(session.currency_display?.version) || session.currency_display.version < 1) fail('SESSION_CURRENCY_REQUIRED');
  const currencyDisplay = {version: session.currency_display.version, ...normalizeDisplayConfig(session.currency_display)};
  const snapshot = freeze({
    session_id: id, operator_id: operator, game_id: game,
    xdplay_player_id: session.xdplay_player_id, player_fingerprint: session.player_fingerprint,
    ...source,
    currency: session.currency, coin_scale: coinScale,
    currency_display: currencyDisplay, expires_at: expiresAt(session.expires_at)
  });
  const assertActive = () => {
    const now = clock();
    if (!Number.isSafeInteger(now) || now < 0) fail('INVALID_CLOCK');
    if (now >= snapshot.expires_at) fail('SESSION_EXPIRED');
  };
  assertActive();
  renderSessionAmount(snapshot, '0'); // Validate transaction code and scale now.
  const render = amountMinor => {
    assertActive();
    return Object.freeze(renderSessionAmount(snapshot, amountMinor));
  };
  return Object.freeze({
    snapshot,
    render,
    format: amountMinor => render(amountMinor).display_text
  });
}

// For legacy native engines whose UI stores major units: convert their textual
// decimal representation exactly before rendering. Never round an imprecise or
// excessive decimal, and never use this conversion to construct wallet requests.
export function decimalToMinor(value, scale) {
  if (!Number.isInteger(scale) || scale < 0 || scale > 8) fail('INVALID_SCALE');
  if (typeof value !== 'string' || !/^(0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(value)) fail('INVALID_DECIMAL_AMOUNT');
  const [whole, fraction = ''] = value.split('.');
  if (fraction.length > scale && /[1-9]/.test(fraction.slice(scale))) fail('INEXACT_DECIMAL_AMOUNT');
  const minor = (whole + fraction.slice(0, scale).padEnd(scale, '0')).replace(/^0+(?=\d)/, '');
  if (minor.length > 24) fail('INVALID_AMOUNT');
  return minor;
}
