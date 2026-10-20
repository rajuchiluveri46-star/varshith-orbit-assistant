import { useEffect, useRef, useState } from "react";
import type { Session, LiveServerMessage } from "@google/genai";
import { getVoiceCredential } from "@/lib/gemini.functions";
import { isVoiceLanguage, pcmBase64, voiceInstructions } from "@/lib/voice-languages";

export type VoiceState = "idle" | "connecting" | "listening" | "thinking" | "speaking" | "paused";
export type VoiceTurn = { role: "user" | "assistant"; text: string };

type Options = {
  language: string;
  onTurn?: (turn: VoiceTurn) => void;
};

// Google caps audio-only Live sessions at 15 minutes; end cleanly just before that.
const SESSION_LIMIT_MS = 14.5 * 60 * 1000;

export function useGeminiVoice({ language, onTurn }: Options) {
  const [state, setState] = useState<VoiceState>("idle");
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [caption, setCaption] = useState<VoiceTurn | null>(null);
  const session = useRef<Session | null>(null);
  const context = useRef<AudioContext | null>(null);
  const output = useRef<AudioNode | null>(null);
  const player = useRef<HTMLAudioElement | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const processor = useRef<ScriptProcessorNode | null>(null);
  const sources = useRef(new Set<AudioBufferSourceNode>());
  const nextTime = useRef(0);
  const mutedRef = useRef(false);
  const paused = useRef(false);
  const revision = useRef(0);
  const active = useRef(false);
  const deadline = useRef<ReturnType<typeof setTimeout> | null>(null);
  const userText = useRef("");
  const modelText = useRef("");
  const onTurnRef = useRef(onTurn);
  onTurnRef.current = onTurn;
  const languageRef = useRef(language);

  function silence() {
    for (const source of sources.current) {
      source.onended = null;
      try {
        source.stop();
      } catch {
        /* already stopped */
      }
    }
    sources.current.clear();
    nextTime.current = 0;
  }

  function flushTurns(interrupted = false) {
    const user = userText.current.trim();
    const model = modelText.current.trim();
    userText.current = "";
    modelText.current = "";
    if (user) onTurnRef.current?.({ role: "user", text: user });
    if (model) onTurnRef.current?.({ role: "assistant", text: interrupted ? `${model}…` : model });
    setCaption(null);
  }

  function end() {
    if (active.current) flushTurns(true);
    active.current = false;
    revision.current += 1;
    if (deadline.current) clearTimeout(deadline.current);
    session.current?.close();
    session.current = null;
    processor.current?.disconnect();
    processor.current = null;
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    silence();
    if (player.current) {
      player.current.pause();
      player.current.srcObject = null;
      player.current = null;
    }
    output.current = null;
    if (context.current) context.current.onstatechange = null;
    void context.current?.close();
    context.current = null;
    paused.current = false;
    mutedRef.current = false;
    setMuted(false);
    setState("idle");
  }

  function receive(message: LiveServerMessage) {
    const content = message.serverContent;
    if (!content || !active.current) return;
    if (content.interrupted) {
      silence();
      flushTurns(true);
      if (!paused.current) setState("listening");
    }
    if (content.inputTranscription?.text) {
      userText.current += content.inputTranscription.text;
      setCaption({ role: "user", text: userText.current });
      if (!paused.current) setState("thinking");
    }
    if (content.outputTranscription?.text) {
      if (userText.current.trim()) {
        onTurnRef.current?.({ role: "user", text: userText.current.trim() });
        userText.current = "";
      }
      modelText.current += content.outputTranscription.text;
      setCaption({ role: "assistant", text: modelText.current });
    }
    if (!paused.current)
      for (const part of content.modelTurn?.parts ?? []) {
        const data = part.inlineData?.data;
        const ac = context.current;
        if (!data || !ac || !part.inlineData?.mimeType?.startsWith("audio/pcm")) continue;
        if (ac.state !== "running") void ac.resume().catch(() => {});
        const binary = atob(data);
        const view = new DataView(new ArrayBuffer(binary.length));
        for (let i = 0; i < binary.length; i++) view.setUint8(i, binary.charCodeAt(i));
        const sampleRate = Number(part.inlineData.mimeType.match(/rate=(\d+)/)?.[1] ?? 24000);
        const buffer = ac.createBuffer(1, Math.floor(binary.length / 2), sampleRate);
        const channel = buffer.getChannelData(0);
        for (let i = 0; i < channel.length; i++) channel[i] = view.getInt16(i * 2, true) / 32768;
        const source = ac.createBufferSource();
        source.buffer = buffer;
        source.connect(output.current ?? ac.destination);
        sources.current.add(source);
        const start = Math.max(ac.currentTime + 0.02, nextTime.current);
        source.start(start);
        nextTime.current = start + buffer.duration;
        setState("speaking");
        source.onended = () => {
          sources.current.delete(source);
          if (!sources.current.size && active.current && !paused.current) setState("listening");
        };
      }
    if (content.turnComplete) {
      flushTurns();
      if (!sources.current.size && !paused.current) setState("listening");
    }
  }

  async function start(history: VoiceTurn[] = []) {
    if (active.current) return;
    setError(null);
    setCaption(null);
    setState("connecting");
    active.current = true;
    userText.current = "";
    modelText.current = "";
    const version = ++revision.current;
    const callLanguage = languageRef.current;
    try {
      if (!navigator.mediaDevices?.getUserMedia)
        throw new Error(
          "Microphone access requires a supported browser and a secure HTTPS connection. Typing remains available.",
        );
      // Everything up to the first await runs inside the user's tap, which is what
      // Android Chrome requires before it lets this page play audio.
      const ac = new AudioContext();
      context.current = ac;
      const resumed = ac.resume();
      // Playing through a media element (instead of straight to Web Audio) keeps replies
      // audible on Android devices that mute or reroute Web Audio while the mic is open.
      try {
        const sink = ac.createMediaStreamDestination();
        const element = new Audio();
        element.srcObject = sink.stream;
        element.setAttribute("playsinline", "");
        player.current = element;
        output.current = sink;
        element.play().catch(() => {
          if (player.current === element) {
            output.current = null;
            player.current = null;
          }
        });
      } catch {
        output.current = null;
      }
      ac.onstatechange = () => {
        if (active.current && !paused.current && ac.state !== "running" && ac.state !== "closed")
          void ac.resume().catch(() => {});
      };
      await resumed;
      const media = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
      if (version !== revision.current) {
        media.getTracks().forEach((t) => t.stop());
        return;
      }
      stream.current = media;
      // The permission prompt can suspend audio on Android; resume it again afterwards.
      if (ac.state !== "running") await ac.resume().catch(() => {});
      void player.current?.play().catch(() => {});
      const credential = await getVoiceCredential({ data: { language: callLanguage } });
      if (version !== revision.current) return;
      if (!credential.ok) throw new Error(credential.error);
      const { GoogleGenAI } = await import("@google/genai");
      const ai = new GoogleGenAI({
        apiKey: credential.token,
        httpOptions: { apiVersion: "v1alpha" },
      });
      const connected = await ai.live.connect({
        model: credential.model,
        config: {},
        callbacks: {
          onmessage: (msg) => {
            if (version === revision.current) receive(msg);
          },
          onerror: (event) => {
            if (version === revision.current) {
              end();
              const detail = (event as ErrorEvent)?.message;
              setError(
                `Voice connection failed${detail ? ` (${detail})` : ""}. Check your internet connection, then tap the microphone to start a fresh call.`,
              );
            }
          },
          onclose: (event) => {
            if (version === revision.current && active.current) {
              end();
              setError(
                event.code === 1000
                  ? "Voice session ended. Start a new conversation to continue."
                  : `Google ended the voice connection (${event.code}). Check free quota and permissions in Google AI Studio before starting a fresh call.`,
              );
            }
          },
        },
      });
      if (version !== revision.current) {
        connected.close();
        return;
      }
      session.current = connected;
      const input = ac.createMediaStreamSource(media);
      const node = ac.createScriptProcessor(2048, 1, 1);
      processor.current = node;
      const silent = ac.createGain();
      silent.gain.value = 0;
      input.connect(node);
      node.connect(silent);
      silent.connect(ac.destination);
      node.onaudioprocess = (event) => {
        if (!session.current || mutedRef.current || paused.current || !active.current) return;
        session.current.sendRealtimeInput({
          audio: {
            data: pcmBase64(event.inputBuffer.getChannelData(0)),
            mimeType: `audio/pcm;rate=${ac.sampleRate}`,
          },
        });
      };
      setState("listening");
      const recent = history.filter((t) => t.text.trim()).slice(-20);
      if (recent.length) {
        connected.sendClientContent({
          turns: recent.map((t) => ({
            role: t.role === "assistant" ? "model" : "user",
            parts: [{ text: t.text }],
          })),
          turnComplete: false,
        });
        connected.sendClientContent({
          turns: [
            {
              role: "user",
              parts: [
                {
                  text: "We are now continuing this conversation by voice. Briefly say you are listening, in the language we were using.",
                },
              ],
            },
          ],
          turnComplete: true,
        });
      } else {
        connected.sendClientContent({
          turns: [
            {
              role: "user",
              parts: [
                { text: "Greet me briefly in my selected language and ask an opening question." },
              ],
            },
          ],
          turnComplete: true,
        });
      }
      deadline.current = setTimeout(() => {
        end();
        setError(
          "This voice session reached Google’s 15-minute limit. Tap the microphone to start a fresh call; your chat history is kept.",
        );
      }, SESSION_LIMIT_MS);
    } catch (failure: unknown) {
      if (version !== revision.current) return;
      end();
      const name = failure instanceof Error ? failure.name : "";
      setError(
        name === "NotAllowedError"
          ? "Microphone permission was denied. Allow microphone access in your browser’s site settings, then start a new call."
          : name === "NotFoundError"
            ? "No microphone was found. Connect a microphone or use text chat."
            : failure instanceof Error
              ? failure.message
              : "Could not start voice. Typing remains available.",
      );
    }
  }

  function sendText(text: string) {
    if (!session.current || !text.trim()) return false;
    silence();
    flushTurns(true);
    onTurnRef.current?.({ role: "user", text: text.trim() });
    session.current.sendClientContent({
      turns: [{ role: "user", parts: [{ text: text.trim() }] }],
      turnComplete: true,
    });
    setState("thinking");
    return true;
  }

  function toggleMute() {
    mutedRef.current = !mutedRef.current;
    setMuted(mutedRef.current);
    stream.current?.getAudioTracks().forEach((t) => {
      t.enabled = !mutedRef.current && !paused.current;
    });
    if (mutedRef.current) session.current?.sendRealtimeInput({ audioStreamEnd: true });
  }

  function togglePause() {
    paused.current = !paused.current;
    if (paused.current) {
      silence();
      session.current?.sendRealtimeInput({ audioStreamEnd: true });
      setState("paused");
    } else {
      void context.current?.resume();
      setState("listening");
    }
    stream.current?.getAudioTracks().forEach((t) => {
      t.enabled = !mutedRef.current && !paused.current;
    });
  }

  useEffect(() => {
    if (!isVoiceLanguage(language) || languageRef.current === language) return;
    languageRef.current = language;
    if (session.current) {
      silence();
      session.current.sendClientContent({
        turns: [
          {
            role: "user",
            parts: [
              {
                text: `My preferred language is now ${language}. ${voiceInstructions(language)} Briefly acknowledge the change.`,
              },
            ],
          },
        ],
        turnComplete: true,
      });
    }
  }, [language]);

  useEffect(() => {
    const hide = () => {
      if (!document.hidden || !active.current) return;
      end();
      setError(
        "Voice call ended because the app went to the background. Tap the microphone to start again; your chat is kept.",
      );
    };
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      end();
    };
  }, []);

  return {
    state,
    muted,
    error,
    caption,
    active: state !== "idle",
    start,
    end,
    sendText,
    toggleMute,
    togglePause,
  };
}
