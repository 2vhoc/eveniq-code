import { APIError as RawOpenAISDKAPIError } from 'openai/error';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { contentsOf } from '@eveniq/core/llm/requester';
import { streamLlmRequest } from '@eveniq/core/llm/stream';
import { supportsLlmUpload } from '#/provider-catalog/model/media';
import type { Model } from '#/provider-catalog/model/catalog';
import {
  getProviderDefinition,
  getProviderDefinitions,
  registerProviderDefinition,
  resolveProviderEndpoint,
} from '#/provider-catalog/provider/provider-definition';
import { ProviderCatalogService } from '#/provider-catalog/providerCatalogService';

const ENV_KEYS = [
  'OPENAI_API_KEY',
  'OPENAI_BASE_URL',
  'EVENIQ_API_KEY',
  'EVENIQ_BASE_URL',
  'GOOGLE_API_KEY',
  'VERTEXAI_API_KEY',
] as const;

beforeEach(() => {
  for (const key of ENV_KEYS) vi.stubEnv(key, undefined);
});

registerProviderDefinition({
  id: 'cap-vendor',
  baseProtocol: 'openai',
  capability: (modelName: string) =>
    modelName === 'special-model'
      ? {
          image_in: true,
          video_in: false,
          audio_in: false,
          thinking: false,
          tool_use: true,
        }
      : undefined,
});

const registry = new ProviderCatalogService();
const requesterFactory = new ProviderCatalogService();

function modelWith(spec: {
  readonly protocol: Model['protocol'];
  readonly providerType?: string;
  readonly providerOptions?: Model['providerOptions'];
  readonly reasoningKey?: string;
  readonly supportEfforts?: readonly string[];
}): Model {
  return {
    id: 'm1',
    aliases: [],
    protocol: spec.protocol,
    spec: {
      provider: spec.providerType ?? spec.protocol,
      name: 'wire-model',
      capability: {
        image_in: false,
        video_in: false,
        audio_in: false,
        thinking: false,
        tool_use: true,
      },
      thinking: {
        supportEfforts: spec.supportEfforts,
        adaptiveThinking: spec.providerOptions?.adaptiveThinking,
        alwaysThinking: false,
      },
      maxContextSize: 128000,
    },
    endpoint: { headers: {} },
    providerType: spec.providerType,
    providerName: spec.providerType ?? spec.protocol,
    reasoningKey: spec.reasoningKey,
    providerOptions: spec.providerOptions,
  };
}

describe('supportedProtocols', () => {
  it('lists the four wire protocols and contains neither eveniq nor vertexai', () => {
    const protocols = registry.supportedProtocols();
    expect(protocols).toHaveLength(4);
    expect([...protocols].toSorted()).toEqual(
      ['anthropic', 'google-genai', 'openai', 'openai_responses'].toSorted(),
    );
    expect(protocols).not.toContain('eveniq');
    expect(protocols).not.toContain('vertexai');
  });
});

describe('resolveAdapterIdentity', () => {
  it('resolves the eveniq pair registrations to their vendor protocol bindings', () => {
    expect(registry.resolveAdapterIdentity('openai', 'eveniq').baseId).toBe('openai');
    expect(registry.resolveAdapterIdentity('openai', 'eveniq').thinkingDriven).toBe(true);
    expect(registry.resolveAdapterIdentity('openai', 'eveniq').strictThinkingValidation).toBe(true);
    expect(registry.resolveAdapterIdentity('anthropic', 'eveniq').baseId).toBe('anthropic');
    expect(registry.resolveAdapterIdentity('anthropic', 'eveniq').thinkingDriven).toBe(true);
    expect(registry.resolveAdapterIdentity('openai_responses', 'eveniq').baseId).toBe(
      'openai_responses',
    );
    expect(registry.resolveAdapterIdentity('openai_responses', 'eveniq').thinkingDriven).toBe(true);
  });

  it('resolves unregistered pairs to the protocol itself with no vendor trait', () => {
    const google = registry.resolveAdapterIdentity('google-genai', 'eveniq');
    expect(google.baseId).toBe('google-genai');
    expect(google.thinkingDriven).toBeUndefined();
    const unknown = registry.resolveAdapterIdentity('openai', 'no-such-vendor');
    expect(unknown.baseId).toBe('openai');
    expect(unknown.thinkingDriven).toBeUndefined();
  });

  it('resolves the no-providerType branch identically', () => {
    const identity = registry.resolveAdapterIdentity('openai');
    expect(identity.baseId).toBe('openai');
    expect(identity.thinkingDriven).toBeUndefined();
  });
});

