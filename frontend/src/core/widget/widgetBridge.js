/**
 * Widget PostMessage Protocol Bridge (Adapter + Security Boundary)
 *
 * Enforces structured envelope schemas and explicit origin verification between
 * an external host page loading `pulsemesh-widget.js` and the sandboxed `/embed` iframe.
 */

export const WIDGET_COMMANDS = {
  OPEN: 'pulsemesh:open',
  CLOSE: 'pulsemesh:close',
  SET_THEME: 'pulsemesh:set-theme',
  IDENTIFY: 'pulsemesh:identify',
  SEND_MESSAGE: 'pulsemesh:send-message',
};

export const WIDGET_EVENTS = {
  READY: 'pulsemesh:ready',
  CLOSE: 'pulsemesh:close',
  UNREAD: 'pulsemesh:unread',
};

/**
 * Validates that a claimed `parentOrigin` is a safe `http:` or `https:` URL origin.
 * Rejects `javascript:`, `data:`, or empty origins.
 *
 * @param {string | null | undefined} origin
 * @returns {boolean}
 */
export function isValidOrigin(origin) {
  if (typeof origin !== 'string' || !origin.trim()) return false;
  if (origin === '*') return false;
  try {
    const parsed = new URL(origin);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Wraps a typed widget event into a structured postMessage envelope.
 *
 * @param {string} type
 * @param {Record<string, any>} [payload={}]
 * @param {'pulsemesh-widget' | 'pulsemesh-host'} [source='pulsemesh-widget']
 * @returns {{ source: string, type: string, payload: Record<string, any> }}
 */
export function createWidgetEnvelope(
  type,
  payload = {},
  source = 'pulsemesh-widget'
) {
  return {
    source,
    type,
    payload: payload && typeof payload === 'object' ? payload : {},
  };
}

/**
 * Validates an incoming `MessageEvent` from the parent window against `allowedOrigin`.
 * Drops spoofed messages from unrelated origins or unknown sources.
 *
 * @param {{ origin?: string, data?: any }} event
 * @param {string | null | undefined} allowedOrigin
 * @returns {{ type: string, payload: Record<string, any> } | null}
 */
export function parseWidgetEnvelope(event, allowedOrigin) {
  if (!event || !event.data || typeof event.data !== 'object') return null;
  if (allowedOrigin && isValidOrigin(allowedOrigin) && event.origin !== allowedOrigin) {
    return null;
  }
  const { source, type, payload } = event.data;
  if (source !== 'pulsemesh-host' || typeof type !== 'string') return null;
  return {
    type,
    payload: payload && typeof payload === 'object' ? payload : {},
  };
}

/**
 * Generates a ready-to-paste HTML `<script>` embed snippet for any external site.
 *
 * @param {{ widgetKey?: string, title?: string, backendUrl?: string, appUrl?: string }} [opts]
 * @returns {string}
 */
export function buildWidgetEmbedSnippet({
  widgetKey = 'pulsemesh-live-stage',
  title = 'PulseMesh Community',
  backendUrl = 'http://localhost:5000',
  appUrl = 'http://localhost:5173',
} = {}) {
  return `<script src="${backendUrl}/api/widget/sdk.js" data-widget-key="${widgetKey}" data-app-url="${appUrl}" data-title="${title}" data-theme="dark" async></script>`;
}
