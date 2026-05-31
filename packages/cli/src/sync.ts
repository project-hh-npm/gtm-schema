import { google } from 'googleapis';
import path from 'path';

export interface SyncOptions {
  containerId: string;
  schemaPath: string;
  accountId?: string;
  ga4MeasurementId?: string;
  dryRun: boolean;
  publish: boolean;
}

interface GTMVariable {
  name: string;
  type: string;
  parameter: { type: string; key: string; value: string }[];
}

interface GTMTrigger {
  name: string;
  type: string;
  customEventFilter: {
    type: string;
    parameter: { type: string; key: string; value: string }[];
  }[];
}

/**
 * 스키마를 읽어 GTM API로 Variables/Triggers/Tags를 생성하는 메인 함수.
 *
 * 동작 순서:
 * 1. 스키마 파일 로드
 * 2. GTM API 인증 (OAuth2 / Service Account)
 * 3. 기존 GTM 컨테이너 상태 조회
 * 4. 스키마 이벤트마다:
 *    a. 파라미터 → Data Layer Variables 생성/업데이트
 *    b. 이벤트명 → Custom Event Trigger 생성/업데이트
 *    c. GA4 Event Tag 생성/업데이트 (파라미터 매핑 포함)
 * 5. dryRun이 아니면 GTM workspace에 반영
 * 6. publish 옵션이면 새 버전 게시
 */
export async function syncToGTM(options: SyncOptions): Promise<void> {
  const { containerId, schemaPath, dryRun, publish } = options;

  console.log(`\n🔄 gtm-schema sync`);
  console.log(`   Container: ${containerId}`);
  console.log(`   Schema:    ${schemaPath}`);
  if (dryRun) console.log(`   Mode:      dry-run (변경사항 미반영)\n`);

  // 스키마 로드
  const absolutePath = path.resolve(process.cwd(), schemaPath);
  let schemaModule: { schema?: unknown; default?: unknown };
  try {
    schemaModule = await import(absolutePath);
  } catch {
    throw new Error(`스키마 파일을 로드할 수 없습니다: ${absolutePath}`);
  }

  const schema = schemaModule.schema ?? schemaModule.default;
  if (!schema || typeof schema !== 'object') {
    throw new Error('스키마 파일에서 유효한 schema export를 찾을 수 없습니다.');
  }

  const events = schema as Record<string, { params: Record<string, string>; gtmEventName?: string }>;
  const eventNames = Object.keys(events);

  console.log(`📋 발견된 이벤트 (${eventNames.length}개):`);
  eventNames.forEach((name) => console.log(`   - ${name}`));

  if (dryRun) {
    console.log('\n✅ Dry run 완료. --dry-run 플래그를 제거하면 GTM에 반영됩니다.');
    return;
  }

  // GTM API 인증
  const auth = new google.auth.GoogleAuth({
    scopes: ['https://www.googleapis.com/auth/tagmanager.edit.containers'],
  });
  const tagmanager = google.tagmanager({ version: 'v2', auth });

  // 계정 탐색
  const accountId = options.accountId ?? await findAccountId(tagmanager, containerId);
  const parent = `accounts/${accountId}/containers/${containerId.replace('GTM-', '')}/workspaces/1`;

  // 기존 리소스 조회
  const [existingVars, existingTriggers, existingTags] = await Promise.all([
    tagmanager.accounts.containers.workspaces.variables.list({ parent }).then((r) => r.data.variable ?? []),
    tagmanager.accounts.containers.workspaces.triggers.list({ parent }).then((r) => r.data.trigger ?? []),
    tagmanager.accounts.containers.workspaces.tags.list({ parent }).then((r) => r.data.tag ?? []),
  ]);

  let created = 0;
  let updated = 0;

  for (const [eventName, eventDef] of Object.entries(events)) {
    const gtmEventName = eventDef.gtmEventName ?? eventName;
    const params = eventDef.params ?? {};

    // 1. 파라미터별 Data Layer Variable 생성
    for (const paramName of Object.keys(params)) {
      const varName = `dlv_${paramName}`;
      const exists = existingVars.find((v) => v.name === varName);
      const varBody: GTMVariable = {
        name: varName,
        type: 'v', // Data Layer Variable
        parameter: [
          { type: 'template', key: 'name', value: paramName },
          { type: 'integer', key: 'dataLayerVersion', value: '2' },
        ],
      };

      if (!exists) {
        await tagmanager.accounts.containers.workspaces.variables.create({ parent, requestBody: varBody as never });
        console.log(`   ✅ Variable 생성: ${varName}`);
        created++;
      } else {
        console.log(`   ⏭  Variable 이미 존재: ${varName}`);
      }
    }

    // 2. Custom Event Trigger 생성
    const triggerName = `trigger_${eventName}`;
    const triggerExists = existingTriggers.find((t) => t.name === triggerName);
    const triggerBody: GTMTrigger = {
      name: triggerName,
      type: 'customEvent',
      customEventFilter: [{
        type: 'equals',
        parameter: [
          { type: 'template', key: 'arg0', value: '{{_event}}' },
          { type: 'template', key: 'arg1', value: gtmEventName },
        ],
      }],
    };

    let triggerId: string | undefined;
    if (!triggerExists) {
      const res = await tagmanager.accounts.containers.workspaces.triggers.create({ parent, requestBody: triggerBody as never });
      triggerId = res.data.triggerId ?? undefined;
      console.log(`   ✅ Trigger 생성: ${triggerName}`);
      created++;
    } else {
      triggerId = triggerExists.triggerId ?? undefined;
      console.log(`   ⏭  Trigger 이미 존재: ${triggerName}`);
    }

    // 3. GA4 Event Tag 생성
    const tagName = `tag_ga4_${eventName}`;
    const tagExists = existingTags.find((t) => t.name === tagName);
    if (!tagExists && options.ga4MeasurementId) {
      const paramMappings = Object.keys(params).map((p) => ({
        type: 'map',
        map: [
          { type: 'template', key: 'name', value: p },
          { type: 'template', key: 'value', value: `{{dlv_${p}}}` },
        ],
      }));

      await tagmanager.accounts.containers.workspaces.tags.create({
        parent,
        requestBody: {
          name: tagName,
          type: 'gaawe', // GA4 Event
          parameter: [
            { type: 'template', key: 'measurementId', value: options.ga4MeasurementId },
            { type: 'template', key: 'eventName', value: gtmEventName },
            { type: 'list', key: 'eventParameters', list: paramMappings as never },
          ],
          firingTriggerId: triggerId ? [triggerId] : [],
        } as never,
      });
      console.log(`   ✅ Tag 생성: ${tagName}`);
      created++;
    }
  }

  console.log(`\n📊 결과: ${created}개 생성, ${updated}개 업데이트`);

  if (publish) {
    await tagmanager.accounts.containers.workspaces.create_version({
      path: parent,
      requestBody: { name: `gtm-schema auto sync` },
    });
    console.log('🚀 새 버전이 게시되었습니다.');
  } else {
    console.log('💡 --publish 플래그를 추가하면 자동으로 버전을 게시합니다.');
  }
}

async function findAccountId(tagmanager: ReturnType<typeof google.tagmanager>, containerId: string): Promise<string> {
  const accounts = await tagmanager.accounts.list();
  for (const account of accounts.data.account ?? []) {
    const containers = await tagmanager.accounts.containers.list({
      parent: `accounts/${account.accountId}`,
    });
    const found = containers.data.container?.find(
      (c) => c.publicId === containerId
    );
    if (found) return account.accountId!;
  }
  throw new Error(`컨테이너 ${containerId}를 찾을 수 없습니다.`);
}
