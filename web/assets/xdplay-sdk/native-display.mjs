import {createGameDisplay, createOperatorGameDisplay, decimalToMinor} from './game-display.mjs';

// The envelope is supplied only by the native server's authenticated session.
// Missing V2 data keeps the legacy UI; present invalid data never downgrades.
export function bindNativeDisplay(envelope, gameId, previous = null) {
  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) throw Error('INVALID_DISPLAY_ENVELOPE');
  if (!Object.hasOwn(envelope, 'xdplay_display_session')) {
    if (previous) throw Error('DISPLAY_SESSION_DISAPPEARED');
    return null;
  }
  const source = envelope.xdplay_display_session;
  const createDisplay = source && Object.hasOwn(source, 'v2_session_kind') ? createOperatorGameDisplay : createGameDisplay;
  const renderer = createDisplay(source, {
    gameId, ...(previous ? {operatorId:previous.snapshot.operator_id, sessionId:previous.snapshot.session_id, coreDeploymentId:previous.snapshot.core_deployment_id} : {})
  });
  if (previous && JSON.stringify(renderer.snapshot) !== JSON.stringify(previous.snapshot)) throw Error('DISPLAY_SESSION_CHANGED');
  const formatMajor = value => {
    if (typeof value !== 'string' && typeof value !== 'number') throw Error('INVALID_DISPLAY_AMOUNT');
    if (typeof value === 'number' && (!Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER)) throw Error('UNSAFE_DISPLAY_NUMBER');
    const source = typeof value === 'string' ? value : String(value);
    const negative = source.startsWith('-');
    const minor = decimalToMinor(negative ? source.slice(1) : source, renderer.snapshot.coin_scale);
    if (typeof value === 'number' && BigInt(minor) > BigInt(Number.MAX_SAFE_INTEGER)) throw Error('UNSAFE_DISPLAY_NUMBER');
    return (negative && minor !== '0' ? '-' : '') + renderer.format(minor);
  };
  return Object.freeze({...renderer, formatMajor});
}
