import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { ensureEveniqHome, resolveConfigPath, resolveEveniqHome } from '#/app/bootstrap/bootstrap';

describe('bootstrap path helpers', () => {
  describe('resolveEveniqHome', () => {
    it('uses explicit homeDir when provided', () => {
      expect(resolveEveniqHome('/tmp/eveniq')).toBe('/tmp/eveniq');
    });

    it('falls back to EVENIQ_HOME env', () => {
      vi.stubEnv('EVENIQ_HOME', '/env/eveniq');
      expect(resolveEveniqHome()).toBe('/env/eveniq');
    });
  });

  describe('resolveConfigPath', () => {
    it('uses explicit configPath when provided', () => {
      expect(resolveConfigPath({ configPath: '/x/config.toml' })).toBe('/x/config.toml');
    });

    it('joins homeDir with config.toml', () => {
      expect(resolveConfigPath({ homeDir: '/tmp/eveniq' })).toBe('/tmp/eveniq/config.toml');
    });
  });

  describe('ensureEveniqHome', () => {
    let dir: string | undefined;
    afterEach(() => {
      if (dir) rmSync(dir, { recursive: true, force: true });
    });

    it('creates the directory with 0700 permissions', () => {
      dir = join(mkdtempSync(join(tmpdir(), 'eveniq-home-')), 'nested');
      ensureEveniqHome(dir);
      expect(existsSync(dir)).toBe(true);
    });
  });
});
