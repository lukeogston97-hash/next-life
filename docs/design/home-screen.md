# Home screen

Decided with Luke, 5 Dec 2026 (v0.0.1).

- Clean and minimal: white text and thin lines straight over the live world, so the world is the star. No panels or boxes on the home screen itself.
- Behind it: the live world in real time (docs/design/world-look.md). The camera walks slowly round the clearing, looking in at the big tree.
- The name is the NEXT LIFE wordmark (docs/design/brand.md): thin uppercase Jost, widely spaced, with a faint colour fringe. Everything else is Inter. (A serif, Cormorant Garamond, was tried first the same evening; Luke preferred the thin uppercase look of the first placeholder page.) The loading screen shows the wordmark centred on near-black.
- No tagline for now (Luke's pick).
- Buttons, like Pocket Life: Play, What's new, Settings, Feedback. Play and Feedback say "Coming soon" under themselves for a moment until there's a world to walk in and somewhere for feedback to go.
- Version bottom right: "v0.0.1 (test 1)" on the test link, "v0.0.1" on the release link (the build knows its branch from Cloudflare).
- Computer: the name and a row of buttons at the bottom left, with a thin line between them, and a soft darkening along the bottom so the words read over a bright sky. A thin line grows under a button you point at.
- Phone held upright: the name at the top, the buttons as a list at the bottom with thin lines between them.
- What's new and Settings open as a sheet from the right (the whole screen on a phone), closed with Close or Escape. What's new shows the key (+ Added, ~ Improved, − Fixed), then each version with its date.
- Settings has Graphics: Auto, Low, Medium, High. Auto picks Medium on phones and tablets, High on computers. Changing it starts the world again with the new setting (the page reloads).
- The code: src/ui/App.tsx and src/ui/style.css; the loading screen is in index.html.
