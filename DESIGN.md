# ATLAS interaction guide

Visitors should be able to scan the archive, inspect a photograph, and return to their place. Keep the photograph, its metadata and its map point tied to the same archive ID. Reserve the strongest contrast for the image, selected thumbnail and primary action.

## Applying the walkthrough

These times refer to UI_tips.mov. The narration includes frequency of use, which the on-screen numbered list skips.

| Time | Principle | ATLAS decision |
| --- | --- | --- |
| 00:00 | Confirm success | Show a check and a single 280 ms pulse after the clipboard write succeeds. On failure, select the ID for manual copying. Never imply an inquiry was sent. |
| 00:05 | Expand in place | Keep fit, zoom and fullscreen on the same viewer. Preserve the gallery as a browsing anchor. Skip animated thumbnail flights during repeated selections. |
| 00:10 | Crossfade icons | Layer the copy and check paths in one fixed-size SVG. Limit the 140 ms blur to those paths. Always pair the change with text. |
| 00:15 | Soften scroll boundaries | Let the browser handle touch momentum and overscroll. Disable arrows at either end and both when the strip fits. Avoid synthetic bounce on maps or comparison controls. |
| 00:19 | Reveal with a mask | Use the existing satellite swipe to reveal the second date over the same footprint. The divider should track input directly. Never wipe across every photo on load. |
| 00:24 | Stage focus | Dim the archive behind a titled native dialog. Keep the close control visible and return focus on Escape. |
| 00:29 | Scale motion to frequency | Search, filter, select and zoom immediately. Reserve a short entrance for dialogs. Enable optional transitions and smooth scrolling only with no reduced-motion preference. |
| 00:34 | Fitts’s law | Aim for 40 px square icon controls and 44 px touch targets. Keep paging beside the gallery heading and viewer tools near the frame edge, clear of credits. |
| 00:38 | Hick’s law | Show working destinations. Restore Stories when an essay is available. Show location once in the detail panel and keep accuracy visible. |
| 00:42 | Prompt response | Treat 400 ms as a feedback target. Acknowledge pending work immediately, then show the result or a recovery action. Measure latency separately before claiming a performance guarantee. |

## When adding a component

- Start with native controls. Give icon buttons accessible names, visible keyboard focus and a distinct disabled state. Use text or shape alongside color to indicate state.
- Use the neutral palette and existing selectors in `style.css`. Keep green for confirmed success. Place controls over a contrast backing when the photo beneath can change.
- Keep the original photograph free of filters and decorative motion. Label cached imagery, dates, source and camera context. Never animate the divider independently of the scenes.
- Keep primary actions reachable when the layout stacks. Allow long titles, identifiers and branding to wrap. Only the thumbnail strip should scroll horizontally.

## Review before shipping

1. At desktop and phone widths, page to both ends, resize, then search for a single result. Check arrow availability and verify that the selected title, ID and photograph agree.
2. Navigate with Tab and Enter. Open licensing, copy the ID and dismiss with Escape. Try denied clipboard access and confirm the manual fallback. Repeat with reduced motion.
3. Check slow and missing photographs. Confirm retry stays on the same record. Pan the map, select a thumbnail and clear selection without losing the query or viewport.
4. Open the satellite comparison. Check both dates, attribution, arrow-key adjustments and an unavailable scene. Keep the coverage message readable on a phone.
