import { useEffect, useRef, useState } from 'react';
import type { Session, LiveServerMessage } from '@google/genai';
import { getVoiceCredential } from '@/lib/gemini.functions';
import { pcmBase64, resampleVoice, voiceInstructions, voiceLanguages } from '@/lib/voice-languages';
import { captureRealtimeVideoFrame } from '@/lib/camera-frames';

type State = 'idle' | 'connecting' | 'listening' | 'thinking' | 'speaking' | 'paused';

export function useGeminiVoice() {
  const [state, setState] = useState<State>('idle');
  const [language, setLanguage] = useState('te');
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [videoEnabled, setVideoEnabled] = useState(false);
  const [cameraFacing, setCameraFacing] = useState<'user' | 'environment'>('user');
  const [cameraSwitching, setCameraSwitching] = useState(false);
  const session = useRef<Session | null>(null);
  const context = useRef<AudioContext | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const processor = useRef<ScriptProcessorNode | null>(null);
  const sources = useRef(new Set<AudioBufferSourceNode>());
  const nextTime = useRef(0);
  const mutedRef = useRef(false);
  const paused = useRef(false);
  const revision = useRef(0);
  const active = useRef(false);
  const deadline = useRef<ReturnType<typeof setTimeout> | null>(null);
  const frameTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const videoPreview = useRef<HTMLVideoElement | null>(null);
  const videoCallRef = useRef(false);
  const cameraFacingRef = useRef<'user' | 'environment'>('user');
  const switchingCameraRef = useRef(false);
  const captionRole = useRef('');
  const userTalking = useRef(false);
  const lastSpeech = useRef(0);

  function sendVideoFrame(version: number) {
    if (frameTimer.current) clearTimeout(frameTimer.current);
    if (!active.current || paused.current || !videoCallRef.current || version !== revision.current || !session.current) return;
    const preview = videoPreview.current;
    if (preview && preview.readyState >= 2) {
      const frame = captureRealtimeVideoFrame(preview);
      if (frame) {
        try { session.current.sendRealtimeInput({ video: frame }); }
        catch { setError('Camera frames could not be sent. The video call is still active; try ending and starting a new call.'); }
      }
    }
    frameTimer.current = setTimeout(() => sendVideoFrame(version), 1000);
  }

  function silence() {
    for (const source of sources.current) { source.onended = null; try { source.stop(); } catch { /* already stopped */ } }
    sources.current.clear(); nextTime.current = 0;
  }

  function end() {
    active.current = false; revision.current += 1;
    userTalking.current = false;
    if (deadline.current) clearTimeout(deadline.current);
    if (frameTimer.current) clearTimeout(frameTimer.current);
    session.current?.close(); session.current = null;
    processor.current?.disconnect(); processor.current = null;
    if (videoPreview.current) { videoPreview.current.pause(); videoPreview.current.srcObject = null; }
    stream.current?.getTracks().forEach((track) => track.stop()); stream.current = null;
    silence(); void context.current?.close(); context.current = null;
    paused.current = false; mutedRef.current = false;
    videoCallRef.current = false; switchingCameraRef.current = false;
    cameraFacingRef.current = 'user';
    setVideoEnabled(false); setCameraFacing('user'); setCameraSwitching(false);
    setMuted(false); setState('idle');
  }

  function receive(message: LiveServerMessage) {
    const content = message.serverContent;
    if (!content || !active.current) return;
    if (content.interrupted) { silence(); if (!paused.current) setState('listening'); }
    if (content.inputTranscription?.text) {
      const fragment = content.inputTranscription.text;
      const append = captionRole.current === 'user'; captionRole.current = 'user';
      setCaption(previous => append ? previous + fragment : fragment);
      if (!paused.current) setState('thinking');
    }
    if (content.outputTranscription?.text) {
      const fragment = content.outputTranscription.text;
      const append = captionRole.current === 'assistant'; captionRole.current = 'assistant';
      setCaption(previous => append ? previous + fragment : fragment);
    }
    if (!paused.current) for (const part of content.modelTurn?.parts ?? []) {
      const data = part.inlineData?.data;
      const ac = context.current;
      if (!data || !ac || !part.inlineData?.mimeType?.startsWith('audio/pcm')) continue;
      const binary = atob(data); const view = new DataView(new ArrayBuffer(binary.length));
      for (let i = 0; i < binary.length; i++) view.setUint8(i, binary.charCodeAt(i));
      const sampleRate = Number(part.inlineData.mimeType.match(/rate=(\d+)/)?.[1] ?? 24000);
      const buffer = ac.createBuffer(1, Math.floor(binary.length / 2), sampleRate);
      const channel = buffer.getChannelData(0);
      for (let i = 0; i < channel.length; i++) channel[i] = view.getInt16(i * 2, true) / 32768;
      const source = ac.createBufferSource(); source.buffer = buffer; source.connect(ac.destination);
      sources.current.add(source);
      const start = Math.max(ac.currentTime + 0.02, nextTime.current);
      source.start(start); nextTime.current = start + buffer.duration; setState('speaking');
      source.onended = () => { sources.current.delete(source); if (!sources.current.size && active.current && !paused.current) setState('listening'); };
    }
    if (content.turnComplete) { captionRole.current = ''; if (!sources.current.size && !paused.current) setState('listening'); }
  }

  async function start(videoCall = false) {
    if (active.current) return;
    setError(null); setCaption(''); captionRole.current = ''; setState('connecting'); active.current = true;
    videoCallRef.current = videoCall;
    setVideoEnabled(false);
    if (videoCall) { cameraFacingRef.current = 'user'; setCameraFacing('user'); }
    const version = ++revision.current;
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Microphone access requires a supported browser and a secure HTTPS connection. Typing remains available.');
      const ac = new AudioContext(); context.current = ac; await ac.resume();
      const media = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: videoCall ? { facingMode: { ideal: 'user' }, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 15, max: 24 } } : false,
      });
      if (version !== revision.current) { media.getTracks().forEach(t => t.stop()); return; }
      stream.current = media;
      if (videoCall) {
        if (!media.getVideoTracks().length) throw new Error('No camera was found. Connect a camera or start a voice-only conversation.');
        const preview = videoPreview.current;
        if (!preview) throw new Error('Camera preview could not start. Please try a supported browser.');
        preview.srcObject = media;
        await preview.play();
        setVideoEnabled(true);
      }
      let credential;
      try { credential = await getVoiceCredential({ data: { language } }); }
      catch { throw new Error('Could not reach the secure voice connection. Please try again later.'); }
      if (version !== revision.current) return;
      if (!credential.ok) throw new Error(credential.error);
      const { GoogleGenAI } = await import('@google/genai');
      const ai = new GoogleGenAI({ apiKey: credential.token, httpOptions: { apiVersion: 'v1beta' } });
      const connected = await ai.live.connect({ model: credential.model, config: {}, callbacks: {
        onmessage: (msg) => { if (version === revision.current) receive(msg); },
        onerror: () => { if (version === revision.current) { end(); setError('Voice connection failed. No automatic reconnect was made; start a fresh call when access is restored.'); } },
        onclose: (event) => { if (version === revision.current && active.current) {
          end(); setError(event.code === 1000 ? 'Voice session ended. Start a new conversation to continue.' : `Google ended the voice connection (${event.code}). Check free quota and permissions in Google AI Studio before starting a fresh call.`);
        } },
      } });
      if (version !== revision.current) { connected.close(); return; }
      session.current = connected;
      const input = ac.createMediaStreamSource(media);
      const node = ac.createScriptProcessor(2048, 1, 1); processor.current = node;
      const silent = ac.createGain(); silent.gain.value = 0;
      input.connect(node); node.connect(silent); silent.connect(ac.destination);
      node.onaudioprocess = (event) => {
        if (!session.current || mutedRef.current || paused.current || !active.current) return;
        const samples = resampleVoice(event.inputBuffer.getChannelData(0), ac.sampleRate);
        let energy = 0; for (const sample of samples) energy += sample * sample;
        const speech = Math.sqrt(energy / samples.length) > 0.015;
        if (speech) {
          lastSpeech.current = performance.now();
          if (!userTalking.current) { userTalking.current = true; silence(); session.current.sendRealtimeInput({ activityStart: {} }); setState('listening'); }
        }
        if (userTalking.current) {
          session.current.sendRealtimeInput({ audio: { data: pcmBase64(samples), mimeType: 'audio/pcm;rate=16000' } });
          if (!speech && performance.now() - lastSpeech.current > 900) {
            userTalking.current = false; session.current.sendRealtimeInput({ activityEnd: {} }); setState('thinking');
          }
        }
      };
      setState('listening');
      if (videoCall) sendVideoFrame(version);
      connected.sendClientContent({ turns: [{ role: 'user', parts: [{ text: 'Greet me briefly in my selected language and ask an opening question.' }] }], turnComplete: true });
      deadline.current = setTimeout(() => { end(); setError('This 19-minute voice session has ended. Start a fresh call to continue.'); }, 19 * 60 * 1000);
    } catch (failure: unknown) {
      if (version !== revision.current) return;
      end();
      const name = failure instanceof Error ? failure.name : '';
      const message = failure instanceof Error ? failure.message : '';
      const safe = /^(Google|Your Google|Add GOOGLE_API_KEY|Could not reach the secure|Microphone access|No microphone|No camera|Camera preview|The selected Gemini)/.test(message);
      setError(name === 'NotAllowedError' ? videoCall ? 'Camera and microphone permission was denied. Allow both permissions in this browser’s site settings, then start a new video call.' : 'Microphone permission was denied. Allow microphone access for this app in Android Settings → Apps → VARSHITH AI → Permissions (or in your browser’s site settings), then start a new call.' : name === 'NotFoundError' ? videoCall ? 'No camera or microphone was found. Connect both or start a voice-only conversation.' : 'No microphone was found. Connect a microphone or use text chat.' : safe ? message : 'Could not start voice. Check camera and microphone access, then try again. Typing remains available.');
    }
  }

  async function switchCamera() {
    if (!active.current || !videoCallRef.current || switchingCameraRef.current || !stream.current) return;
    const nextFacing = cameraFacingRef.current === 'user' ? 'environment' : 'user';
    switchingCameraRef.current = true;
    setCameraSwitching(true);
    let replacement: MediaStream | null = null;
    try {
      replacement = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: nextFacing }, width: { ideal: 640 }, height: { ideal: 480 } },
      });
      const track = replacement.getVideoTracks()[0];
      if (!track) throw new Error('No camera track was returned.');
      const current = stream.current;
      if (!current) { track.stop(); return; }
      for (const oldTrack of current.getVideoTracks()) { current.removeTrack(oldTrack); oldTrack.stop(); }
      current.addTrack(track);
      cameraFacingRef.current = nextFacing;
      setCameraFacing(nextFacing);
      if (videoPreview.current) {
        videoPreview.current.srcObject = current;
        await videoPreview.current.play();
      }
      replacement = null;
    } catch {
      setError('Could not switch camera. The call is still active; check that the other camera is available.');
    } finally {
      replacement?.getTracks().forEach(track => track.stop());
      switchingCameraRef.current = false;
      setCameraSwitching(false);
    }
  }

  function toggleMute() {
    mutedRef.current = !mutedRef.current; setMuted(mutedRef.current);
    stream.current?.getAudioTracks().forEach(t => { t.enabled = !mutedRef.current && !paused.current; });
    if (mutedRef.current && userTalking.current) { session.current?.sendRealtimeInput({ activityEnd: {} }); userTalking.current = false; }
  }

  function togglePause() {
    paused.current = !paused.current;
    if (paused.current) { if (frameTimer.current) clearTimeout(frameTimer.current); silence(); if (userTalking.current) session.current?.sendRealtimeInput({ activityEnd: {} }); userTalking.current = false; setState('paused'); }
    else { void context.current?.resume(); setState('listening'); if (videoCallRef.current) sendVideoFrame(revision.current); }
    stream.current?.getAudioTracks().forEach(t => { t.enabled = !mutedRef.current && !paused.current; });
  }

  function changeLanguage(code: string) {
    if (!voiceLanguages.some(l => l.code === code)) return;
    setLanguage(code);
    if (session.current) { silence(); session.current.sendClientContent({ turns: [{ role: 'user', parts: [{ text: `For subsequent turns: ${voiceInstructions(code)} Briefly acknowledge the language change.` }] }], turnComplete: true }); }
  }

  useEffect(() => {
    const hide = () => { if (document.hidden) end(); };
    document.addEventListener('visibilitychange', hide);
    return () => { document.removeEventListener('visibilitychange', hide); end(); };
  }, []);

  return { state, language, muted, error, caption, videoEnabled, cameraFacing, cameraSwitching, videoPreview, start, end, toggleMute, togglePause, switchCamera, changeLanguage };
}