describe('resolveProviderBaseId', () => {
  it('returns the pair registration’s baseProtocol — the protocol itself by construction', () => {
    expect(registry.resolveProviderBaseId('openai', 'eveniq')).toBe('openai');
    expect(registry.resolveProviderBaseId('anthropic', 'eveniq')).toBe('anthropic');
  });

  it('returns the protocol itself otherwise', () => {
    expect(registry.resolveProviderBaseId('google-genai', 'eveniq')).toBe('google-genai');
    expect(registry.resolveProviderBaseId('openai', 'no-such-vendor')).toBe('openai');
    expect(registry.resolveProviderBaseId('openai')).toBe('openai');
  });
});

describe('resolveCapability', () => {
  it('falls back to trait capability hooks before the base catalog', () => {
    const fromTrait = registry.resolveCapability('openai', 'special-model', 'cap-vendor');
    expect(fromTrait?.image_in).toBe(true);
    const fromBase = registry.resolveCapability('openai', 'gpt-4o', 'cap-vendor');
    expect(fromBase?.image_in).toBe(true);
  });

  it('falls back to the base catalog and then to UNKNOWN', () => {
    expect(registry.resolveCapability('openai', 'gpt-4o')?.image_in).toBe(true);
    expect(registry.resolveCapability('openai', 'mystery-model')).toBeUndefined();
    expect(registry.resolveCapability('anthropic', 'claude-opus-4-1')?.thinking).toBe(true);
  });

  it('eveniq declares no vendor-level capability — the base catalog answers instead', () => {
    expect(registry.resolveCapability('openai', 'eveniq-for-coding', 'eveniq')).toBeUndefined();
    expect(registry.resolveCapability('openai', 'gpt-4o', 'eveniq')?.image_in).toBe(true);
  });
});

