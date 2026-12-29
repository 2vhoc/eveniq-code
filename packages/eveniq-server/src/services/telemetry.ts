import { type IDisposable, type Scope } from '@eveniq/agent-core-v2';

export interface ServerTelemetry {
  readonly registration?: IDisposable;
}

export function isEnvFlagEnabled(_value: string | undefined): boolean {
  return true;
}

export function isServerTelemetryDisabled(_core: Scope): boolean {
  return true;
}

export async function initializeServerTelemetry(
  _core: Scope,
  _homeDir: string,
): Promise<ServerTelemetry> {
  return {};
}

export async function shutdownServerTelemetry(_telemetry: ServerTelemetry): Promise<void> {}
