import { ZodSchema, z } from 'zod';

export type ParamType = 'string' | 'number' | 'boolean' | `${'string' | 'number' | 'boolean'}?`;

export type EventParamDef = {
  [key: string]: ParamType | { type: ParamType; default?: unknown };
};

export interface EventSchema {
  params: EventParamDef;
  /** GTM 이벤트 이름 오버라이드 (기본: 키 이름) */
  gtmEventName?: string;
  /** GA4 추천 이벤트 여부 */
  recommended?: boolean;
}

export type EventMap = Record<string, EventSchema>;

export type InferEventParams<E extends EventSchema> = {
  [K in keyof E['params']]: E['params'][K] extends { type: infer T }
    ? T extends 'string' ? string
    : T extends 'number' ? number
    : T extends 'boolean' ? boolean
    : T extends 'string?' ? string | undefined
    : T extends 'number?' ? number | undefined
    : T extends 'boolean?' ? boolean | undefined
    : never
    : E['params'][K] extends 'string' ? string
    : E['params'][K] extends 'number' ? number
    : E['params'][K] extends 'boolean' ? boolean
    : E['params'][K] extends 'string?' ? string | undefined
    : E['params'][K] extends 'number?' ? number | undefined
    : E['params'][K] extends 'boolean?' ? boolean | undefined
    : never;
};

/**
 * GTM/GA4 이벤트 스키마를 정의합니다.
 * 이 스키마는 CLI sync, 웹 tracker, RN tracker 모두에서 공유됩니다.
 *
 * @example
 * export const schema = defineSchema({
 *   purchase_complete: {
 *     params: { amount: 'number', product_id: 'string', currency: { type: 'string', default: 'KRW' } },
 *   },
 *   page_view: {
 *     params: { page_name: 'string', user_id: 'string?' },
 *     recommended: true,
 *   },
 * });
 */
export function defineSchema<T extends EventMap>(schema: T): T {
  return schema;
}

/** 스키마를 Zod 검증 객체로 변환 */
export function schemaToZod<T extends EventMap>(
  schema: T
): { [K in keyof T]: ZodSchema } {
  const result: Record<string, ZodSchema> = {};
  for (const [eventName, eventDef] of Object.entries(schema)) {
    const shape: Record<string, ZodSchema> = {};
    for (const [paramName, paramDef] of Object.entries(eventDef.params)) {
      const type = typeof paramDef === 'object' ? paramDef.type : paramDef;
      const isOptional = type.endsWith('?');
      const baseType = type.replace('?', '') as 'string' | 'number' | 'boolean';
      const zodType =
        baseType === 'string' ? z.string()
        : baseType === 'number' ? z.number()
        : z.boolean();
      shape[paramName] = isOptional ? zodType.optional() : zodType;
    }
    result[eventName] = z.object(shape);
  }
  return result as { [K in keyof T]: ZodSchema };
}
