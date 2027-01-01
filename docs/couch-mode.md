# Couch Mode

PlayBound handles phone input. Rubylight 8.3.1 and Nightjar 8.3.1 handle game streaming. See [Remote Play](remote-play.md) for pairing and friend access.

## Phone join rule

Never ask someone to type a long URL on a phone. Always:

1. **QR** on the host screen, or  
2. **Short entry:** open `playbound.club/c` and type the room code (Jackbox-style).

Deep links / QR targets use the short path `playbound.club/c/CODE`. Legacy `/controller/CODE` still works.

## Quick start

### From Play (single-player or local)

1. Install a **controller-supported** game in the launcher.
2. Click **Play**. When the game supports a controller, choose:
   - **Play normally** — keyboard/mouse or a pad already on this PC
   - **Use phone as controller** — optional; scan the QR (or `playbound.club/c` + code), then play
3. You do **not** need to open Controllers / Couch Mode first.

### Connect party (online multiplayer for local co-op)

1. Create a party on a couch-only game (e.g. Streets of Rage Remake, TMNT, X-Men Arcade Remake).
2. The host starts the game, opens Rubylight and creates a private controller invitation under Guests.
3. Friends join through Rubylight. For local input only, pair a phone with the PlayBound code.
4. Host tip for SoR / OpenBOR: **Escape** (or Alt+F4) quits when menus hide a Quit button.

Local **Play** still offers the phone-controller popup when a game supports controllers — that flow is unchanged.

### Controllers page (local couch / spare phones)

1. Open **Controllers** in the PlayBound launcher.
2. Click **Start phone controllers** (Windows may ask once — choose Allow).
3. Friends **scan the QR**, or open `playbound.club/c` and enter the code — **no PlayBound account**.
4. Use **Touch** or **Physical pad** on the phone.
5. Launch the game. It should see standard Xbox pads.

No separate driver download. PlayBound bundles and installs what it needs.

## Input transport

The controller page uses a WebRTC data channel with platform signalling. Its LAN WebSocket fallback carries input only. The host authenticates controllers, assigns slots, neutralizes idle devices and forwards input through the virtual controller provider. Game video and audio never use this connection. Legacy game-view links lead to Rubylight guest setup.

## Bundled controller stack (Windows)

- **ViGEmBus** setup is vendored at `launcher/resources/vigem/` (pinned in `VERSION`) and shipped as `extraResources`.
- PlayBound Setup runs a silent install best-effort via [`launcher/nsis/installer.nsh`](../launcher/nsis/installer.nsh).
- If the driver is still missing (portable build, UAC declined), **Start Couch Mode** elevates and installs the bundled setup automatically (`ensureVigem.js`).
- Controller I/O uses bundled **PlayBound.VigemHost.ps1** + **Nefarius.ViGEm.Client.dll** (no node-gyp).
- `dist:dev` / `dist:prod` run `vendor-vigem.js` and `vendor-vigem-client.js` before electron-builder.

Maintainers: .NET SDK is optional (can build an alternate `PlayBound.VigemHost.exe`); PowerShell host is the default ship path.

## Proof game

SuperTuxKart (`supertuxkart`) is a good smoke test: local multiplayer, standard gamepad. Connect couch titles (SoR / TMNT / X-Men) prove phone input independently of Rubylight.

## Out of scope (later)

Miracast / AirPlay as a separate product path, Linux/macOS virtual pads, motion/golf profiles, OpenBOR engine netplay (optional subset), PlayBound Stick.
