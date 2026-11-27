# VARSHITH AI live camera and media workflows

## Goal
Extend the existing app without changing the VARSHITH AI lobby, branding, colors, layout, animation, chat, or voice behavior.

## What will be added
- Add a live camera-call entry within the existing secondary controls, using the current Gemini Live session for microphone audio and periodic camera frames. Include a local camera preview, front/rear switching, existing mute/end behavior, clear connection states, and camera/microphone error handling.
- Preserve the existing photo/video upload analysis. Do not label analysis as editing or add nonfunctional edit/download controls.
- Keep actual image/video generation out of scope unless paid-model use is explicitly approved. The currently pinned free chat model does not return edited media.
- For any real media outputs that become available, use browser download/share behavior. Exact `Pictures/VARSHITH AI` and `Movies/VARSHITH AI` placement requires native Android wrapper code; the current project is a web app.

## Technical details
- Reuse the existing server-minted, single-use Gemini Live credential; never expose `GOOGLE_API_KEY` to browser code.
- Extend the current voice-session hook to own camera, microphone, playback, frame streaming, camera switching, and cleanup together.
- Keep camera frame capture local and bounded; send frames through the existing Live session and stop all media tracks on end, tab hide, or unmount.
- Validate camera frame input and permission failures with focused tests, then exercise the browser call with a camera source. Physical Android behavior and native Gallery saving remain unverified without a device and wrapper project.

## Not included without further approval/source
- Paid image or video generation/editing calls.
- Native Android MediaStore integration or guaranteed Gallery folder placement.