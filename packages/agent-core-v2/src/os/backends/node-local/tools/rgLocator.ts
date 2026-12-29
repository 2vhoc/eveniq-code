import { readFile, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';

import { join } from 'pathe';

import { abortable } from '#/_base/utils/abort';
import { Error2 } from '#/_base/errors/errors';
import { LOCAL_ENVIRONMENT_ID, type Environment } from '#/environment/environment';
import {
  getShareBinRgPath,
  isOpenHarmonyEnvironment,
  isRemoteEnvironment,
  shareBinRgPath,
} from '#/environment/shareBinRg';
import { OsFsErrors } from '#/os/interface/hostFsErrors';
import {
  extractBinaryFromTarGz,
  extractBinaryFromZip,
  verifyBinaryArchiveChecksum,
} from './binaryArchive';
import { markRemoteBinaryExecutable, stageAndInstallBinary } from './binaryInstall';
import { hasOhosElfCodeSign, isElfBinary, selfSignOhosElf } from './ohosElfCodeSign';

export { getShareBinRgPath } from '#/environment/shareBinRg';

const OHOS_RG_TARGET = 'aarch64-unknown-linux-ohos';

export type RgResolutionSource =
  | 'system-path'
  | 'vendor'
  | 'share-bin-cached'
  | 'share-bin-downloaded';

export interface RgResolution {
  readonly path: string;
  readonly source: RgResolutionSource;
}

export interface RgProbe {
  exec(args: readonly string[]): Promise<{ readonly exitCode: number }>;
}

export interface EnsureRgPathOptions {
  readonly shareDir?: string | undefined;
  readonly signal?: AbortSignal | undefined;
  readonly allowCachedFallback?: boolean;
  readonly environment?: Environment | undefined;
  readonly resolveRegion?: () => string | undefined;
}

function rgBinaryName(): string {
  return process.platform === 'win32' ? 'rg.exe' : 'rg';
}

function getShareDir(): string {
  const override = process.env['EVENIQ_HOME'];
  if (override !== undefined && override !== '') return override;
  return join(homedir(), '.eveniq-code');
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted === true) {
    throw new DOMException('Aborted', 'AbortError');
  }
}

export async function ensureRgPath(
  probe: RgProbe,
  options: EnsureRgPathOptions = {},
): Promise<RgResolution> {
  throwIfAborted(options.signal);
  const environment = options.environment;
  if (environment !== undefined && environment.identity.environmentId !== LOCAL_ENVIRONMENT_ID) {
    const resolution = ensureRemoteRgPath(probe, environment, options);
    return options.signal === undefined ? resolution : abortable(resolution, options.signal);
  }
  const shareDir = options.shareDir ?? getShareDir();
  const resolution = resolveRgPath(probe, shareDir, options);
  return options.signal === undefined ? resolution : abortable(resolution, options.signal);
}

const ohosRgSignings = new Map<string, Promise<RgResolution>>();

async function resolveRgPath(
  probe: RgProbe,
  shareDir: string,
  options: EnsureRgPathOptions,
): Promise<RgResolution> {
  const existing = await findExistingRg(probe, shareDir, options.allowCachedFallback === true);
  if (existing) return resolveExistingRg(existing, shareDir);
  throwIfAborted(options.signal);
  throw new Error2(OsFsErrors.codes.OS_FS_UNAVAILABLE, 'ripgrep (rg) is not available on PATH');
}

