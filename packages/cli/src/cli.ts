#!/usr/bin/env node
import { Command } from 'commander';
import { syncToGTM } from './sync';

const program = new Command();

program
  .name('gtm-schema')
  .description('GTM 스키마 동기화 CLI')
  .version('0.1.0');

program
  .command('sync')
  .description('스키마 파일을 읽어 GTM 컨테이너에 Variables/Triggers/Tags를 자동 생성합니다')
  .requiredOption('-c, --container <id>', 'GTM 컨테이너 ID (예: GTM-XXXXXXX)')
  .requiredOption('-s, --schema <path>', '스키마 파일 경로 (예: ./events.schema.ts)')
  .option('-a, --account <id>', 'GTM 계정 ID (미입력 시 자동 탐색)')
  .option('--ga4-measurement-id <id>', 'GA4 Measurement ID (예: G-XXXXXXXXXX)')
  .option('--dry-run', 'GTM에 실제 반영하지 않고 변경사항만 출력')
  .option('--publish', '동기화 후 새 버전 자동 게시')
  .action(async (options) => {
    await syncToGTM({
      containerId: options.container,
      schemaPath: options.schema,
      accountId: options.account,
      ga4MeasurementId: options.ga4MeasurementId,
      dryRun: options.dryRun ?? false,
      publish: options.publish ?? false,
    });
  });

program.parse();
