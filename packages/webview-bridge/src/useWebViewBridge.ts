import { useCallback, useRef } from 'react';
import WebView from 'react-native-webview';

/**
 * WebView에 analytics 컨텍스트를 postMessage로 전송하는 훅.
 * 사용자 로그인/로그아웃 등 identity 변경 시 WebView에 즉시 반영.
 */
export function useWebViewBridge() {
  const webViewRef = useRef<WebView>(null);

  const updateIdentity = useCallback(
    (identity: { userId?: string; deviceId?: string }) => {
      webViewRef.current?.injectJavaScript(`
        window.__NATIVE_ANALYTICS__ = ${JSON.stringify({
          ...identity,
          platform: 'react-native',
          updatedAt: Date.now(),
        })};
        // GTM 커스텀 변수에서 window.__NATIVE_ANALYTICS__.userId 로 참조 가능
        true;
      `);
    },
    []
  );

  return { webViewRef, updateIdentity };
}
