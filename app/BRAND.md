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
| `--color-success-ink` | `#12633A` | Positive gross profit, approval icons on white, and the approval button border |
| `--color-attention-ink` | `#A12626` | Listing age, negative gross profit, and error icons |

Set headings, the wordmark, and prominent figures in **Space Grotesk**. Use **Inter** for labels, body text, and controls. Both fonts ship with the app. Use tabular figures when values update in place. Favor square corners, single-pixel dividers, and ample spacing. Keep surfaces matte and neutral.

## Reusable patterns

- **App shell.** Set **StockGone** in white on the black masthead with a small green right arrow immediately after the wordmark. Use the arrow on ink for the browser tab icon. Place app-wide actions in the header.
- **Creative review.** Show one finished ad at a time in a draggable phone with a Story preview. Keep the entire creative visible. Give **Cash freed up** the largest type and **Gross profit** the next largest. Show the product details and figures beside the phone on desktop and above it on mobile. Reveal **Reject ad** and **Approve ad** stamps during the drag. Keep all three actions directly below the phone, with **Keep product** in the center.
- **Research.** Show the original Oasis avatars in color. Use a flat green fill for the status dot and moving handoff dots during an active run. Give each ad reference a source link and its observed signal when available.
- **Buttons.** Use `.button` for secondary actions, `.button--primary` for neutral primary actions, and `.button--approve` for approval. Use Lucide for functional icons alongside a label or an accessible name.
- **Images:** Use the merchant’s original product photography. Preserve the item’s color, texture, and condition. Fit the photo without cropping out essential details.
- **States.** Keep queue loading, empty, and connection states in the page. Use one compact toast for decision feedback. Let confirmations clear automatically and keep failed saves visible with **Retry**. Use the darker green for the approval icon and keep the toast text neutral.

## UI copy

Use **StockGone** in the masthead, page title, and sign-in branding. Keep StockGone’s identity independent of the connected merchant. Use sentence case and real values. Preferred labels include **Review creatives**, **Reject ad**, **Keep product**, **Approve ad**, and **Days listed**.

Avoid “demo,” “temporary,” “example,” and placeholder merchant branding in the product UI. **Cash freed up** uses the unit selling price. Show a **Gross profit** figure only when the Shopify cost is known and display **Cost unavailable** otherwise. Round review figures to whole currency units and use `$` for USD. Place configured ad placements and the total budget above the action buttons.
