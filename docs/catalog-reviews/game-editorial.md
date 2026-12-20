# Game editorial review

We reviewed 251 games in editorial-baseline-20261204.json and checked subsequent applied catalog waves for newer recommendations, including 37 additional games. The five game-editorial JSON files in platform/scripts/catalog-waves cover 242 games. They update 232 recommendations, add 159 optional verdict paragraphs and replace two hooks. Existing quality assessments and verdicts remain intact.

## How to review the copy

Read That One Thing, Our Verdict and Why We Picked It together. Give the reader a different reason to keep reading in each. The verdictHighlight field continues the verdict in the same voice. Pick the improvement with the most interesting consequence for this game. A good line can be about a friend getting the other arcade stick from across town or a controller being ready for the first lap. Leave the field empty when the existing verdict already says it.

Check playbound-features.json for platform and edition limits, the launcher feature index for automatic bindings and the current multiplayer adapters and hosting catalog for connection methods. Couch shares a local screen. Connect can provide private networking, direct joins or netplay depending on the game. Distinguish server rentals from party hosting. Attribute native support and community work to their creators.

## Publication

The export omits the existing quality bar verdicts. Compare the new paragraphs with live verdicts for overlap as access permits. Confirm the feature is still offered on the relevant edition. Run the gameEditorialWaves test from platform for offline schema and capability checks. These checks cannot establish current production copy, hosting availability or live multiplayer behavior.

The first batch is queued in platform/scripts/catalog-wave.pending.json. Only this file triggers the catalog action on a push to main. After the action succeeds and clears the file, review the next numbered batch and place its contents in the pending file for a separate push. If a record changed, review the current wording and reconcile the change before retrying. Keep the previous-value checks intact.
