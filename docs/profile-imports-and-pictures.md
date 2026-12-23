# Platform achievements and profile pictures

## Import achievements

Sign in and open **My profile → Connected accounts**. On the website, choose **Add games** beside **Epic, GOG and more**, then **Import achievements**. In the launcher, open **Platform achievements** and choose **Import from Playnite or Heroic**.

Steam and RetroAchievements can sync directly. On the website, choose **Connect** beside the service or **Manage** to change an existing connection.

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

## Customize your profile

Click the camera on **Profile** to pick a picture, or use **Edit profile** to change your name and picture together. The launcher and your public player page link to this editor. Preview the crop, adjust its position for a non-square image, then choose **Save changes**. You can discard the upload to save only the username. **Remove picture** takes effect when you save.

PlayBound accepts still JPEG, PNG and WebP files up to 4 MB, at least 64 pixels on each side and up to 16 megapixels. It limits uploads to eight per hour per account. It rotates the image, crops it, flattens transparency, strips metadata and encodes a single 320 × 320 WebP. Only that WebP goes to Nucleas. The request omits the filename, account details and original image.

## Automatic screening and removal

Deploy the Nucleas webhook at `/api/webhooks/playbound-avatar` first. Both deployments use the existing `NUCLEAS_ROUNDUP_SECRET`. Nucleas needs an enabled local_remote credential for `https://llm.rogly.net/v1/chat/completions` and an eligible free vision model. No new provider key or paid fallback is used. The Nucleas handler uses the shared Rogly scheduler and does not store pictures or model responses.

The model checks for sexual content, graphic violence, hate symbols, threats and abuse. Automated decisions can be wrong. Only a complete SAFE response matching the picture digest allows publication. A blocked upload, ambiguous answer, timeout or missing configuration leaves the previous username and picture intact. There is no pending queue.

Full admins can open an uploaded picture in **Admin → Users** and choose **Remove picture**. Confirmation removes only that revision, records the action, and sends the owner an in-app notification linking to the editor. This uses a MongoDB transaction and requires replica set or sharded cluster support. A player removing their own picture receives no warning.
