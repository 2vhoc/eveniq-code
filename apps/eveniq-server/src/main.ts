import { resolveEveniqHome } from '@eveniq/agent-core-v2';
import { isSshAskpassEnvironment, runSshAskpass } from '@eveniq/agent-core-v2/remote/askpass';
import { startServer } from '@eveniq/server';

const SERVER_VERSION = '0.1.0';

function parseServeArgs(argv: readonly string[]): {
  host: string;
  port: number;
  homeDir: string;
} {
  let host = '127.0.0.1';
  let port = 0;
  let homeDir = resolveEveniqHome();

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--host' && i + 1 < argv.length) {
      host = argv[i + 1]!;
      i += 1;
    } else if (arg?.startsWith('--host=')) {
      host = arg.slice('--host='.length);
    } else if (arg === '--port' && i + 1 < argv.length) {
      const parsed = Number(argv[i + 1]);
      if (Number.isInteger(parsed) && parsed >= 0 && parsed <= 65535) {
        port = parsed;
      }
      i += 1;
    } else if (arg?.startsWith('--port=')) {
      const parsed = Number(arg.slice('--port='.length));
      if (Number.isInteger(parsed) && parsed >= 0 && parsed <= 65535) {
        port = parsed;
      }
    } else if (arg === '--home' && i + 1 < argv.length) {
      homeDir = resolveEveniqHome(argv[i + 1]);
      i += 1;
    } else if (arg?.startsWith('--home=')) {
      homeDir = resolveEveniqHome(arg.slice('--home='.length));
    }
  }

  return { host, port, homeDir };
}

async function main(): Promise<void> {
  if (isSshAskpassEnvironment()) {
    await runSshAskpass();
    process.exit(0);
  }

  const args = process.argv.slice(2);
  if (args[0] === 'exec-server') {
    const { runExecServer } = await import('@eveniq/agent-core-v2/remote/server');
    await runExecServer({ version: SERVER_VERSION });
    return;
  }

  const serveArgs = args[0] === 'serve' ? args.slice(1) : args;
  const { host, port, homeDir } = parseServeArgs(serveArgs);

  const running = await startServer({
    host,
    port,
    homeDir,
    serverVersion: SERVER_VERSION,
    clientKind: 'desktop',
    hostIdentity: {
      productName: 'eveniq-code-desktop',
      version: SERVER_VERSION,
      platform: 'eveniq_code_desktop',
      displayName: 'Eveniq Code',
    },
    corsOrigins: [
      'tauri://localhost',
      'http://tauri.localhost',
      'https://tauri.localhost',
      'http://localhost:1420',
      'http://127.0.0.1:1420',
    ],
  });

  const token = running.authTokenService.getToken();
  const baseUrl = `http://${running.host}:${running.port}`;
  const wsUrl = `ws://${running.host}:${running.port}/api/v1/ws`;

  process.stdout.write(
    `__EVENIQ_SERVER_READY__ ${JSON.stringify({
      port: running.port,
      baseUrl,
      wsUrl,
      token,
      version: SERVER_VERSION,
    })}\n`,
  );

  let closing = false;
  const shutdown = (): void => {
    if (closing) return;
    closing = true;
    void running.close().finally(() => {
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.stack ?? error.message : String(error);
  process.stderr.write(`[eveniq-server] fatal error: ${message}\n`);
  process.exit(1);
});
