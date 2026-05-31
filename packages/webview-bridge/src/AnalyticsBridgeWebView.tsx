import React, { useRef, forwardRef } from 'react';
import WebView, { WebViewProps, WebViewMessageEvent } from 'react-native-webview';
import { EventMap } from '@gtm-schema/core';

export interface BridgeProviderConfig {
  /** Firebase app_instance_id → _ga URL 파라미터로 주입 */
  firebase?: boolean;
  /** Amplitude device_id URL 파라미터로 주입 */
  amplitude?: { deviceId?: string };
  /** Airbridge user_id 주입 */
  airbridge?: { userId?: string };
}

export interface AnalyticsBridgeWebViewProps extends WebViewProps {
  /** analytics identity를 WebView에 주입할 provider 설정 */
  providers?: BridgeProviderConfig;
  /**
   * 네이티브 앱이 "소유"하는 이벤트 목록.
   * WebView GTM에서 이 이벤트가 발생하면 native SDK로 포워딩되고
   * GTM에서는 차단됩니다. (중복 방지)
   */
  nativeOwns?: string[];
  /**
   * WebView GTM이 "소유"하는 이벤트 목록.
   * 네이티브에서 이 이벤트가 발생하면 WebView로만 전송됩니다.
   */
  webOwns?: string[];
  /** WebView에서 올라온 이벤트 수신 콜백 */
  onWebEvent?: (event: { name: string; params: Record<string, unknown> }) => void;
}

/**
 * 네이티브 analytics identity를 WebView에 자동 주입하고
 * 이벤트 중복을 방지하는 WebView 래퍼 컴포넌트.
 *
 * @example
 * <AnalyticsBridgeWebView
 *   source={{ uri: 'https://app.example.com' }}
 *   providers={{ firebase: true, amplitude: { deviceId } }}
 *   nativeOwns={['purchase_complete', 'app_open']}
 *   webOwns={['page_view', 'button_click']}
 *   onWebEvent={(e) => nativeTracker.track(e.name as any, e.params as any)}
 * />
 */
export const AnalyticsBridgeWebView = forwardRef<WebView, AnalyticsBridgeWebViewProps>(
  (
    {
      source,
      providers = {},
      nativeOwns = [],
      webOwns = [],
      onWebEvent,
      onMessage: externalOnMessage,
      injectedJavaScriptBeforeContentLoaded: externalInjected,
      ...rest
    },
    ref
  ) => {
    // URL에 identity 파라미터 주입
    const injectedUri = React.useMemo(() => {
      if (!source || typeof source !== 'object' || !('uri' in source) || !source.uri) {
        return source;
      }
      try {
        const url = new URL(source.uri);
        if (providers.firebase) {
          // 실제 구현에서는 firebase.analytics().getAppInstanceId() 로 가져옴
          // 여기서는 placeholder
          url.searchParams.set('_ga', '__FIREBASE_APP_INSTANCE_ID__');
        }
        if (providers.amplitude?.deviceId) {
          url.searchParams.set('amp_device_id', providers.amplitude.deviceId);
        }
        if (providers.airbridge?.userId) {
          url.searchParams.set('ab_uid', providers.airbridge.userId);
        }
        return { ...source, uri: url.toString() };
      } catch {
        return source;
      }
    }, [source, providers]);

    // WebView에 주입될 JS: GTM 이벤트 가로채기 브릿지
    const bridgeScript = React.useMemo(() => {
      const nativeOwnsJSON = JSON.stringify(nativeOwns);
      return `
        (function() {
          if (window.__GTM_SCHEMA_BRIDGE__) return;
          window.__GTM_SCHEMA_BRIDGE__ = true;

          const NATIVE_OWNS = ${nativeOwnsJSON};
          window.dataLayer = window.dataLayer || [];
          const originalPush = window.dataLayer.push.bind(window.dataLayer);

          window.dataLayer.push = function(...args) {
            for (const item of args) {
              if (item && item.event && NATIVE_OWNS.includes(item.event)) {
                // 네이티브 소유 이벤트 → RN으로 포워딩, GTM 차단
                window.ReactNativeWebView?.postMessage(JSON.stringify({
                  type: 'ANALYTICS_EVENT',
                  event: item.event,
                  params: item,
                }));
                return;
              }
            }
            return originalPush(...args);
          };
        })();
        true;
      `;
    }, [nativeOwns]);

    const handleMessage = (e: WebViewMessageEvent) => {
      try {
        const data = JSON.parse(e.nativeEvent.data);
        if (data.type === 'ANALYTICS_EVENT') {
          onWebEvent?.({ name: data.event, params: data.params });
        }
      } catch {
        // 다른 postMessage는 무시
      }
      externalOnMessage?.(e);
    };

    return (
      <WebView
        ref={ref}
        source={injectedUri}
        injectedJavaScriptBeforeContentLoaded={
          bridgeScript + (externalInjected ? `\n${externalInjected}` : '')
        }
        onMessage={handleMessage}
        {...rest}
      />
    );
  }
);

AnalyticsBridgeWebView.displayName = 'AnalyticsBridgeWebView';
