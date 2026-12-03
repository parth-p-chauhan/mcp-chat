/*
 * Outer sandbox proxy for MCP Apps.
 *
 * This file is served from the API origin (e.g. :3000), which is deliberately
 * different from the chat host origin (e.g. :5173). It creates an inner iframe,
 * writes the untrusted view HTML into it, and relays JSON-RPC messages between
 * the host and the view. The view itself never gets access to the host DOM.
 *
 * Mirrors the reference implementation in modelcontextprotocol/ext-apps
 * (examples/basic-host/src/sandbox.ts), with the SDK helpers inlined so this
 * file needs no build step.
 */
;(function () {
  'use strict'

  var ALLOWED_REFERRER = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/

  if (window.self === window.top) {
    throw new Error('This file is only meant to run inside an iframe sandbox.')
  }

  if (!document.referrer || !ALLOWED_REFERRER.test(document.referrer)) {
    throw new Error('Sandbox embedding origin is not allowed: ' + document.referrer)
  }

  var EXPECTED_HOST_ORIGIN = new URL(document.referrer).origin
  var OWN_ORIGIN = new URL(window.location.href).origin

  // Security self-test: cross-origin access to the top window MUST throw.
  // If it does not, the iframe isolation is broken and we refuse to render.
  try {
    window.top.alert('If you can see this, the sandbox is not isolated.')
    throw new Error('The sandbox is not isolated.')
  } catch (err) {
    if (err instanceof Error && err.message === 'The sandbox is not isolated.') throw err
    // Expected SecurityError.
  }

  var inner = document.createElement('iframe')
  inner.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms')
  inner.style.cssText = 'width:100%;height:100%;border:none;'
  document.body.appendChild(inner)

  var RESOURCE_READY = 'ui/notifications/sandbox-resource-ready'
  var PROXY_READY = 'ui/notifications/sandbox-proxy-ready'

  var PERMISSION_NAMES = {
    camera: 'camera',
    microphone: 'microphone',
    geolocation: 'geolocation',
    clipboardWrite: 'clipboard-write',
  }

  function buildAllowAttribute(permissions) {
    if (!permissions) return ''
    return Object.keys(permissions)
      .map(function (key) {
        return PERMISSION_NAMES[key]
      })
      .filter(Boolean)
      .join('; ')
  }

  window.addEventListener('message', function (event) {
    if (event.source === window.parent) {
      // Only messages from the chat host are accepted.
      if (event.origin !== EXPECTED_HOST_ORIGIN) return

      if (event.data && event.data.method === RESOURCE_READY) {
        var params = event.data.params || {}

        if (typeof params.sandbox === 'string') {
          inner.setAttribute('sandbox', params.sandbox)
        }

        var allow = buildAllowAttribute(params.permissions)
        if (allow) inner.setAttribute('allow', allow)

        if (typeof params.html === 'string') {
          var doc = inner.contentDocument || (inner.contentWindow && inner.contentWindow.document)
          if (doc) {
            doc.open()
            doc.write(params.html)
            doc.close()
          } else {
            // Fallback for browsers that do not expose the written document.
            inner.srcdoc = params.html
          }
        }
        return
      }

      if (inner.contentWindow) inner.contentWindow.postMessage(event.data, '*')
      return
    }

    if (event.source === inner.contentWindow) {
      // The view document is same-origin with this proxy by construction.
      if (event.origin !== OWN_ORIGIN && event.origin !== 'null') return
      window.parent.postMessage(event.data, EXPECTED_HOST_ORIGIN)
    }
  })

  // Tell the host it can send the view HTML.
  window.parent.postMessage(
    { jsonrpc: '2.0', method: PROXY_READY, params: {} },
    EXPECTED_HOST_ORIGIN,
  )
})()
