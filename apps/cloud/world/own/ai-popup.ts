// The world moves its existing conversation here once the native window and its stylesheet are ready.
window.opener?.postMessage({ type: "egg:world-ai-ready" }, location.origin);
