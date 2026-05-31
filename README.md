# gtm-schema

코드 우선(Code-first) GTM 설정 관리 — Zod 스키마로 이벤트를 정의하고 CLI 한 번으로 GTM 컨테이너에 자동 동기화.

## 패키지 구성

| 패키지 | 설명 |
|---|---|
| `@gtm-schema/core` | 스키마 정의 + 타입 추론 |
| `@gtm-schema/cli` | GTM API 자동 sync CLI |
| `@gtm-schema/web` | 타입 안전 `dataLayer.push()` 래퍼 |
| `@gtm-schema/react-native` | 멀티 SDK 동시 발송 tracker |
| `@gtm-schema/webview-bridge` | RN ↔ WebView 이벤트 브릿지 |

## 빠른 시작

```bash
# 1. 스키마 정의
# events.schema.ts
import { defineSchema } from '@gtm-schema/core';
export const schema = defineSchema({
  purchase_complete: {
    params: { amount: 'number', product_id: 'string' },
  },
  page_view: {
    params: { page_name: 'string' },
  },
});

# 2. GTM에 자동 동기화
npx @gtm-schema/cli sync --container GTM-XXXXXXX --schema ./events.schema.ts

# 3. 타입 안전하게 이벤트 전송
import { createWebTracker } from '@gtm-schema/web';
const gtm = createWebTracker(schema);
gtm.track('purchase_complete', { amount: 9900, product_id: 'item_001' });
```
