import { readFile, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';

import { isAbsolute, join } from 'pathe';

import { abortable } from '#/_base/utils/abort';
import { Error2 } from '#/_base/errors/errors';
import { type Environment, LOCAL_ENVIRONMENT_ID } from '#/environment/environment';
import { isRemoteEnvironment } from '#/environment/shareBinRg';
import { OsFsErrors } from '#/os/interface/hostFsErrors';
import { stageAndInstallBinary } from './binaryInstall';
import { hasOhosElfCodeSign, isElfBinary, selfSignOhosElf } from './ohosElfCodeSign';

const FD_VERSION = '10.4.2';
const OHOS_FD_TARGET = 'aarch64-unknown-linux-ohos';
const OHOS_FD_ASSET = `fd-v${FD_VERSION}-${OHOS_FD_TARGET}.tar.gz`;
const DOWNLOAD_TIMEOUT_MS = 120_000;
const FD_CANDIDATES = ['fd', 'fdfind'] as const;

const FD_ARCHIVE_SHA256: Record<string, string> = {
  'fd-v10.4.2-aarch64-apple-darwin.tar.gz':
    '623dc0afc81b92e4d4606b380d7bc91916ba7b97814263e554d50923a39e480a',
  'fd-v10.3.0-x86_64-apple-darwin.tar.gz':
    '50d30f13fe3d5914b14c4fff5abcbd4d0cdab4b855970a6956f4f006c17117a3',
  'fd-v10.4.2-aarch64-unknown-linux-gnu.tar.gz':
    '6c51f7c5446b3338b1e401ff15dc194c590bb2fa64fd43ff3278300f073adec5',
  'fd-v10.4.2-x86_64-unknown-linux-musl.tar.gz':
    'e3257d48e29a6be965187dbd24ce9af564e0fe67b3e73c9bdcd180f4ec11bdde',
  'fd-v10.4.2-aarch64-pc-windows-msvc.zip':
    '4f9110c2d5b33a7f760bfa5510f4c113d828109f7277d421b1053a9943c0fc92',
  'fd-v10.4.2-x86_64-pc-windows-msvc.zip':
    'b2816e506390a89941c63c9187d58a3cc10e9a55f2ef0685f9ea0eccaf7c98c8',
  [OHOS_FD_ASSET]:
    '8ba3735349877517de8a0fcee84acdac2c3c1e460f3dc432ee1eacff22986886',
};

export type FdResolutionSource =
  | 'system-path'
  | 'share-bin-cached'
  | 'share-bin-downloaded';

export interface FdResolution {
  readonly path: string;
  readonly source: FdResolutionSource;
}

export interface FdProbe {
  exec(args: readonly string[]): Promise<{ readonly exitCode: number }>;
}

export interface EnsureFdPathOptions {
  readonly shareDir?: string;
  readonly signal?: AbortSignal;
  readonly allowDownload?: boolean;
  readonly preferCached?: boolean;
  readonly environment?: Environment;
  readonly resolveRegion?: () => string | undefined;
  readonly resolveSystemCandidate?: (name: string) => string | undefined;
}

function getShareDir(): string {
  const override = process.env['EVENIQ_HOME'];
  if (override !== undefined && override !== '') return override;
  return join(homedir(), '.eveniq-code');
}

function fdBinaryName(isWindows: boolean): string {
  return isWindows ? 'fd.exe' : 'fd';
}

function localFdBinaryName(): string {
  return fdBinaryName(process.platform === 'win32');
}

function cachedFdPath(shareDir: string, environment?: Environment): string {
  if (isRemoteEnvironment(environment)) {
    const homeDir = environment.host?.homeDir;
    if (homeDir !== undefined) {
      const binary = fdBinaryName(environment.host?.pathClass === 'win32');
      return environment.path?.join(homeDir, '.eveniq-code', 'bin', binary) ?? `${homeDir}/.eveniq-code/bin/${binary}`;
    }
  }
  return join(shareDir, 'bin', localFdBinaryName());
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted === true) {
    throw new DOMException('Aborted', 'AbortError');
  }
}

export function getFdAssetName(
  plat: string = process.platform,
  architecture: string = process.arch,
): string | null {
  if (plat === 'darwin') {
    if (architecture === 'arm64') return `fd-v${FD_VERSION}-aarch64-apple-darwin.tar.gz`;
    if (architecture === 'x64') return 'fd-v10.3.0-x86_64-apple-darwin.tar.gz';
    return null;
  }
  if (plat === 'linux') {
    if (architecture === 'arm64') return `fd-v${FD_VERSION}-aarch64-unknown-linux-gnu.tar.gz`;
    if (architecture === 'x64') return `fd-v${FD_VERSION}-x86_64-unknown-linux-musl.tar.gz`;
    return null;
  }
  if (plat === 'win32') {
    if (architecture === 'arm64') return `fd-v${FD_VERSION}-aarch64-pc-windows-msvc.zip`;
    if (architecture === 'x64') return `fd-v${FD_VERSION}-x86_64-pc-windows-msvc.zip`;
    return null;
  }
  if (plat === 'openharmony') {
    return architecture === 'arm64' ? OHOS_FD_ASSET : null;
  }
  return null;
}

