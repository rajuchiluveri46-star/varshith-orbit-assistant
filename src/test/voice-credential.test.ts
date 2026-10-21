import { afterEach, describe, expect, it, vi } from 'vitest';
const createToken = vi.hoisted(() => vi.fn());
vi.mock('@tanstack/react-start', () => ({ createServerFn: () => {
  const chain = { inputValidator: () => chain, handler: (handler: (input: unknown) => unknown) => handler };
  return chain;
} }));
vi.mock('@google/genai', () => ({ Modality: { AUDIO: 'AUDIO' }, GoogleGenAI: class { authTokens = { create: createToken }; } }));
import { getVoiceCredential } from '@/lib/gemini.functions';
afterEach(() => { vi.unstubAllEnvs(); createToken.mockReset(); });
describe('free native voice credentials', () => {
  it('issues a single-use credential pinned to native audio without paid tools', async () => {
    vi.stubEnv('GOOGLE_API_KEY', 'test-only-key');
    createToken.mockResolvedValue({ name: 'test-ephemeral-token' });
    const result = await getVoiceCredential({ data: { language: 'te' } });
    expect(result).toEqual({ ok: true, token: 'test-ephemeral-token', model: 'gemini-3.8-live' });
    const config = createToken.mock.calls[0]?.[0]?.config;
    expect(config.uses).toBe(1);
    expect(config.liveConnectConstraints.model).toBe('gemini-3.8-live');
    expect(config.liveConnectConstraints.config.responseModalities).toEqual(['AUDIO']);
    expect(config.liveConnectConstraints.config.tools).toBeUndefined();
    expect(config.liveConnectConstraints.config.realtimeInputConfig.automaticActivityDetection.disabled).toBe(true);
    expect(JSON.stringify(result)).not.toContain('test-only-key');
  });
  it('stops quota failures without retry, fallback or provider-detail leakage', async () => {
    vi.stubEnv('GOOGLE_API_KEY', 'test-only-key');
    createToken.mockRejectedValue({ status: 429, message: 'private provider data' });
    const result = await getVoiceCredential({ data: { language: 'en' } });
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining('free voice quota') });
    expect(JSON.stringify(result)).not.toContain('private provider data');
    expect(createToken).toHaveBeenCalledTimes(1);
  });
});