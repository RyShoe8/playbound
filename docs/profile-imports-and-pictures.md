# Platform achievements and profile pictures

## Import achievements

Sign in and open **My profile → Other platforms → Platform achievements** on the website or in the launcher. Steam and RetroAchievements also have their existing direct lookups.

### Playnite

1. Install SuccessStory and PlayBound Library 1.2 in Playnite. Download the PlayBound extension from **How to export achievements**.
2. Configure the platforms you use in SuccessStory and refresh their achievements. Availability depends on the provider, game, account and privacy settings.
3. In Playnite choose **Extensions → PlayBound → Export achievements for PlayBound**. The exporter reads SuccessStory’s public cache interface and skips ignored games, manually entered sets and games without a source or cached awards. It hides the names of secret locked achievements.
4. Choose the exported JSON in PlayBound and click **Import achievements**. Repeat after refreshing SuccessStory when you want updated progress.

The exporter is separate from the library export. It writes game IDs, titles, store names and achievement names grouped by unlock state. It reads no provider passwords or access tokens. Playnite and SuccessStory must be running together for the export. To rebuild the bundled extension, run `dotnet build -c Release` in `launcher/integrations/playnite`.

### Heroic GOG

Open games in Heroic to populate the GOG achievement cache. In PlayBound select **gog_library.json** and **gog_achievements.json** together from Heroic’s **store_cache** directory. The importer matches GOG product IDs locally and sends only the matched titles, IDs and progress. Each local file can be up to 16 MB.

### Privacy and limits

Imports replace progress for the included stores. Other stores stay unchanged. **Remove import** clears all imported platform achievements and leaves game ownership, Steam stats, RetroAchievements and PlayBound medals unchanged. The combined limit is 4 MB of progress, 10,000 games and 100,000 achievements. On game pages only exact title matches with one entry per store are displayed. All imported games remain available on the private profile.

Imported progress is self-reported. It cannot award PlayBound medals or establish ownership. Sharing PlayBound stats with friends excludes the imported progress.

## Review profile pictures

Players submit pictures under **Profile → Account**. The launcher's **Account & alerts** section opens the web form. The server accepts still JPEG, PNG and WebP images up to 4 MB, with at least 64 pixels on each side and up to 16 million pixels. It rotates, center crops, strips metadata and encodes a single 320 × 320 WebP. The original upload is discarded.

Full admins review the oldest submissions first under **Admin → Community → Profile pictures**. Review the entire image and reject sexual content, graphic violence, hate symbols, harassment and exposed personal information. Approve only pictures suitable for public display. Decisions are recorded in the community audit log. Items remain private until human approval. There is no external image processing service or automatic approval.

A replacement does not affect the currently approved picture until approval. The player can cancel a pending review or remove the picture and submission together. Replacing or canceling an upload invalidates the previous review link. A rejected upload is discarded.
