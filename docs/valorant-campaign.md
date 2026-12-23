# PlayBound VALORANT campaign

## Draft for the Riot Developer Portal

**Product** — PlayBound, a multiplayer game and event platform at [playbound.club](https://playbound.club).

**Requested use** — We are requesting production VALORANT match API access and a Riot Sign On client for a three-map custom-game campaign. Ten players opt in and play as two fixed teams of five on Ascent, Bind and Haven. We use completed match data to record each map winner, keep a running series score and show the players their campaign history. PlayBound does not host VALORANT servers, operate the custom lobby or give in-game advice.

**Review links**

- [Interactive walkthrough](https://playbound.club/events/riot) shows the opt-in disclosure, fictional teams, a ready lobby and a sample result. No account is needed to explore it.
- [After the buy round](https://playbound.club/events/campaigns/series-valorant) shows the three maps, team briefings and a fictional illustrated recap.
- [Events](https://playbound.club/events?filter=campaign), [privacy policy](https://playbound.club/privacy) and [terms](https://playbound.club/terms).

**Player flow** — Each player signs in to PlayBound and explicitly agrees to public campaign results before being redirected to Riot. PlayBound verifies their identity through Riot Sign On. We require ten unique linked accounts before the party leader can select a region and create the campaign. All ten players must check in for each map. The party creates a Standard custom lobby in VALORANT and plays the assigned map on the displayed teams.

**Data use** — The server uses the authorization code to fetch the consenting player's identity from `/riot/account/v1/accounts/me`. The link stores their PlayBound user ID, Riot PUUID and consent date. We do not persist the OAuth access token or ask for a Riot password. The callback is `https://playbound.club/api/auth/riot`.

After all players check in, we poll the first linked player's VAL-MATCH-V1 match list once per minute for up to three hours. We check up to three recent match IDs per poll. Only a completed unranked Standard custom game matching the time window, map, ten linked PUUIDs and assigned teams can score. The campaign stores the match ID, map, build when available, time, outcome and kills and deaths per PlayBound participant. Anyone with the campaign link can see the PlayBound names, teams and stats. The public preview uses fictional players. We provide no opponent scouting, live overlays or user-submitted scores.

Players can remove their link at [account setup](https://playbound.club/events/riot). Unlinking deletes the identifier mapping and stops future checks with that roster. Previously saved results remain in the campaign history.

## Release checklist for PlayBound

1. Check existing products and application messages in the [Riot Developer Portal](https://developer.riotgames.com/). If no application is pending, review the draft above against Riot's [VALORANT requirements](https://developer.riotgames.com/docs/valorant) and [general policies](https://developer.riotgames.com/policies/general), including the required product notice, before submission.
2. Register the exact callback above for a client using client secret basic authentication. Configure `RIOT_CLIENT_ID`, `RIOT_CLIENT_SECRET`, `RIOT_VAL_API_KEY` and `RIOT_REDIRECT_URI` in the deployment's server-side environment. Never paste credentials into chat, tickets, public variables or Git. Redeploy after configuration.
3. Verify Riot sign-in, cancellation, duplicate account rejection and unlinking on the approved origin. Confirm the correct region, the availability of custom match history and the response fields using ten consenting accounts in a controlled pilot. Use a party that can seat ten players. A successful configuration check alone cannot validate the credentials or game data.
4. Check the result after a refresh, replay protection, correct teams and map, then continue to Bind and Haven. Confirm that unlinking blocks the next check. Keep new starts closed until the pilot is approved. The [campaign switches](https://playbound.club/admin/events#campaigns) control public availability independently of the preview.

The automated tests use simulated Riot responses and an ephemeral database. They create no real matches, login sessions or player records.
