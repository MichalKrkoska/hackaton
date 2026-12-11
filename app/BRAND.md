# StockGone brand and interface

StockGone helps resellers decide what inventory to move next. The product should read as an inventory tool with the clarity of an editorial catalog. The product photo carries the personality.

## Design tokens

Use the tokens at the top of [`src/index.css`](src/index.css) in every new screen. Keep them in one place.

| Token | Value | Use |
| --- | --- | --- |
| `--color-ink` | `#111111` | Main text, masthead, neutral primary action, strong dividers |
| `--color-paper` | `#FFFFFF` | Page, secondary controls, text on ink |
| `--color-photo` | `#EDEDED` | Product photography and missing-photo background |
| `--color-muted` | `#555555` | Supporting labels and currency codes |
| `--color-line` | `#C8C8C8` | Light borders and secondary controls |
| `--color-accent` | `#42D982` | Logo arrow, approval button, right-swipe label, and active research indicators. Use ink text on this fill. |
| `--color-accent-hover` | `#37C977` | Hover on the approval button |
| `--color-success-ink` | `#12633A` | Success text and icons on white, and a dark outline for green indicators and buttons |

Set headings, the wordmark, and prominent figures in **Space Grotesk**. Use **Inter** for labels, body text, and controls. Both fonts ship with the app. Use tabular figures when values update in place. Favor square corners, single-pixel dividers, and ample spacing. Keep surfaces matte and neutral.

## Reusable patterns

- **App shell.** Set **StockGone** in white on the black masthead with a small green right arrow immediately after the wordmark. Use the arrow on ink for the browser tab icon. Place app-wide actions in the header.
- **Creative review.** Center one finished ad at a time. Drag left to try another ad or right to approve. Keep the equivalent buttons visible with **Keep product** centered below the card. Place the product name, listing link, catalog age, price and stock directly beneath the creative.
- **Research.** Show the original Oasis avatars in color. Use green for the status dot and moving handoff dots during an active run. Give each ad reference a source link and its observed signal when available.
- **Buttons.** Use `.button` for secondary actions, `.button--primary` for neutral primary actions, and `.button--approve` for approval. Use Lucide for functional icons alongside a label or an accessible name.
- **Images:** Use the merchant’s original product photography. Preserve the item’s color, texture, and condition. Fit the photo without cropping out essential details.
- **States.** Use a visible loading, empty, error, or success message where it helps the merchant. Use the darker green for confirmed success on white and pair it with a label. Keep queued states and navigation neutral. Keep the primary action and keyboard focus visible.

## UI copy

Use **StockGone** in the masthead, page title, and sign-in branding. Keep StockGone’s identity independent of the connected merchant. Use sentence case and real values. Preferred labels include **Review creatives**, **Try another ad**, **Keep product**, **Approve creative**, and **Catalog age**.

Avoid “demo,” “temporary,” “example,” and placeholder merchant branding in the product UI. For generated creative, use **Approve creative** when approval saves a draft. Use **Estimated net cash back** and **Estimated profit** only when those values can be calculated from the available inputs. Keep item age labeled **Catalog age** unless inventory aging is measured directly.
