# Birddex

Catch the birds you hear on **Meta Ray-Ban Display** glasses. New birds, daily quests and badges give XP; rarer birds give more.

Pinch to listen or stop. Swipe down while listening for blank mode: the display stays empty until a bird sings, and any gesture brings it back. Swipe right for your Birddex, left for quests, badges and Sound check. The middle pinch goes back. Pinch on a bird's page to play the call you caught. The rules are in `game.js`; the celebration of a catch is in `pomp.js`. Open `add.html` on a phone to add it to the glasses.

## The listening engine

`engine/` is the same in BirdAR (Bork-Tech) and Birddex (Borked-Reality). Change it in both.

- `engine.js`: microphone, local birds, and the rule that decides when a bird is named.
- `clips.js`: the recording of each bird's best match (3 seconds, about 190 KB), kept in the glasses' browser and played from its page. The app doesn't listen while one plays, so it doesn't name itself. Recordings can contain voices.
- `scope.js`: the live sound picture. `parts.js`: small drawing helpers.
- `tryout.js`: test buttons on a desktop or phone, below or beside the 600x600 display: gestures, a test recording, pretend birds of each rarity, and erase. Never shown on the glasses.
- `tune.js`: the mic test (Sound check, then pinch). It records the test sound that a computer plays from https://bork-tech.github.io/birdar/test-sound.html, measures which pitches the microphone loses, and keeps whichever setting names the known birds best. Nothing is sent.
- `birdnet/`: runs [BirdNET+ V3.0](https://birdnet.cornell.edu/) in the page, trimmed from [BirdNET-Team's web app](https://github.com/birdnet-team/real-time-pwa) (MIT).
- `models/`: smaller copies of the BirdNET models for birds of the US and Canada (24 MB plus 5 MB, downloaded once). See `models/NOTICE.md`; `tools/shrink_models.py` makes them.

Sound never leaves the glasses. Bird photos load from BirdNET's species service and are credited in the app.

## Good to know

- The glasses need software v131 or later, and Developer Mode with a verified developer account, or the microphone stays blocked.
- Meta tunes the microphone for voices, so some birds may be filtered out. The Sound check screen shows what gets through.
- The app asks for the display to stay on while it listens. Meta documents no way to do this, so the glasses may refuse. Listening stops when the display turns off.
- The icon in the glasses' app list comes from `.well-known/meta-wearables-manifest.json` and the one-color `icons/glasses.png`, not from the favicon. `.nojekyll` makes GitHub Pages serve that folder.
- No build step. It uses ES modules, so serve the folder over HTTPS or localhost.

Fonts: Chakra Petch and Figtree, SIL Open Font License. Not made or endorsed by the Cornell Lab, the BirdNET-Team or Merlin.
