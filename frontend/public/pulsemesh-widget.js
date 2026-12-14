/* PulseMesh Universal Embeddable Chat & Live Widget SDK (v1.0)
 * Drop into any external web app via:
 *   <script src="http://localhost:5000/api/widget/sdk.js" data-widget-key="pulsemesh-live-stage" async></script>
 * Exposes `window.PulseMeshWidget` (`open`, `close`, `toggle`, `setTheme`, `identify`, `sendMessage`).
 */
(function (global) {
  if (global.__pulsemeshWidgetLoaded) return;
  global.__pulsemeshWidgetLoaded = true;

  var scriptEl = global.document.currentScript;
  var widgetKey =
    (scriptEl && scriptEl.getAttribute('data-widget-key')) ||
    'pulsemesh-live-stage';
  var appUrl = (
    (scriptEl && scriptEl.getAttribute('data-app-url')) ||
    'http://localhost:5173'
  ).replace(/\/$/, '');
  var theme = (scriptEl && scriptEl.getAttribute('data-theme')) || 'dark';
  var position =
    (scriptEl && scriptEl.getAttribute('data-position')) || 'right';
  var title =
    (scriptEl && scriptEl.getAttribute('data-title')) || 'PulseMesh Live';

  var isOpen = false;
  var iframe = null;
  var container = null;
  var launcher = null;
  var badge = null;

  function buildEmbedUrl() {
    var params = new URLSearchParams({
      key: widgetKey,
      theme: theme,
      title: title,
      parentOrigin: global.location.origin,
    });
    return appUrl + '/embed?' + params.toString();
  }

  function postToIframe(type, payload) {
    if (!iframe || !iframe.contentWindow) return;
    iframe.contentWindow.postMessage(
      { source: 'pulsemesh-host', type: type, payload: payload || {} },
      appUrl
    );
  }

  function updateBadge(count) {
    var unread = Math.max(0, Number(count) || 0);
    if (!badge) return;
    if (unread > 0 && !isOpen) {
      badge.textContent = unread > 99 ? '99+' : String(unread);
      badge.style.display = 'flex';
    } else {
      badge.style.display = 'none';
    }
  }

  function ensureMounted() {
    if (container || !global.document.body) return;
    var sideStyle = position === 'left' ? 'left:20px;' : 'right:20px;';

    container = global.document.createElement('div');
    container.id = 'pulsemesh-widget-root';
    container.style.cssText =
      'position:fixed;bottom:84px;' +
      sideStyle +
      'width:380px;max-width:calc(100vw - 24px);height:540px;max-height:calc(100vh - 110px);border-radius:18px;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,0.45);border:1px solid rgba(148,163,184,0.22);z-index:2147483000;display:none;background:#0b0f19;';

    iframe = global.document.createElement('iframe');
    iframe.src = buildEmbedUrl();
    iframe.title = title;
    iframe.allow = 'microphone; camera; display-capture';
    iframe.style.cssText = 'width:100%;height:100%;border:0;';
    container.appendChild(iframe);

    launcher = global.document.createElement('button');
    launcher.type = 'button';
    launcher.setAttribute('aria-label', 'Toggle ' + title);
    launcher.style.cssText =
      'position:fixed;bottom:20px;' +
      sideStyle +
      'width:54px;height:54px;border-radius:9999px;border:none;cursor:pointer;z-index:2147483001;background:linear-gradient(135deg,#6366f1,#4f46e5);color:#fff;font-weight:800;font-family:system-ui,sans-serif;font-size:15px;box-shadow:0 12px 30px rgba(79,70,229,0.45);display:flex;align-items:center;justify-content:center;';
    launcher.textContent = 'PM';

    badge = global.document.createElement('span');
    badge.style.cssText =
      'position:absolute;top:-4px;right:-4px;min-width:20px;height:20px;padding:0 5px;border-radius:9999px;background:#ef4444;color:#fff;font-size:11px;font-weight:700;display:none;align-items:center;justify-content:center;';
    launcher.appendChild(badge);
    launcher.addEventListener('click', function () {
      api.toggle();
    });

    global.document.body.appendChild(container);
    global.document.body.appendChild(launcher);
  }

  global.addEventListener('message', function (event) {
    if (event.origin !== appUrl) return;
    var data = event.data || {};
    if (data.source !== 'pulsemesh-widget') return;
    if (data.type === 'pulsemesh:close') api.close();
    if (data.type === 'pulsemesh:unread') {
      updateBadge((data.payload && data.payload.count) || 0);
    }
  });

  var api = {
    open: function () {
      ensureMounted();
      isOpen = true;
      container.style.display = 'block';
      updateBadge(0);
      postToIframe('pulsemesh:open', {});
    },
    close: function () {
      isOpen = false;
      if (container) container.style.display = 'none';
      postToIframe('pulsemesh:close', {});
    },
    toggle: function () {
      if (isOpen) api.close();
      else api.open();
    },
    setTheme: function (nextTheme) {
      theme = nextTheme === 'light' ? 'light' : 'dark';
      postToIframe('pulsemesh:set-theme', { theme: theme });
    },
    identify: function (guestName) {
      postToIframe('pulsemesh:identify', { guestName: guestName });
    },
    sendMessage: function (content) {
      postToIframe('pulsemesh:send-message', { content: content });
    },
  };

  global.PulseMeshWidget = api;
  if (global.document.readyState === 'loading') {
    global.document.addEventListener('DOMContentLoaded', ensureMounted);
  } else {
    ensureMounted();
  }
})(window);
