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
- AI calls go through `askAI` in src/lib/ai.ts only; swap its body to connect a model, so the UI never changes.
- Native conversational voice uses the Google Live SDK with server-minted, single-use, model-constrained ephemeral credentials; browser Web Speech stays available only in text mode, never as a substitute for audio-to-audio conversation.
- Gemini is called only from src/lib/gemini.functions.ts (server function); GOOGLE_API_KEY stays server-side.
- Pin a verified free-tier Gemini model and stop on provider errors without automatic model fallbacks or optional paid tools, to avoid silently changing cost eligibility.
- Voice sessions own microphone, playback and socket cleanup in a single hook; stop on hidden tabs, unmount and explicit End to prevent unintended audio capture.
