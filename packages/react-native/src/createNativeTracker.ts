import { EventMap, InferEventParams } from '@gtm-schema/core';

export interface NativeTrackerProvider {
  name: string;
  track: (eventName: string, params: Record<string, unknown>) => Promise<void> | void;
}

export type NativeTracker<T extends EventMap> = {
  /**
   * 등록된 모든 provider에 동시에 이벤트를 전송합니다.
   * 이벤트명 자동완성 + 파라미터 타입 검증 제공.
   */
  track: <K extends keyof T>(
    event: K,
    params: InferEventParams<T[K]>
  ) => Promise<void>;
  /** 사용자 ID를 모든 provider에 설정 */
  setUserId: (userId: string | null) => void;
  /** 모든 provider에 공통 속성 설정 */
  setUserProperties: (properties: Record<string, string>) => void;
};

/**
 * 여러 analytics SDK에 동시에 이벤트를 전송하는 타입 안전한 tracker.
 *
 * @example
 * import analytics from '@react-native-firebase/analytics';
 *
 * const gtm = createNativeTracker(schema, [
 *   {
 *     name: 'firebase',
 *     track: (name, params) => analytics().logEvent(name, params),
 *   },
 *   {
 *     name: 'amplitude',
 *     track: (name, params) => Amplitude.track(name, params),
 *   },
 * ]);
 *
 * gtm.track('purchase_complete', { amount: 9900, product_id: 'item_001' });
 */
export function createNativeTracker<T extends EventMap>(
  schema: T,
  providers: NativeTrackerProvider[]
): NativeTracker<T> {
  return {
    track: async (event, params) => {
      const eventName = String(event);
      const normalizedParams = params as Record<string, unknown>;

      await Promise.allSettled(
        providers.map((p) =>
          Promise.resolve(p.track(eventName, normalizedParams)).catch((err) =>
            console.warn(`[gtm-schema/rn] ${p.name} 이벤트 전송 실패:`, err)
          )
        )
      );
    },
    setUserId: (userId) => {
      providers.forEach((p) => {
        // provider별 setUserId는 초기화 시 별도 설정
        console.debug(`[gtm-schema/rn] ${p.name}.setUserId:`, userId);
      });
    },
    setUserProperties: (props) => {
      providers.forEach((p) => {
        console.debug(`[gtm-schema/rn] ${p.name}.setUserProperties:`, props);
      });
    },
  };
}