export function getRemoteFdAssetName(osKind: string, osArch: string): string | null {
  const plat: string =
    osKind === 'macOS' ? 'darwin'
      : osKind === 'Linux' ? 'linux'
        : osKind === 'Windows' ? 'win32'
          : osKind;
  return getFdAssetName(plat, osArch);
}

async function probeVersion(probe: FdProbe, binary: string): Promise<boolean> {
  const result = await probe.exec([binary, '--version']).catch(() => ({ exitCode: -1 }));
  return result.exitCode === 0;
}

function systemCandidates(
  resolveSystemCandidate?: (name: string) => string | undefined,
): readonly string[] {
  if (resolveSystemCandidate === undefined) return FD_CANDIDATES;
  const resolved: string[] = [];
  for (const name of FD_CANDIDATES) {
    const candidate = resolveSystemCandidate(name);
    if (candidate !== undefined) resolved.push(candidate);
  }
  return resolved;
}

async function isFile(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

async function readUnsignedOhosElf(path: string): Promise<Buffer | undefined> {
  try {
    const bytes = await readFile(path);
    if (isElfBinary(bytes) && !hasOhosElfCodeSign(bytes)) return bytes;
  } catch {}
  return undefined;
}

async function findUnsignedOhosFdOnPath(
  resolveSystemCandidate?: (name: string) => string | undefined,
): Promise<Buffer | undefined> {
  if (resolveSystemCandidate !== undefined) {
    for (const candidate of systemCandidates(resolveSystemCandidate)) {
      const bytes = await readUnsignedOhosElf(candidate);
      if (bytes !== undefined) return bytes;
    }
    return undefined;
  }
  const sep = process.platform === 'win32' ? ';' : ':';
  for (const dir of (process.env['PATH'] ?? '').split(sep)) {
    if (!isAbsolute(dir)) continue;
    for (const name of FD_CANDIDATES) {
      const candidate = join(dir, name);
      if (!(await isFile(candidate))) continue;
      const bytes = await readUnsignedOhosElf(candidate);
      if (bytes !== undefined) return bytes;
    }
  }
  return undefined;
}

async function resolveLocalFdPath(
  probe: FdProbe,
  shareDir: string,
  options: EnsureFdPathOptions,
): Promise<FdResolution> {
  const cached = join(shareDir, 'bin', localFdBinaryName());
  const system = systemCandidates(options.resolveSystemCandidate);
  const ordered = options.preferCached === true
    ? [
        { path: cached, source: 'share-bin-cached' as const },
        ...system.map((path) => ({ path, source: 'system-path' as const })),
      ]
    : [
        ...system.map((path) => ({ path, source: 'system-path' as const })),
        { path: cached, source: 'share-bin-cached' as const },
      ];
  for (const candidate of ordered) {
    throwIfAborted(options.signal);
    if (await probeVersion(probe, candidate.path)) {
      return { path: candidate.path, source: candidate.source };
    }
  }
  if (getFdAssetName() === OHOS_FD_ASSET) {
    const unsigned =
      (await isFile(cached) ? await readUnsignedOhosElf(cached) : undefined) ??
      (await findUnsignedOhosFdOnPath(options.resolveSystemCandidate));
    if (unsigned !== undefined) {
      const binPath = await stageAndInstallBinary(
        join(shareDir, 'bin'),
        localFdBinaryName(),
        (staged) => writeFile(staged, selfSignOhosElf(unsigned)),
      );
      if (await probeVersion(probe, binPath)) {
        return { path: binPath, source: 'share-bin-cached' };
      }
    }
  }
  throwIfAborted(options.signal);
  throw new Error2(OsFsErrors.codes.OS_FS_UNAVAILABLE, 'fd is not available');
}

async function resolveRemoteFdPath(
  probe: FdProbe,
  environment: Environment,
  options: EnsureFdPathOptions,
): Promise<FdResolution> {
  for (const binary of FD_CANDIDATES) {
    throwIfAborted(options.signal);
    if (await probeVersion(probe, binary)) return { path: binary, source: 'system-path' };
  }
  throwIfAborted(options.signal);
  const shareDir = options.shareDir ?? getShareDir();
  const cached = cachedFdPath(shareDir, environment);
  if (await probeVersion(probe, cached)) return { path: cached, source: 'share-bin-cached' };
  throwIfAborted(options.signal);
  throw new Error2(OsFsErrors.codes.OS_FS_UNAVAILABLE, 'fd is not available');
}

export async function ensureFdPath(
  probe: FdProbe,
  options: EnsureFdPathOptions = {},
): Promise<FdResolution> {
  throwIfAborted(options.signal);
  const environment = options.environment;
  const resolution = environment !== undefined && environment.identity.environmentId !== LOCAL_ENVIRONMENT_ID
    ? resolveRemoteFdPath(probe, environment, options)
    : resolveLocalFdPath(probe, options.shareDir ?? getShareDir(), options);
  return options.signal === undefined ? resolution : abortable(resolution, options.signal);
}
