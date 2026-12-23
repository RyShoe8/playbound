# Multi Pass rollout

Multi Pass is a personal PlayBound membership. Players manage it at `/multi-pass`. Staff use `/admin/multi-pass`. The membership is independent of hosting invoices and dedicated server capacity.

| Guaranteed party slots | Monthly USD | Stripe price variable |
| --- | --- | --- |
| 4 | $5 | `STRIPE_MULTI_PASS_4_PRICE_ID` |
| 8 | $9 | `STRIPE_MULTI_PASS_8_PRICE_ID` |
| 12 | $12 | `STRIPE_MULTI_PASS_12_PRICE_ID` |
| 16 | $15 | `STRIPE_MULTI_PASS_16_PRICE_ID` |

A pass covers its slots even when the community pool has none left. The holder counts toward the guarantee. With up to eight available community slots, these passes allow parties of up to 12, 16, 20 or 24 players, subject to game and room limits. Only the largest pass applies. Existing $13 subscriptions for 12 slots retain their original price until a plan change.

## The buying page

People select their group size and decide whether to guarantee everyone or rely on available community slots. Picking games checks capacity without changing the recommendation. The practice party runs in the browser and saves nothing (`src/lib/multiPass/partyDemo.ts`). The public page is enabled by `multiPassPublic` in `src/lib/multiPass/visibility.ts`. Opening sales also requires `MULTI_PASS_ENROLLMENT=1`, saved prices and **Allow new sales** in `/admin/multi-pass`. When visibility is off, preview builds show the page with checkout disabled.

A game's party size comes from its catalog player limit. A game with no limit set counts as 8, the same as in the party picker, so fill those in to show it as playing bigger.

## Use PlayBound’s existing Stripe integration

1. In `/admin/multi-pass`, select **Check configuration**. Verify the account mode before making changes. The page uses PlayBound’s existing Stripe credentials, signed hosting webhook and customer portal. No second Stripe connection is required. Run the acceptance checks in staging with test mode first.
2. With sales closed, select **Prepare missing prices**. This uses saved price IDs and the optional environment variables above, reuses matching Multi Pass lookup keys and creates only missing prices in the displayed mode. During the four-tier rollout the old $13 price is retained for existing subscriptions and a new $12 price is used for new purchases. It saves the resulting IDs without starting subscriptions. If existing prices were created manually, save their IDs in **Billing settings** first. The dashboard takes precedence over environment variables.
3. Recheck configuration. The shared webhook at `/api/hosting/stripe-webhook` should receive checkout.session.completed, checkout.session.expired, customer.subscription.created, customer.subscription.updated, customer.subscription.deleted, invoice.paid and invoice.payment_failed. Keep all existing hosting events enabled. The check reads the endpoint registration and detects the presence of the signing secret. Confirm actual delivery with a test checkout. The redirect alone grants no access. The default billing portal should support invoices and payment method updates. Use `STRIPE_MULTI_PASS_PORTAL_CONFIG` only if a dedicated configuration is needed.
4. Reuse PlayBound’s `CRON_SECRET`. The Vercel job calls `GET /api/cron/multi-pass` every ten minutes with bearer authentication. It revisits up to 20 of the oldest checkout and subscription snapshots per run. Monitor non-2xx responses and adjust throughput as membership grows. Webhooks remain the primary update mechanism.
5. Set `MULTI_PASS_ENROLLMENT=1` and enable enrollment and the intended prices in admin only after testing. Production requires live Stripe keys. To pause sales, disable enrollment and retain webhooks, reconciliation and access to billing for existing subscribers.

## Publish a PlayBound Exclusive

- Use the catalog editor's Multi Pass exclusive setting on a PlayBound-controlled game. Configure a direct ZIP installer with the executable hint, platform support and launch arguments. Use PlayBound installer recipes for named editions.
- Keep packages private in `MULTI_PASS_BUCKET` in `MULTI_PASS_REGION` (default us-east-1). Allow the server's AWS identity to read only the required objects. Use `exclusive/<game-slug>/<base-or-edition-slug>/<win32|darwin|linux>.zip`. Use `base` for the original build. Verify each advertised OS and edition has an object. Keep public URLs, credentials and presigned links out of the catalog. Remove old public copies before changing an existing game's designation.
- In **PlayBound Exclusives**, run **Check packages** for each game. The report shows the expected storage path and file size for each advertised desktop platform on the original and each public active edition. Review installer warnings and missing or inaccessible objects. The check reads object metadata only. It cannot validate the ZIP contents, start the game or verify that anonymous bucket access is blocked. Test a real install on each supported platform.
- Download requests verify object metadata after the account check. Missing objects, inaccessible objects and files smaller than a ZIP header produce an unavailable response. Signed downloads expire after five minutes. The updated launcher checks online at install and play. This cannot revoke a previously downloaded binary or prevent execution outside PlayBound. Saves and installed data remain in place. Distribute the updated launcher before publishing restricted games.
- Record permanent purchases in admin with a verified order reference. Existing purchases need to be recorded before enabling restrictions. A bookmark, imported store match or local install never unlocks an exclusive package.
- Use the server component `AdPlacement` around any future ad provider, including script tags. The site currently has no third-party ad loader. The account endpoint also returns `showAds`. The public badge lookup returns matching usernames and active product icons only.

## Acceptance checks

- Test a new checkout, duplicate requests, webhook replay, failed initial payment, a prorated upgrade with payment confirmation, a downgrade at renewal, cancellation, resumption and failed renewal. Default grace is three days after the last paid period. Verify a complimentary grant and revocation independently.
- Have two members join a party. Only the largest eligible bonus applies. Confirm lower game limits, the absence of forced removals when a pass leaves and no change to dedicated hosting limits.
- Check profile, discussion, roster and party badges after account refresh. Check that an expired member loses the included library entry and retains separate purchases.
- Verify that exclusives have no zero-price offers in game and collection structured data. Check the party action for a free game, an unowned paid game, a saved-only game, a matched Steam/GOG/Epic import, an independent free edition and a release requiring commercial assets. Test both the website and launcher. Store matching needs the corresponding IDs in the catalog.
