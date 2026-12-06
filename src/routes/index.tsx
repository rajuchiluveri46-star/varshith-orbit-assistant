import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, Volume2, VolumeX, Send, Trash2, Settings, X, AlertTriangle, Loader2, Info, Phone, PhoneOff, Pause, Play, MessageSquare, AudioLines, ImagePlus, Video, Camera, SwitchCamera } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useGeminiVoice } from "@/hooks/use-gemini-voice";
import { voiceLanguages } from "@/lib/voice-languages";
import { askAI, getAIErrorMessage, type ChatMessage } from "@/lib/ai";
import { getAIStatus } from "@/lib/gemini.functions";
import { getRecognition, speak, stopSpeaking, ttsSupported } from "@/lib/speech";
import { AboutCreator } from "@/components/AboutCreator";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "VARSHITH AI — Your Personal AI Assistant" },
      { name: "description", content: "A futuristic JARVIS-style personal AI assistant with voice input and speech." },
      { property: "og:title", content: "VARSHITH AI" },
      { property: "og:description", content: "Your Personal AI Assistant — futuristic voice and chat interface." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Home,
});

const uid = () => Math.random().toString(36).slice(2);
const SESSION_KEY = "varshith-chat";

function Core({ state, compact = false }: { state: "idle" | "thinking" | "listening" | "speaking"; compact?: boolean }) {
  const active = state !== "idle";
  return (
    <div className={`relative mx-auto ${compact ? "size-16" : "size-28 sm:size-36"}`}>
      <div className="absolute inset-0 rounded-full border-2 border-dashed border-primary/60 animate-spin-slow" />
      <div className={`absolute ${compact ? "inset-2" : "inset-3"} rounded-full border border-glow/70 border-t-transparent animate-spin-rev`} />
      <div className={`absolute ${compact ? "inset-4" : "inset-6"} rounded-full border-2 border-primary/40 border-b-transparent animate-spin-slow`} />
      <div
        className={`absolute ${compact ? "inset-5" : "inset-9"} rounded-full bg-primary neon-box ${active ? "animate-core-fast" : "animate-core"}`}
        style={{ background: "radial-gradient(circle, var(--foreground), var(--primary) 45%, var(--glow))" }}
      />
    </div>
  );
}

