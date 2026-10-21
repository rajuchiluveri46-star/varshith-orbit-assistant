import { describe, expect, it } from 'vitest';
import { pcmBase64, resampleVoice, voiceInstructions, voiceLanguages } from '@/lib/voice-languages';

describe('native conversation settings', () => {
  it('offers all twenty requested languages with Telugu, Hindi and English first', () => {
    expect(voiceLanguages.map(l => l.code)).toEqual(['te','hi','en','ta','kn','ml','bn','mr','ur','gu','pa','es','fr','de','pt','ja','ko','zh','ar','ru']);
  });
  it('requests Telugu and Telugu-English code switching without forcing unsupported language codes', () => {
    expect(voiceInstructions('te')).toContain('Speak primarily in Telugu');
    expect(voiceInstructions('te')).toContain('Telugu-English');
    expect(() => voiceInstructions('unsupported')).toThrow();
  });
  it('encodes microphone PCM as signed little endian 16-bit samples', () => {
    expect(Array.from(atob(pcmBase64(new Float32Array([-1, 0, 1]))), c => c.charCodeAt(0))).toEqual([0,128,0,0,255,127]);
  });
  it('converts Android 48kHz microphone audio to 16kHz input', () => {
    expect(Array.from(resampleVoice(new Float32Array([0,1,2,3,4,5]),48000))).toEqual([0,3]);
  });
});