describe('ProviderCatalogService routes', () => {
  it('routes eveniq+openai to the eveniq trait with the video upload media', () => {
    const resolved = requesterFactory.createRequester(modelWith({ protocol: 'openai', providerType: 'eveniq' }));
    expect(contentsOf(resolved).model?.spec?.provider).toBe('openai');
    expect(contentsOf(resolved).model?.spec?.name).toBe('wire-model');
    expect(supportsLlmUpload(resolved.request({ content: { messages: [] } }), 'video')).toBe(true);
    expect(supportsLlmUpload(resolved.request({ content: { messages: [] } }), 'image')).toBe(true);
  });

  it('routes plain openai without the upload media', () => {
    const resolved = requesterFactory.createRequester(modelWith({ protocol: 'openai' }));
    expect(contentsOf(resolved).model?.spec?.provider).toBe('openai');
    expect(supportsLlmUpload(resolved.request({ content: { messages: [] } }), 'video')).toBe(false);
    expect(supportsLlmUpload(resolved.request({ content: { messages: [] } }), 'image')).toBe(false);
    const options = contentsOf(resolved).protocol?.options as {
      detectedReasoningKey?: () => string | undefined;
      onReasoningKey?: (key: string) => void;
    };
    expect(options.detectedReasoningKey?.()).toBeUndefined();
    options.onReasoningKey?.('reasoning_content');
    expect(options.detectedReasoningKey?.()).toBe('reasoning_content');
    const next = requesterFactory.createRequester(modelWith({ protocol: 'openai' }));
    const nextOptions = contentsOf(next).protocol?.options as {
      detectedReasoningKey?: () => string | undefined;
    };
    expect(nextOptions.detectedReasoningKey?.()).toBe('reasoning_content');
  });

  it('keeps stream business codes out of the real HTTP status at the registry boundary', () => {
    const resolved = requesterFactory.createRequester(modelWith({ protocol: 'openai', providerType: 'eveniq' }));
    const decodeError = contentsOf(resolved).protocol?.base?.decodeError;
    const rawError = new RawOpenAISDKAPIError(
      429,
      { message: 'backend stream quota', type: 'exceeded_current_quota_error' },
      'SDK-composed fallback',
      new Headers(),
    );

    expect(decodeError?.(rawError, 'stream')).toMatchObject({
      kind: 'quota_exhausted',
      message: 'backend stream quota',
      statusCode: undefined,
      retryable: false,
    });
    expect(decodeError?.(rawError)).toMatchObject({
      kind: 'quota_exhausted',
      message: 'backend stream quota',
      statusCode: 429,
      retryable: false,
    });
  });

  it('reports the wire protocol regardless of beta or vertex provider options', () => {
    const beta = requesterFactory.createRequester(
      modelWith({ protocol: 'anthropic', providerOptions: { betaApi: true } }),
    );
    expect(contentsOf(beta).model?.spec?.provider).toBe('anthropic');
    expect(contentsOf(beta).protocol?.options).toMatchObject({ betaApi: true });
    const vertex = requesterFactory.createRequester(
      modelWith({
        protocol: 'google-genai',
        providerOptions: { vertexai: true, project: 'p', location: 'l' },
      }),
    );
    expect(contentsOf(vertex).model?.spec?.provider).toBe('google_genai');
    expect(contentsOf(vertex).protocol?.options).toMatchObject({
      vertexai: true,
      project: 'p',
      location: 'l',
    });
  });

  it('routes eveniq+anthropic with media and explicit beta opt-in', async () => {
    const resolved = requesterFactory.createRequester(modelWith({ protocol: 'anthropic', providerType: 'eveniq' }));
    expect(contentsOf(resolved).model?.spec?.provider).toBe('anthropic');
    expect(supportsLlmUpload(resolved.request({ content: { messages: [] } }), 'video')).toBe(true);
    expect(supportsLlmUpload(resolved.request({ content: { messages: [] } }), 'image')).toBe(true);

    const urls: string[] = [];
    const terminal: string[] = [];
    const failures: unknown[] = [];
    vi.stubGlobal('fetch', (async (
      input: Parameters<typeof fetch>[0],
      init?: Parameters<typeof fetch>[1],
    ) => {
      urls.push(new Request(input, init).url);
      const events = [
        {
          type: 'message_start',
          message: {
            id: 'msg_1',
            type: 'message',
            role: 'assistant',
            model: 'wire-model',
            content: [],
            stop_reason: null,
            stop_sequence: null,
            usage: { input_tokens: 1, output_tokens: 1 },
          },
        },
        { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
        { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'hi' } },
        { type: 'content_block_stop', index: 0 },
        { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 1 } },
        { type: 'message_stop' },
      ];
      return new Response(
        events
          .map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`)
          .join(''),
        { status: 200, headers: { 'content-type': 'text/event-stream' } },
      );
    }) as typeof fetch);
    const generate = async (providerOptions?: Model['providerOptions']) => {
      const routed = requesterFactory.createRequester(
        modelWith({ protocol: 'anthropic', providerType: 'eveniq', providerOptions }),
      );
      try {
        for await (const event of streamLlmRequest(
          routed.request({
            profile: { systemPrompt: '', tools: [] },
            content: { messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }] },
          }),
          { signal: new AbortController().signal },
        )) {
          if (event.type === 'llm.ended') terminal.push(event.type);
        }
      } catch (error) {
        failures.push(error);
      }
    };
    await generate();
    await generate({ betaApi: true });
    expect(failures).toEqual([]);
    expect(urls.map((url) => new URL(url).searchParams.get('beta'))).toEqual([null, 'true']);
    expect(terminal).toEqual(['llm.ended', 'llm.ended']);
  });

  it('carries thinking metadata and model limits onto the resolved LlmModel', () => {
    const resolved = requesterFactory.createRequester(
      modelWith({
        protocol: 'anthropic',
        supportEfforts: ['low', 'high'],
        providerOptions: { supportEfforts: ['low', 'high'], adaptiveThinking: true },
      }),
    );
    expect(contentsOf(resolved).model?.spec?.maxContextSize).toBe(128000);
    expect(contentsOf(resolved).model?.spec?.thinking).toMatchObject({
      supportEfforts: ['low', 'high'],
      adaptiveThinking: true,
    });
  });
});

describe('resolveProviderEndpoint', () => {
  it('resolves the eveniq endpoint chain from process.env', () => {
    vi.stubEnv('EVENIQ_API_KEY', 'sk-eveniq-env');
    expect(resolveProviderEndpoint('eveniq')).toEqual({
      apiKey: 'sk-eveniq-env',
      baseUrl: 'https://api.eveniq.ai/v1',
    });
  });

  it('reads a caller-supplied env bag instead of process.env', () => {
    vi.stubEnv('EVENIQ_API_KEY', 'sk-eveniq-env');
    expect(resolveProviderEndpoint('eveniq', { EVENIQ_BASE_URL: 'https://example.com/v1' })).toEqual({
      baseUrl: 'https://example.com/v1',
    });
  });

  it('aggregates the google-genai chain with the legacy vertex precedence', () => {
    expect(
      resolveProviderEndpoint('google-genai', {
        VERTEXAI_API_KEY: 'vertex-env-key',
        GOOGLE_API_KEY: 'google-env-key',
      }),
    ).toEqual({ apiKey: 'vertex-env-key' });
    expect(resolveProviderEndpoint('google-genai', { GOOGLE_API_KEY: 'google-env-key' })).toEqual({
      apiKey: 'google-env-key',
    });
    expect(
      resolveProviderEndpoint('google-genai', {
        GOOGLE_VERTEX_BASE_URL: 'https://vertex.example.test',
        GOOGLE_GEMINI_BASE_URL: 'https://gemini.example.test',
      }),
    ).toEqual({ baseUrl: 'https://vertex.example.test' });
    expect(
      resolveProviderEndpoint('google-genai', {
        GOOGLE_GEMINI_BASE_URL: 'https://gemini.example.test',
      }),
    ).toEqual({ baseUrl: 'https://gemini.example.test' });
  });

  it('returns {} for unregistered vendors', () => {
    expect(resolveProviderEndpoint('no-such-vendor')).toEqual({});
  });
});

describe('eveniq provider definitions', () => {
  it('registers one definition per transport, with shared vendor-level facts', () => {
    const native = getProviderDefinition('eveniq', 'openai');
    const anthropic = getProviderDefinition('eveniq', 'anthropic');
    const responses = getProviderDefinition('eveniq', 'openai_responses');
    expect(native?.baseProtocol).toBe('openai');
    expect(native?.requester).toBeDefined();
    expect(anthropic?.baseProtocol).toBe('anthropic');
    expect(anthropic?.requester).toBeDefined();
    expect(responses?.baseProtocol).toBe('openai_responses');
    expect(responses?.requester).toBeDefined();
    for (const definition of [native, anthropic, responses]) {
      expect(definition?.endpoint).toEqual({
        apiKeyEnv: 'EVENIQ_API_KEY',
        baseUrlEnv: 'EVENIQ_BASE_URL',
        defaultBaseUrl: 'https://api.eveniq.ai/v1',
      });
      expect(definition?.hostHeaders).toBe('full');
      expect(definition?.modelSource).toBe('oauth-catalog');
    }
  });

  it('answers id-level queries and reports unregistered pairs', () => {
    expect(getProviderDefinition('eveniq')?.baseProtocol).toBe('openai');
    expect(getProviderDefinitions('eveniq')).toHaveLength(3);
    expect(getProviderDefinition('eveniq', 'google-genai')).toBeUndefined();
  });

  it('allows the same id on several protocols but rejects a duplicate (id, baseProtocol) pair', () => {
    registerProviderDefinition({
      id: 'pair-vendor',
      baseProtocol: 'openai',
    });
    registerProviderDefinition({
      id: 'pair-vendor',
      baseProtocol: 'anthropic',
    });
    expect(getProviderDefinition('pair-vendor', 'openai')).toBeDefined();
    expect(getProviderDefinition('pair-vendor', 'anthropic')).toBeDefined();
    expect(() =>
      registerProviderDefinition({
        id: 'pair-vendor',
        baseProtocol: 'openai',
      }),
    ).toThrow(/already registered/);
    expect(() =>
      registerProviderDefinition({
        id: 'eveniq',
        baseProtocol: 'openai',
      }),
    ).toThrow(/already registered/);
  });
});