async function resolveExistingRg(existing: RgResolution, shareDir: string): Promise<RgResolution> {
  const isOhosCandidate =
    detectTarget() === OHOS_RG_TARGET &&
    (existing.source === 'system-path' || existing.source === 'share-bin-cached');
  if (!isOhosCandidate) return existing;
  const bytes = await readFile(existing.path);
  if (!isElfBinary(bytes) || hasOhosElfCodeSign(bytes)) return existing;
  const binPath = join(shareDir, 'bin', rgBinaryName());
  if (existing.source === 'system-path' && (await isSignedOhosElfFile(binPath))) {
    return { path: binPath, source: 'share-bin-cached' };
  }
  let pending = ohosRgSignings.get(binPath);
  if (pending === undefined) {
    pending = (async (): Promise<RgResolution> => {
      if (existing.source === 'system-path' && (await isSignedOhosElfFile(binPath))) {
        return { path: binPath, source: 'share-bin-cached' };
      }
      await stageAndInstallBinary(
        join(shareDir, 'bin'),
        rgBinaryName(),
        (staged) => writeFile(staged, selfSignOhosElf(bytes)),
      );
      return { path: binPath, source: 'share-bin-cached' };
    })().finally(() => {
      ohosRgSignings.delete(binPath);
    });
    ohosRgSignings.set(binPath, pending);
  }
  return pending;
}

async function isSignedOhosElfFile(path: string): Promise<boolean> {
  try {
    const bytes = await readFile(path);
    return isElfBinary(bytes) && hasOhosElfCodeSign(bytes);
  } catch {
    return false;
  }
}

const remoteRgResolutions = new Map<string, Promise<RgResolution>>();

function ensureRemoteRgPath(
  probe: RgProbe,
  environment: Environment,
  options: EnsureRgPathOptions,
): Promise<RgResolution> {
  const key = `${environment.identity.environmentId} ${environment.identity.generation}`;
  let pending = remoteRgResolutions.get(key);
  if (pending === undefined) {
    pending = resolveRemoteRgPath(probe, environment, options).catch((error: unknown) => {
      remoteRgResolutions.delete(key);
      throw error;
    });
    remoteRgResolutions.set(key, pending);
  }
  return pending;
}

async function resolveRemoteRgPath(
  probe: RgProbe,
  environment: Environment,
  options: EnsureRgPathOptions,
): Promise<RgResolution> {
  throwIfAborted(options.signal);
  const system = await probe.exec(['rg', '--version']).catch(() => ({ exitCode: -1 }));
  if (system.exitCode === 0) return { path: 'rg', source: 'system-path' };
  if (options.allowCachedFallback !== true) {
    throw new Error2(OsFsErrors.codes.OS_FS_UNAVAILABLE, 'ripgrep (rg) is not available on PATH');
  }
  throwIfAborted(options.signal);
  const binPath = shareBinRgPath(environment);
  const cached = await probe.exec([binPath, '--version']).catch(() => ({ exitCode: -1 }));
  if (cached.exitCode === 0) return { path: binPath, source: 'share-bin-cached' };
  throw new Error2(OsFsErrors.codes.OS_FS_UNAVAILABLE, 'ripgrep (rg) is not available on PATH');
}

export async function markRemoteRgExecutable(
  probe: RgProbe,
  binPath: string,
  osKind: string,
): Promise<void> {
  return markRemoteBinaryExecutable(probe, binPath, osKind);
}

export async function findExistingRg(
  _probe: RgProbe,
  shareDir: string = getShareDir(),
  allowCachedFallback = true,
): Promise<RgResolution | undefined> {
  const system = await findRgOnPath();
  if (system !== undefined) return { path: system, source: 'system-path' };

  if (allowCachedFallback) {
    const vendorPath = getVendorRgPath(rgBinaryName());
    if (vendorPath !== undefined && (await isExecutableFile(vendorPath))) {
      return { path: vendorPath, source: 'vendor' };
    }
    const cachePath = join(shareDir, 'bin', rgBinaryName());
    if (await isExecutableFile(cachePath)) {
      return { path: cachePath, source: 'share-bin-cached' };
    }
  }

  return undefined;
}

function getVendorRgPath(_binName: string): string | undefined {
  return undefined;
}

async function findRgOnPath(): Promise<string | undefined> {
  const pathEnv = process.env['PATH'] ?? '';
  const sep = process.platform === 'win32' ? ';' : ':';
  const binName = rgBinaryName();
  for (const dir of pathEnv.split(sep)) {
    if (dir === '') continue;
    const candidate = join(dir, binName);
    if (await isExecutableFile(candidate)) return candidate;
  }
  return undefined;
}

