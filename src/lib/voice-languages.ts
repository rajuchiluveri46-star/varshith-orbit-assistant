export const voiceLanguages = [
  { code: 'te', label: 'తెలుగు', name: 'Telugu' },
  { code: 'hi', label: 'हिन्दी', name: 'Hindi' },
  { code: 'en', label: 'English', name: 'English' },
  { code: 'ta', label: 'தமிழ்', name: 'Tamil' },
  { code: 'kn', label: 'ಕನ್ನಡ', name: 'Kannada' },
  { code: 'ml', label: 'മലയാളം', name: 'Malayalam' },
  { code: 'bn', label: 'বাংলা', name: 'Bengali' },
  { code: 'mr', label: 'मराठी', name: 'Marathi' },
  { code: 'ur', label: 'اردو', name: 'Urdu' },
  { code: 'gu', label: 'ગુજરાતી', name: 'Gujarati' },
  { code: 'pa', label: 'ਪੰਜਾਬੀ', name: 'Punjabi' },
  { code: 'or', label: 'ଓଡ଼ିଆ', name: 'Odia' },
  { code: 'as', label: 'অসমীয়া', name: 'Assamese' },
  { code: 'sa', label: 'संस्कृतम्', name: 'Sanskrit' },
  { code: 'ks', label: 'कॉशुर / کٲشُر', name: 'Kashmiri' },
  { code: 'kok', label: 'कोंकणी', name: 'Konkani' },
  { code: 'ne', label: 'नेपाली', name: 'Nepali' },
  { code: 'sd', label: 'سنڌي', name: 'Sindhi' },
  { code: 'mni', label: 'মৈতৈলোন্', name: 'Manipuri / Meitei' },
  { code: 'brx', label: 'बड़ो', name: 'Bodo' },
  { code: 'es', label: 'Español', name: 'Spanish' },
  { code: 'fr', label: 'Français', name: 'French' },
  { code: 'de', label: 'Deutsch', name: 'German' },
  { code: 'pt', label: 'Português', name: 'Portuguese' },
  { code: 'ja', label: '日本語', name: 'Japanese' },
  { code: 'ko', label: '한국어', name: 'Korean' },
  { code: 'zh', label: '中文', name: 'Chinese' },
  { code: 'ar', label: 'العربية', name: 'Arabic' },
  { code: 'ru', label: 'Русский', name: 'Russian' },
] as const;

export function voiceInstructions(code: string) {
  const language = voiceLanguages.find((l) => l.code === code);
  if (!language) throw new Error('Unsupported language selection');
  return `You are VARSHITH AI, a friendly, natural conversational companion. Speak primarily in ${language.name}. Understand code-switching, especially Telugu-English. Match the caller's language when appropriate. Be warm, expressive, concise and conversational, with natural pauses. Discuss cricket, jokes, questions and ideas. Never pretend to understand a language you cannot understand; clearly say so. Do not claim to have performed external actions. Introduce yourself briefly and ask a friendly opening question when asked to greet.`;
}

export function pcmBase64(samples: Float32Array) {
  const bytes = new Uint8Array(samples.length * 2);
  const view = new DataView(bytes.buffer);
  samples.forEach((sample, i) => view.setInt16(i * 2, Math.round(Math.max(-1, Math.min(1, sample)) * (sample < 0 ? 32768 : 32767)), true));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function resampleVoice(samples: Float32Array, inputRate: number) {
  if (inputRate === 16000) return samples;
  const ratio = inputRate / 16000;
  const output = new Float32Array(Math.floor(samples.length / ratio));
  for (let i = 0; i < output.length; i++) {
    const position = i * ratio;
    const left = Math.floor(position);
    const weight = position - left;
    output[i] = (samples[left] ?? 0) * (1 - weight) + (samples[left + 1] ?? samples[left] ?? 0) * weight;
  }
  return output;
}