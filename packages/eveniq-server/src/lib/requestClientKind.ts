import {
  IBootstrapService,
  parseClientKind,
  resolveKapClientKind,
  type ClientKind,
  type Scope,
} from '@eveniq/agent-core-v2';

export const CALLER_CLIENT_KIND_HEADER = 'x-eveniq-caller-client-kind';

export function callerClientKind(
  core: Scope,
  headers: Record<string, unknown>,
): ClientKind | undefined {
  return (
    parseClientKind(headers[CALLER_CLIENT_KIND_HEADER]) ??
    core.accessor.get(IBootstrapService).clientKind
  );
}

export function requestClientKind(
  core: Scope,
  req: { readonly headers: Record<string, unknown> },
): ClientKind | undefined {
  return resolveKapClientKind(callerClientKind(core, req.headers), undefined);
}
