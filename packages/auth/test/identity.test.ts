import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  createEveniqDefaultHeaders,
  createEveniqDeviceHeaders,
  createEveniqDeviceId,
  createEveniqUserAgent,
  readEveniqDeviceId,
} from '../src/identity';

const tmpRoots: string[] = [];

function tempHome(): string {
  const dir = mkdtempSync(join(tmpdir(), 'eveniq-auth-identity-'));
  tmpRoots.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tmpRoots.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('Eveniq identity factories', () => {
  it('creates and reuses a device id in the explicit homeDir', () => {
    const homeDir = tempHome();
    const first = createEveniqDeviceId(homeDir);
    const second = createEveniqDeviceId(homeDir);

    expect(first).toMatch(/^[0-9a-f-]+$/);
    expect(second).toBe(first);
  });

  it('creates different device ids for different homeDir values', () => {
    const first = createEveniqDeviceId(tempHome());
    const second = createEveniqDeviceId(tempHome());

    expect(second).not.toBe(first);
  });

  it('reads an existing device id without creating one when missing', () => {
    const homeDir = tempHome();

    expect(readEveniqDeviceId(homeDir)).toBeNull();
    expect(readEveniqDeviceId(homeDir)).toBeNull();

    const first = createEveniqDeviceId(homeDir);
    expect(readEveniqDeviceId(homeDir)).toBe(first);
  });

  it('treats an empty device id file as missing', () => {
    const homeDir = tempHome();
    writeFileSync(join(homeDir, 'device_id'), '  \n', 'utf-8');

    expect(readEveniqDeviceId(homeDir)).toBeNull();
  });

  it('creates complete X-Msh device headers from host version and platform', () => {
    const headers = createEveniqDeviceHeaders({
      homeDir: tempHome(),
      version: '1.2.3-test',
      platform: 'eveniq_code_cli',
    });

    expect(headers['X-Eveniq-Platform']).toBe('eveniq_code_cli');
    expect(headers['X-Eveniq-Version']).toBe('1.2.3-test');
    expect(headers['X-Eveniq-Device-Name']).toBeTruthy();
    expect(headers['X-Eveniq-Device-Model']).toBeTruthy();
    expect(headers['X-Eveniq-Os-Version']).toBeTruthy();
    expect(headers['X-Eveniq-Device-Id']).toMatch(/^[0-9a-f-]+$/);
  });

  it('creates eveniq-code-cli User-Agent and appends suffix only to UA', () => {
    expect(
      createEveniqUserAgent({
        productName: 'eveniq-code-cli',
        version: '1.2.3',
      }),
    ).toBe('eveniq-code-cli/1.2.3');
    expect(
      createEveniqUserAgent({
        productName: 'eveniq-code-cli',
        version: '1.2.3',
        userAgentSuffix: 'wire 4.5.6',
      }),
    ).toBe('eveniq-code-cli/1.2.3 (wire 4.5.6)');
  });

  it('honors an explicit X-Eveniq-Platform value', () => {
    const headers = createEveniqDeviceHeaders({
      homeDir: tempHome(),
      version: '1.2.3-test',
      platform: 'eveniq_code_desktop',
    });

    expect(headers['X-Eveniq-Platform']).toBe('eveniq_code_desktop');
  });

  it('rejects an empty, whitespace, or all-non-ASCII platform instead of emitting a bad header', () => {
    for (const platform of ['', '   ', '桌面']) {
      expect(
        () => createEveniqDeviceHeaders({ homeDir: tempHome(), version: '1.2.3', platform }),
        JSON.stringify(platform),
      ).toThrow('Eveniq identity platform');
    }
  });

  it('sanitizes header-unsafe characters out of the platform value', () => {
    const headers = createEveniqDeviceHeaders({
      homeDir: tempHome(),
      version: '1.2.3',
      platform: 'eveniq_code_桌面\n',
    });
    expect(headers['X-Eveniq-Platform']).toBe('eveniq_code_');
  });

  it('merges User-Agent and device headers into default headers', () => {
    const headers = createEveniqDefaultHeaders({
      homeDir: tempHome(),
      productName: 'eveniq-code-cli',
      version: '1.2.3',
      platform: 'eveniq_code_cli',
    });

    expect(headers['User-Agent']).toBe('eveniq-code-cli/1.2.3');
    expect(headers['X-Eveniq-Platform']).toBe('eveniq_code_cli');
    expect(headers['X-Eveniq-Version']).toBe('1.2.3');
    expect(headers['X-Eveniq-Device-Id']).toMatch(/^[0-9a-f-]+$/);
  });

  it('threads the identity platform into default headers', () => {
    const headers = createEveniqDefaultHeaders({
      homeDir: tempHome(),
      productName: 'eveniq-code-desktop',
      version: '0.0.13',
      platform: 'eveniq_code_desktop',
    });

    expect(headers['User-Agent']).toBe('eveniq-code-desktop/0.0.13');
    expect(headers['X-Eveniq-Platform']).toBe('eveniq_code_desktop');
  });
});

describe('ascii header value sanitization', () => {
  it('strips a trailing newline from a header value', () => {
    const ua = createEveniqUserAgent({ productName: 'eveniq-code-cli', version: '6.8.0-101\n' });
    expect(ua).toBe('eveniq-code-cli/6.8.0-101');
  });

  it('drops non-ASCII codepoints while keeping the ASCII remainder', () => {
    const ua = createEveniqUserAgent({ productName: 'eveniq-code-cli', version: 'héllo' });
    expect(ua).toBe('eveniq-code-cli/hllo');
  });

  it('uses the unknown fallback when every hostname codepoint is non-ASCII', async () => {
    vi.resetModules();
    vi.doMock('node:os', async () => {
      const actual = await vi.importActual<typeof import('node:os')>('node:os');
      return {
        ...actual,
        hostname: () => '你好',
        release: () => '1.0.0',
        type: () => 'Linux',
        arch: () => 'x64',
      };
    });

    try {
      const { createEveniqDeviceHeaders: createHeaders } = await import('../src/identity');
      const headers = createHeaders({ homeDir: tempHome(), version: '1.0.0', platform: 'test' });
      expect(headers['X-Eveniq-Device-Name']).toBe('unknown');
    } finally {
      vi.doUnmock('node:os');
      vi.resetModules();
    }
  });

  it('keeps every device-header value free of leading or trailing whitespace', async () => {
    vi.resetModules();
    vi.doMock('node:os', async () => {
      const actual = await vi.importActual<typeof import('node:os')>('node:os');
      return {
        ...actual,
        hostname: () => '  myhost  ',
        release: () => '#101-Ubuntu SMP\n',
        type: () => 'Linux',
        arch: () => 'x64',
      };
    });

    try {
      const { createEveniqDeviceHeaders: createHeaders } = await import('../src/identity');
      const headers = createHeaders({ homeDir: tempHome(), version: '1.0.0', platform: 'test' });
      for (const [key, value] of Object.entries(headers)) {
        expect(value, `header ${key} has untrimmed whitespace: ${JSON.stringify(value)}`).toBe(
          value.trim(),
        );
      }
    } finally {
      vi.doUnmock('node:os');
      vi.resetModules();
    }
  });

  const MACOS_SYSTEM_VERSION_PLIST = '/System/Library/CoreServices/SystemVersion.plist';

  function mockDarwinHost(systemVersionPlist: string | Error): void {
    vi.resetModules();
    vi.doMock('node:os', async () => ({
      ...(await vi.importActual<typeof import('node:os')>('node:os')),
      hostname: () => 'my-mac',
      release: () => '25.5.0',
      type: () => 'Darwin',
      arch: () => 'arm64',
    }));
    vi.doMock('node:fs', async () => {
      const actual = await vi.importActual<typeof import('node:fs')>('node:fs');
      const readFileSync = ((path: unknown, ...rest: unknown[]) => {
        if (String(path) !== MACOS_SYSTEM_VERSION_PLIST) {
          return (actual.readFileSync as (...args: unknown[]) => unknown)(path, ...rest);
        }
        if (systemVersionPlist instanceof Error) throw systemVersionPlist;
        return systemVersionPlist;
      }) as typeof actual.readFileSync;
      return { ...actual, readFileSync };
    });
  }

  function unmockDarwinHost(): void {
    vi.doUnmock('node:os');
    vi.doUnmock('node:fs');
    vi.resetModules();
  }

  it('reads the macOS product version from SystemVersion.plist without spawning sw_vers', async () => {
    mockDarwinHost(
      [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<plist version="1.0">',
        '<dict>',
        '\t<key>ProductName</key>',
        '\t<string>macOS</string>',
        '\t<key>ProductVersion</key>',
        '\t<string>26.1</string>',
        '</dict>',
        '</plist>',
      ].join('\n'),
    );

    try {
      const { createEveniqDeviceHeaders } = await import('../src/identity');
      const headers = createEveniqDeviceHeaders({ homeDir: tempHome(), version: '1.0.0', platform: 'test' });
      expect(headers['X-Eveniq-Device-Model']).toBe('macOS 26.1 arm64');
    } finally {
      unmockDarwinHost();
    }
  });

  it('falls back to Darwin kernel version when SystemVersion.plist is unavailable', async () => {
    mockDarwinHost(new Error('ENOENT'));

    try {
      const { createEveniqDeviceHeaders } = await import('../src/identity');
      const headers = createEveniqDeviceHeaders({ homeDir: tempHome(), version: '1.0.0', platform: 'test' });
      expect(headers['X-Eveniq-Device-Model']).toBe('macOS 25.5.0 arm64');
    } finally {
      unmockDarwinHost();
    }
  });
});
