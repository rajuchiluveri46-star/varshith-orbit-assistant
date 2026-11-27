<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Rules
- Text AI calls go through `askAI` in src/lib/ai.ts; native voice uses its dedicated session hook so text chat remains independent.
- Native conversational voice uses the Google Live SDK with server-minted, single-use, model-constrained ephemeral credentials; browser Web Speech stays available only in text mode, never as a substitute for audio-to-audio conversation.
- Permanent Gemini credentials are read only inside src/lib/gemini.functions.ts server handlers; native voice connects directly using single-use constrained ephemeral credentials, never GOOGLE_API_KEY.
- Pin a verified free-tier Gemini model and stop on provider errors without automatic model fallbacks or optional paid tools, to avoid silently changing cost eligibility.
- Voice sessions own microphone, playback and socket cleanup in a single hook; stop on hidden tabs, unmount and explicit End to prevent unintended audio capture.
- Native voice uses explicit activity boundaries after microphone energy detection; verified provider automatic detection missed recorded turns, so normalize to 16kHz PCM and flush each spoken turn after silence.
- Camera frames are resized and encoded in `src/lib/camera-frames.ts` so image capture stays isolated and independently testable.
