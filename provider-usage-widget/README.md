# Provider usage HUD

A floating card in the bottom-right corner of DeepSeek Harness that shows how
much of the selected API provider's official quota is used. It follows the
provider's own usage API instead of assuming every provider reports the same
windows.

## What it shows

- **OpenCode Go** — `GET https://opencode.ai/zen/go/v1/usage`: rolling, weekly,
  and monthly percentages with the provider's own reset times. The API reports
  percentages, not dollar amounts, so the card shows percentages.
- **Command Code** — `GET https://api.commandcode.ai/alpha/billing/credits`,
  `/alpha/usage/summary`, and `/alpha/billing/subscriptions`: 5-hour, weekly,
  and monthly percentages with reset times. The monthly cap is derived from
  remaining monthly credits plus credits used this billing period, because the
  credits endpoint does not return the cap directly. Remaining credits and the
  plan name are shown as facts.
- **OpenRouter** — `GET https://openrouter.ai/api/v1/key` and `/credits`:
  daily, weekly, and monthly spend, plus credit and key-limit facts.
- **DeepSeek** — the API-key route reads `GET https://api.deepseek.com/user/balance`;
  the signed-in **DeepSeek Account** route reads the Harness account service.
  Both show balance only, because those endpoints define no weekly or monthly
  period. The card follows the selected provider, so pick **DeepSeek Account**
  in its provider menu to see the signed-in account balance.
- **OpenAI-compatible gateways** — probes `/dashboard/billing/subscription` and
  `/dashboard/billing/usage`. If the gateway honors date ranges, the card shows
  this week and this month. If it returns the same lifetime total for every
  range, the card says so and shows a single lifetime figure.
- **Anything else** — the card states that no official usage endpoint is
  implemented. It does not fall back to local token estimates.

Weekly and monthly percentage windows are drawn as **7 and 30 segments** (the
monthly count follows the provider's actual period, so Command Code shows 31).
The shapes show how many shares of the quota are used at a glance: a week with 24%
fills about 1.7 of 7 segments, a month with 12% fills about 3.6 of 30. The row
label says `7 份` / `30 份` so the split is explicit, while the exact percentage
stays beside it. The cells are proportional shares of the provider's quota, not
a per-day history — the provider API returns only a cumulative percentage and a
reset time.

## Use it

The card appears in the bottom-right corner. Drag its header to move it;
collapse it with the minus button into a small pill. The refresh button reads
the provider again; otherwise the card refreshes once a minute while the page
is visible.

The provider picker defaults to **Follow default**, which is the model selected
in the composer's model menu. Switching the model there also updates the
default, so the card follows it. Pick a specific provider to pin the card to
that provider.

## Goals

The sliders button opens local goals for each window. For percentage windows a
goal is a threshold you set (for example 80%); for dollar windows it is a spend
target. Until you set one, the row says no goal and draws no marker.
The tiny vertical line on each bar marks the goal. Goals are stored in
`DSH_HOME/provider-usage/goals.json` and are never sent to the provider.

## Privacy and failure behavior

The Provider is called only when the card refreshes, using the same credential
reference the provider route already uses. No prompt text or Session data is
sent. When the credential is missing, the endpoint returns an error, or the
provider has no usage API, the card explains the reason and keeps the rest of
the Harness unchanged.
