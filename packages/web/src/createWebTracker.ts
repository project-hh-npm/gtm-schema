import { EventMap, InferEventParams } from '@gtm-schema/core';

declare global {
  interface Window {
    dataLayer: unknown[];
  }
}

export type WebTracker<T extends EventMap> = {
  /**
   * 타입 안전한 dataLayer.push() 래퍼.
   * 이벤트명 자동완성 + 파라미터 타입 검증 제공.
   */
  track: <K extends keyof T>(
    event: K,
    params: InferEventParams<T[K]>
  ) => void;
};

/**
 * 정의된 스키마 기반으로 타입 안전한 GTM tracker를 생성합니다.
 *
 * @example
 * const gtm = createWebTracker(schema);
 * gtm.track('purchase_complete', { amount: 9900, product_id: 'item_001' });
 * // → window.dataLayer.push({ event: 'purchase_complete', amount: 9900, product_id: 'item_001' })
 */
export function createWebTracker<T extends EventMap>(schema: T): WebTracker<T> {
  return {
    track: (event, params) => {
      if (typeof window === 'undefined') return;
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({
        event: String(event),
        ...params,
      });
    },
  };
}
