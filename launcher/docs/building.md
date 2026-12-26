# Building PlayBound Launcher

This document describes how to compile the PlayBound launcher for Windows, macOS, and Linux.

## Windows

### Prerequisites
- Node.js
- `npm install` inside the `launcher/` directory
- Visual Studio Build Tools with Desktop development with C++, including x86 MSVC and a Windows SDK. The build compiles the setup theme for electron-builder’s 32-bit Unicode NSIS engine, even on 64-bit PCs.

### Previewing Windows Setup

From `launcher/`, run `node scripts/preview-setup.js --render` with electron-builder’s NSIS tools in the local build cache. The fixture uses the assisted wizard with an empty payload and saves four PNGs under `nsis/bin/preview/`. It does not sign, install or open the launcher. Production builds compile a separate DLL without preview behavior.

Windows setup uses `assets/setup-horizon.png`. Run `node scripts/setup-horizon.js` after changing the wordmark or launcher icons. The generator uses the platform dependencies. The normal build uses the checked-in banner. The welcome screen uses the same logo and icons directly.

### Compiling
To build the Windows executable:
```bash
npm run dist:dev # Unsigned build for testing
npm run dist:prod # Signed production build
```
This produces `PlayBound-Setup-<version>.exe` in the `dist/` directory.

## macOS

### Prerequisites
- Node.js on a macOS machine
- `npm install` inside the `launcher/` directory

### Compiling
To build the macOS universal binary (Apple Silicon + Intel):
```bash
npm run dist:mac
```
This produces a DMG file in the `dist/` directory.

CI: `.github/workflows/build-macos.yml` builds and uploads on pushes that touch `launcher/**`.

### Code Signing & Notarization
To sign and notarize the macOS build, you need to set the following environment variables before building:
- `APPLE_ID`: Your Apple ID email (e.g., `developer@playbound.gg`)
- `APPLE_APP_SPECIFIC_PASSWORD`: App-specific password generated in appleid.apple.com
- `APPLE_TEAM_ID`: Your Apple Developer Team ID
- `CSC_LINK` (Optional): Path or base64 of your code signing certificate
- `CSC_KEY_PASSWORD` (Optional): Password for your code signing certificate

When these are set, `electron-builder` will automatically attempt to code sign and notarize the application. Notarization is required for users to launch the application without seeing a gatekeeper warning.

## Linux

### Prerequisites
- Node.js on a Linux machine (or GitHub Actions `ubuntu-latest`)
- `npm install` inside the `launcher/` directory

### Compiling
To build the Linux AppImage (x64):
```bash
npm run dist:linux
```
This produces `PlayBound-Linux-<version>.AppImage` in the `dist/` directory.

Upload:
```bash
cd ../platform
npm run upload:launcher -- --linux --promote-prod
```

CI: `.github/workflows/build-linux.yml` builds the AppImage and uploads to Vercel Blob (admin + production aliases) whenever `launcher/**` changes on `main`.

### Running the AppImage
```bash
chmod +x PlayBound-Linux-*.AppImage
./PlayBound-Linux-*.AppImage
```

## Architecture

The launcher uses a capability-based architecture in `launcher/platform` (`windows.js`, `macos.js`, `linux.js`). Prefer platform modules over sprinkling `process.platform` checks throughout the codebase.