async function isExecutableFile(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

export function detectTarget(): string | undefined {
  const osKind =
    process.platform === 'darwin' ? 'macOS'
      : process.platform === 'linux' ? 'Linux'
        : process.platform === 'win32' ? 'Windows'
          : process.platform;
  return rgTargetFor(osKind, process.arch);
}

export function detectRemoteTarget(osKind: string, osArch: string): string | undefined {
  return rgTargetFor(osKind, osArch);
}

function rgTargetFor(osKind: string, osArch: string): string | undefined {
  const arch = osArch === 'x64' ? 'x86_64' : osArch === 'arm64' ? 'aarch64' : undefined;
  if (arch === undefined) return undefined;
  if (osKind === 'macOS') return `${arch}-apple-darwin`;
  if (osKind === 'Linux') {
    return arch === 'x86_64' ? 'x86_64-unknown-linux-musl' : 'aarch64-unknown-linux-gnu';
  }
  if (osKind === 'Windows') return `${arch}-pc-windows-msvc`;
  if (osKind === 'openharmony') return arch === 'aarch64' ? OHOS_RG_TARGET : undefined;
  return undefined;
}

export async function extractRgFromTarGz(
  archivePath: string,
  relativeBinaryPath: string,
  extractDir: string,
): Promise<string> {
  return extractBinaryFromTarGz(archivePath, relativeBinaryPath, extractDir, 'Ripgrep');
}

export async function verifyArchiveChecksum(
  archivePath: string,
  archiveName: string,
  expectedSha256: string,
): Promise<void> {
  return verifyBinaryArchiveChecksum(archivePath, archiveName, expectedSha256, 'Ripgrep');
}

export async function extractRgFromZip(archivePath: string, destination: string): Promise<void> {
  return extractBinaryFromZip(archivePath, 'rg.exe', destination, 'Ripgrep');
}

export function rgUnavailableMessage(cause: unknown, environment?: Environment): string {
  const detail =
    cause instanceof Error ? cause.message : typeof cause === 'string' ? cause : 'unknown error';
  const isOhos = isOpenHarmonyEnvironment(environment);
  const fixOptions = isOhos
    ? '  OpenHarmony: install the HNP package or download rg from https://atomgit.com/OpenHarmonyPCDeveloper/ohos-ripgrep'
    : `  macOS:   brew install ripgrep\n` +
      `  Ubuntu:  sudo apt-get install ripgrep\n` +
      `  Other:   https://github.com/BurntSushi/ripgrep#installation`;
  const fallback = isOhos
    ? 'Alternatively, drop an OpenHarmony rg binary'
    : 'Alternatively, drop a static rg binary';
  const selfSignNote = isOhos ? ' (unsigned binaries are self-signed automatically)' : '';
  if (isRemoteEnvironment(environment)) {
    const shareBin = shareBinRgPath(environment);
    const remoteFallback = isOhos
      ? `Alternatively, drop a signed OpenHarmony rg binary at ${shareBin} on the target (unsigned binaries are only self-signed locally)`
      : `Alternatively, drop a static rg binary at ${shareBin} on the target`;
    return (
      `ripgrep (rg) is not available on environment "${environment.identity.environmentId}" and the automatic bootstrap failed.\n` +
      `\n` +
      `Error: ${detail}\n` +
      `\n` +
      `Fix options (install on the target):\n` +
      `${fixOptions}\n` +
      `\n` +
      remoteFallback
    );
  }
  const shareBin = getShareBinRgPath();
  return (
    `ripgrep (rg) is not available and the automatic bootstrap failed.\n` +
    `\n` +
    `Error: ${detail}\n` +
    `\n` +
    `Fix options:\n` +
    `${fixOptions}\n` +
    `\n` +
    `${fallback} at ${shareBin}${selfSignNote}`
  );
}