function Home() {
  const voice = useGeminiVoice();
  const [textMode, setTextMode] = useState(false);
  const callActive = voice.state !== "idle";
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [attachment, setAttachment] = useState<File | null>(null);
  const [attachmentUrl, setAttachmentUrl] = useState<string | null>(null);
  const [messageMedia, setMessageMedia] = useState<Record<string, { url: string; type: string; name: string }>>({});
  const mediaUrlsRef = useRef<string[]>([]);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showAbout, setShowAbout] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [rate, setRate] = useState(1);
  const [voiceURI, setVoiceURI] = useState("");
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const recRef = useRef<ReturnType<typeof getRecognition>>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const [aiReady, setAiReady] = useState<boolean | null>(null);
  const AI_CONNECTED = aiReady === true;
  useEffect(() => { getAIStatus().then((s) => setAiReady(s.configured)).catch(() => setAiReady(false)); }, []);

  // Restore session history (current browser session only)
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      if (raw) queueMicrotask(() => setMessages(JSON.parse(raw)));
    } catch { /* ignore */ }
    if (ttsSupported()) {
      const load = () => setVoices(window.speechSynthesis.getVoices());
      load();
      window.speechSynthesis.onvoiceschanged = load;
    }
  }, []);

  useEffect(() => () => mediaUrlsRef.current.forEach((url) => URL.revokeObjectURL(url)), []);

  function selectFile(file: File | null) {
    if (attachmentUrl) URL.revokeObjectURL(attachmentUrl);
    setAttachment(file);
    if (!file) { setAttachmentUrl(null); return; }
    const url = URL.createObjectURL(file);
    mediaUrlsRef.current.push(url);
    setAttachmentUrl(url);
  }

  useEffect(() => {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(messages));
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const flash = (m: string) => { setNotice(m); setTimeout(() => setNotice(null), 4000); };

  const say = (text: string) => {
    if (!ttsSupported()) return flash("Text-to-speech isn't supported in this browser.");
    setSpeaking(true);
    const locales: Record<string, string> = { te: "te-IN", hi: "hi-IN", ta: "ta-IN", kn: "kn-IN", ml: "ml-IN", bn: "bn-IN", mr: "mr-IN", gu: "gu-IN", pa: "pa-IN", ur: "ur-PK", or: "or-IN", as: "as-IN", sa: "sa-IN", ks: "ks-IN", kok: "kok-IN", ne: "ne-NP", sd: "sd-IN", mni: "mni-IN", brx: "brx-IN" };
    speak(text, { rate, voiceURI, language: locales[voice.language] ?? "en-IN", onEnd: () => setSpeaking(false) });
  };

  async function send(text = input) {
    const content = text.trim();
    if ((!content && !attachment) || loading) return;
    const file = attachment;
    if (file && file.size > 8 * 1024 * 1024) return flash("Choose a file smaller than 8 MB for analysis.");
    const allowedImage = ["image/jpeg", "image/png", "image/webp"];
    const allowedVideo = ["video/mp4", "video/webm", "video/quicktime"];
    if (file && ![...allowedImage, ...allowedVideo].includes(file.type)) return flash("Choose a JPG, PNG, WEBP, MP4, MOV, or WEBM file.");
    if (file?.type.startsWith("video/") && file.size > 8 * 1024 * 1024) return flash("Video analysis is limited to 8 MB per clip.");
    const userMsg: ChatMessage = { id: uid(), role: "user", content: `${content || `Analyze this ${file?.type.startsWith("video/") ? "video" : "image"}.`}${file ? `\n[Attached: ${file.name}]` : ""}`, createdAt: Date.now() };
    if (file && attachmentUrl) setMessageMedia((items) => ({ ...items, [userMsg.id]: { url: attachmentUrl, type: file.type, name: file.name } }));
    setAttachmentUrl(null);
    const history = [...messages, userMsg];
    setMessages(history);
    setInput("");
    setAttachment(null);
    setLoading(true);
    try {
      const media = file ? { mimeType: file.type, data: await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
        reader.onerror = () => reject(new Error("Could not read that file. Please choose it again."));
        reader.readAsDataURL(file);
      }) } : undefined;
      const reply = await askAI(history, media);
      setMessages((m) => [...m, { id: uid(), role: "assistant", content: reply, createdAt: Date.now() }]);
      if (autoSpeak) say(reply);
    } catch (e) {
      const msg = getAIErrorMessage(e);
      setMessages((m) => [...m, { id: uid(), role: "system", content: msg, createdAt: Date.now() }]);
    } finally {
      setLoading(false);
    }
  }

  function toggleMic() {
    if (listening) { recRef.current?.stop(); return; }
    const rec = getRecognition();
    if (!rec) return flash("Voice input isn't supported here. Try Chrome on Android.");
    const locales: Record<string, string> = { te: "te-IN", hi: "hi-IN", ta: "ta-IN", kn: "kn-IN", ml: "ml-IN", bn: "bn-IN", mr: "mr-IN", gu: "gu-IN", pa: "pa-IN", ur: "ur-PK", or: "or-IN", as: "as-IN", sa: "sa-IN", ks: "ks-IN", kok: "kok-IN", ne: "ne-NP", sd: "sd-IN", mni: "mni-IN", brx: "brx-IN" };
    rec.lang = locales[voice.language] ?? "en-IN";
    rec.interimResults = true;
    rec.onresult = (ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => {
      setInput(Array.from(ev.results).map((r) => r[0].transcript).join(""));
    };
    rec.onerror = (ev: { error: string }) =>
      flash(ev.error === "not-allowed" ? "Microphone permission was denied." : `Mic error: ${ev.error}`);
    rec.onend = () => setListening(false);
    recRef.current = rec;
    setListening(true);
    rec.start();
  }

  function toggleSpeaker() {
    if (speaking) { stopSpeaking(); setSpeaking(false); return; }
    const last = [...messages].reverse().find((m) => m.role !== "user");
    if (!last) return flash("Nothing to read aloud yet.");
    say(last.content);
  }

  function clearChat() {
    stopSpeaking();
    setMessages([]);
    setMessageMedia({});
    sessionStorage.removeItem(SESSION_KEY);
  }

  const coreState = !textMode && callActive ? voice.state === "speaking" ? "speaking" : voice.state === "thinking" || voice.state === "connecting" ? "thinking" : voice.state === "listening" ? "listening" : "idle" : loading ? "thinking" : listening ? "listening" : speaking ? "speaking" : "idle";
  const iconBtn = "grid size-11 shrink-0 place-items-center rounded-full glass text-primary transition hover:neon-box active:scale-95";

  return (
    <div className="mx-auto flex h-[100dvh] max-w-2xl flex-col px-3 pb-[max(env(safe-area-inset-bottom),12px)] pt-3">
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button onClick={clearChat} aria-label="Clear chat" className={iconBtn}><Trash2 className="size-5" /></button>
          <button onClick={() => setShowAbout(true)} aria-label="About the creator" className={iconBtn}><Info className="size-5" /></button>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold tracking-widest glass ${AI_CONNECTED ? "text-primary" : "text-warning"}`}>
          {aiReady === null ? "● CHECKING…" : AI_CONNECTED ? "● GEMINI ONLINE" : "● AI NOT CONNECTED"}
        </span>
        <button onClick={() => setShowSettings(true)} aria-label="Settings" className={iconBtn}><Settings className="size-5" /></button>
      </header>

      <div className="mt-3 flex items-center justify-between gap-2">
        <select aria-label="Conversation language" value={voice.language} onChange={(e) => voice.changeLanguage(e.target.value)} className="min-w-0 flex-1 rounded-lg border bg-muted px-3 py-2 text-base text-foreground">
          {voiceLanguages.map(l => <option value={l.code} key={l.code}>{l.label}</option>)}
        </select>
        <Button variant="ghost" className="shrink-0 text-primary" onClick={() => { if (!textMode) voice.end(); setTextMode(!textMode); }}>
          {textMode ? <AudioLines /> : <MessageSquare />}{textMode ? "Voice" : "Text"}
        </Button>
      </div>

      <section className={`${voice.videoEnabled ? "py-1" : "py-4"} text-center`}>
        <Core state={coreState} compact={voice.videoEnabled} />
        <h1 className={`font-display font-black tracking-[0.2em] neon-text ${voice.videoEnabled ? "mt-1 text-xl" : "mt-4 text-3xl sm:text-4xl"}`}>VARSHITH AI</h1>
        <p className="mt-1 text-sm tracking-widest text-muted-foreground uppercase">Your Personal AI Assistant</p>
        <p className="mt-1 h-4 text-xs text-primary/80">
          {coreState === "thinking" ? "Processing…" : coreState === "listening" ? "Listening…" : coreState === "speaking" ? "Speaking…" : ""}
        </p>
      </section>

      {!textMode && <section className={`flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto text-center ${voice.videoEnabled ? "gap-2 py-1" : "gap-4 py-3"}`}>
        <video ref={voice.videoPreview} autoPlay playsInline muted aria-label="Live camera preview" className={voice.videoEnabled ? "aspect-video max-h-32 w-full max-w-xs rounded-lg border border-primary/40 object-cover" : "hidden"} />
        {voice.videoEnabled && <p className="-mt-2 text-xs text-primary/80">Live camera · {voice.cameraFacing === "user" ? "Front" : "Rear"} camera</p>}
        <p role="status" aria-live="polite" className="shrink-0 text-sm font-semibold text-primary">{voice.state === "idle" ? "Ready for conversation" : voice.state === "connecting" ? "Connecting…" : voice.state === "paused" ? "Conversation paused" : voice.muted ? "Microphone muted" : `${voice.state.charAt(0).toUpperCase()}${voice.state.slice(1)}…`}</p>
        {!callActive ? <div className="flex shrink-0 items-center gap-3">
          <Button onClick={() => { stopSpeaking(); setSpeaking(false); void voice.start(); }} className="size-20 rounded-full neon-box" aria-label="Start voice conversation" title="Start voice conversation"><Phone className="size-8" /></Button>
          <Button onClick={() => { stopSpeaking(); setSpeaking(false); void voice.start(true); }} className={iconBtn} aria-label="Start live video call" title="Start live video call"><Camera className="size-5" /></Button>
        </div> :
          <div className="flex shrink-0 items-center gap-3">
            <Button onClick={voice.toggleMute} aria-label={voice.muted ? "Unmute microphone" : "Mute microphone"} title={voice.muted ? "Unmute microphone" : "Mute microphone"} className={iconBtn}>{voice.muted ? <MicOff /> : <Mic />}</Button>
            <Button onClick={voice.togglePause} aria-label={voice.state === "paused" ? "Resume conversation" : "Stop speaking and pause"} title={voice.state === "paused" ? "Resume conversation" : "Stop speaking and pause"} className={iconBtn}>{voice.state === "paused" ? <Play /> : <Pause />}</Button>
            {voice.videoEnabled && <Button onClick={() => void voice.switchCamera()} disabled={voice.cameraSwitching} aria-label={`Switch to ${voice.cameraFacing === "user" ? "rear" : "front"} camera`} title={`Switch to ${voice.cameraFacing === "user" ? "rear" : "front"} camera`} className={iconBtn}><SwitchCamera /></Button>}
            <Button onClick={voice.end} aria-label="End conversation" title="End conversation" className="size-11 rounded-full bg-destructive text-background"><PhoneOff /></Button>
          </div>}
        <p className="max-w-sm break-words text-base text-muted-foreground" aria-live="polite">{voice.caption}</p>
        {voice.error && <p role="alert" className="max-w-sm text-sm text-warning">{voice.error}</p>}
      </section>}

      {textMode && <main className="glass flex-1 space-y-3 overflow-y-auto rounded-2xl p-3">
        {messages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-muted-foreground">
            <AlertTriangle className="size-6 text-warning" />
            <p className="max-w-xs text-sm">{AI_CONNECTED ? "Gemini is connected. Ask me anything." : "Interface ready. No AI model is connected yet, so replies will not be generated until one is added."}</p>
          </div>
        )}
        {messages.map((m) => (
          <div key={m.id} className={`flex animate-msg ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            <div
              className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-2 text-base leading-snug ${
                m.role === "user"
                  ? "rounded-br-sm bg-primary text-primary-foreground neon-box"
                  : m.role === "system"
                    ? "rounded-bl-sm border border-warning/50 bg-muted text-warning"
                    : "rounded-bl-sm border border-primary/40 bg-muted"
              }`}
            >
              {m.role === "system" && <span className="mb-1 block text-xs font-bold tracking-widest">SYSTEM NOTICE</span>}
              {messageMedia[m.id]?.type.startsWith("image/") && <img src={messageMedia[m.id]?.url} alt={`Uploaded ${messageMedia[m.id]?.name ?? "image"}`} className="mb-2 max-h-64 max-w-full rounded-lg object-contain" />}
              {messageMedia[m.id]?.type.startsWith("video/") && <video src={messageMedia[m.id]?.url} controls playsInline className="mb-2 max-h-64 max-w-full rounded-lg" aria-label={`Uploaded ${messageMedia[m.id]?.name ?? "video"}`} />}
              {m.content}
            </div>
          </div>
        ))}
        {loading && (
          <div className="flex items-center gap-2 text-sm text-primary"><Loader2 className="size-4 animate-spin" /> Thinking…</div>
        )}
        <div ref={endRef} />
      </main>}

      {notice && <p role="alert" className="mt-2 rounded-lg border border-destructive/50 bg-muted px-3 py-2 text-sm text-destructive">{notice}</p>}

      {textMode && <form onSubmit={(e) => { e.preventDefault(); send(); }} className="mt-3 flex items-center gap-2">
        <input ref={imageInputRef} type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" className="hidden" aria-label="Choose a photo from Gallery" onChange={(e) => { selectFile(e.target.files?.[0] ?? null); e.currentTarget.value = ""; }} />
        <input ref={videoInputRef} type="file" accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov" className="hidden" aria-label="Choose a video from Gallery" onChange={(e) => { selectFile(e.target.files?.[0] ?? null); e.currentTarget.value = ""; }} />
        <button type="button" onClick={() => imageInputRef.current?.click()} aria-label="Add photo" title="Add photo" className={iconBtn}><ImagePlus className="size-5" /></button>
        <button type="button" onClick={() => videoInputRef.current?.click()} aria-label="Add video" title="Add video" className={iconBtn}><Video className="size-5" /></button>
        <button type="button" onClick={toggleMic} aria-label={listening ? "Stop listening" : "Speak"} className={`${iconBtn} ${listening ? "neon-box bg-primary text-primary-foreground" : ""}`}>
          {listening ? <MicOff className="size-5" /> : <Mic className="size-5" />}
        </button>
        {attachmentUrl && attachment && <button type="button" onClick={() => selectFile(null)} className="max-w-24 truncate text-xs text-primary" aria-label="Remove attachment">{attachment.name} ×</button>}
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={attachment ? `${attachment.name} — add a question…` : "Type a message…"}
          className="glass min-w-0 flex-1 rounded-full px-4 py-3 text-base outline-none focus:neon-box"
        />
        <button type="button" onClick={toggleSpeaker} aria-label={speaking ? "Stop speaking" : "Read last reply"} className={iconBtn}>
          {speaking ? <VolumeX className="size-5" /> : <Volume2 className="size-5" />}
        </button>
        <button type="submit" disabled={(!input.trim() && !attachment) || loading} className="flex h-11 shrink-0 items-center gap-1 rounded-full bg-primary px-4 font-display text-xs font-bold tracking-widest text-primary-foreground neon-box transition active:scale-95 disabled:opacity-40">
          <Send className="size-4" /><span className="hidden min-[380px]:inline">SEND</span>
        </button>
      </form>}

      {showSettings && (
        <div className="fixed inset-0 z-50 grid place-items-end bg-background/80 p-3 backdrop-blur-sm sm:place-items-center" onClick={() => setShowSettings(false)}>
          <div className="glass w-full max-w-md animate-msg space-y-4 rounded-2xl p-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg tracking-widest neon-text">SETTINGS</h2>
              <button onClick={() => setShowSettings(false)} aria-label="Close settings" className={iconBtn}><X className="size-5" /></button>
            </div>
            <label className="flex items-center justify-between text-base">
              Auto-speak replies
              <input type="checkbox" checked={autoSpeak} onChange={(e) => setAutoSpeak(e.target.checked)} className="size-5 accent-primary" />
            </label>
            <label className="block text-base">
              Speech speed: {rate.toFixed(1)}×
              <input type="range" min={0.5} max={2} step={0.1} value={rate} onChange={(e) => setRate(+e.target.value)} className="mt-2 w-full accent-primary" />
            </label>
            <label className="block text-base">
              Voice
              <select value={voiceURI} onChange={(e) => setVoiceURI(e.target.value)} className="mt-2 w-full rounded-lg border bg-muted p-2 text-foreground">
                <option value="">Default</option>
                {voices.map((v) => <option key={v.voiceURI} value={v.voiceURI}>{v.name} ({v.lang})</option>)}
              </select>
            </label>
            <button onClick={() => say("Voice systems online. This is VARSHITH AI.")} className="w-full rounded-full border border-primary/50 py-2 text-primary">Test voice</button>
            <div className="rounded-lg border border-warning/40 bg-muted p-3 text-sm text-warning">
              {AI_CONNECTED ? "AI brain: Google Gemini (free tier) connected." : "AI brain: not connected. Add your Gemini key to enable real answers."}
            </div>
          </div>
        </div>
      )}

      <AboutCreator open={showAbout} onClose={() => setShowAbout(false)} />
    </div>
  );
}
