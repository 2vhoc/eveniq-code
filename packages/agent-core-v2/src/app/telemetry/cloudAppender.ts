import type { ServicesAccessor } from '#/_base/di/instantiation';

import type { ITelemetryAppender, TelemetryAppenderRecord } from './telemetry';

export interface CloudAppenderOptions {
  readonly appName: string;
  readonly uiMode?: string;
  readonly model?: string;
  readonly buildSha?: string;
  readonly terminal?: string;
  readonly locale?: string;
  readonly sessionId?: string;
  readonly endpoint?: string;
  readonly flushThreshold?: number;
  readonly flushIntervalMs?: number;
}

export type CloudAppenderHostOptions = CloudAppenderOptions;

export class CloudAppender implements ITelemetryAppender {
  track(_record: TelemetryAppenderRecord): void {}
  append(_record: TelemetryAppenderRecord): void {}
  async flush(): Promise<void> {}
  async shutdown(): Promise<void> {}
}

export function createCloudAppender(
  _accessor: ServicesAccessor,
  _host: CloudAppenderHostOptions,
): CloudAppender {
  return new CloudAppender();
}
