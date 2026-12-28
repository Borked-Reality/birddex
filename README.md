# Birddex

Catch the birds you hear on **Meta Ray-Ban Display** glasses. New birds, daily quests and badges give XP; rarer birds give more.

Pinch to listen or stop. Swipe right for your Birddex, left for quests, badges and Sound check. The middle pinch goes back. The rules are in `game.js`. Open `add.html` on a phone to add it to the glasses.

## The listening engine

`engine/` is the same in BirdAR (Bork-Tech) and Birddex (Borked-Reality). Change it in both.

- `engine.js`: microphone, local birds, and the rule that decides when a bird is named.
- `scope.js`: the live sound picture. `parts.js`: small drawing helpers.
- `birdnet/`: runs [BirdNET+ V3.0](https://birdnet.cornell.edu/) in the page, trimmed from [BirdNET-Team's web app](https://github.com/birdnet-team/real-time-pwa) (MIT).
- `models/`: smaller copies of the BirdNET models for birds of the US and Canada (24 MB plus 5 MB, downloaded once). See `models/NOTICE.md`; `tools/shrink_models.py` makes them.

Sound never leaves the glasses. Bird photos load from BirdNET's species service and are credited in the app.

## Good to know

- The glasses need software v131 or later, and Developer Mode with a verified developer account, or the microphone stays blocked.
- Meta tunes the microphone for voices, so some birds may be filtered out. The Sound check screen shows what gets through.
- The app asks for the display to stay on while it listens. Meta documents no way to do this, so the glasses may refuse. Listening stops when the display turns off.
- No build step. It uses ES modules, so serve the folder over HTTPS or localhost.

Fonts: Chakra Petch and Figtree, SIL Open Font License. Not made or endorsed by the Cornell Lab, the BirdNET-Team or Merlin.
