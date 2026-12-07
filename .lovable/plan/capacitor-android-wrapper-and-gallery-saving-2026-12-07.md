# Capacitor Android wrapper and Gallery saving

## Goal
Keep the existing VARSHITH AI website and lobby intact while adding an Android app shell that can save real media outputs into the phone’s shared Gallery.

## What will be added
- Add Capacitor Android support for the existing hosted VARSHITH AI site, using a stable app name and package ID.
- Add a native Kotlin MediaStore plugin that saves JPEG, PNG, and WEBP images to `Pictures/VARSHITH AI`, and MP4 videos to `Movies/VARSHITH AI`.
- Transfer large files in bounded chunks, report progress/results, and clean up incomplete MediaStore entries after failures.
- Expose a typed browser-side save helper for actual image/video output blobs. Do not add save buttons until real generated media exists; the current free-only AI setup does not generate edited media.
- Document how to sync the Android project, open it in Android Studio, create a debug APK, and create a signed release build.

## Technical details
- Load the existing published website over HTTPS so its server functions continue to run and permanent API credentials stay server-side; this wrapper therefore needs an internet connection.
- Use Android MediaStore `RELATIVE_PATH` and pending-file publication on Android 10+. Do not request broad media-read or all-files access. If legacy Android support is retained, request only `WRITE_EXTERNAL_STORAGE` on Android 9 and earlier; camera and microphone permissions are needed for existing live calls.
- Keep native plugin sources in the generated Android project and register the plugin with Capacitor. Keep the existing web lobby and chat UI unchanged.
- Validate the JavaScript helper with focused tests and run the existing web tests/build. Android compilation and Gallery behavior require Android Studio/SDK and a physical phone, which are not installed or connected in this workspace.

## Constraints
- No paid image/video-generation calls or billing changes.
- No compiled APK can be produced in this workspace without Android build tools; provide exact local build steps instead.