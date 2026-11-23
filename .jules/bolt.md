# Bolt's Journal - Touchdown Tales Bot

## [11-23-26] - Intl.DateTimeFormat instantiation in hot paths
**Learning:** The `easternDate()` function creates a new `Intl.DateTimeFormat` instance on every call, and `mondayGames()` creates one for each game lacking a `weekday` field. These formatters are expensive to construct and are called repeatedly during schedule processing and Telegram command handling.
**Action:** Memoize `Intl.DateTimeFormat` instances at module level. Reuse the same formatter for `America/New_York` date formatting and `UTC` weekday detection.

## [11-23-26] - Multiple filter/sort passes in selectMondayNightGames
**Learning:** `selectMondayNightGames()` makes 6 passes over the monday games array: 1 for `mondayGames()`, then 5 more filter/sort operations. For a typical season (~272 games, ~17 Monday games), this is minor but wasteful.
**Action:** Combine into a single pass that categorizes games into current/upcoming/completed buckets, then select the appropriate bucket.

## [11-23-26] - Multiple filter/sort passes in formatScores
**Learning:** `formatScores()` filters the team's games array twice (completed + upcoming) with separate sorts. Can be done in one pass with a single sort.
**Action:** Single pass categorization with one sort per category.