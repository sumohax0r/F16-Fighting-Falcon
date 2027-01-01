# F-16 Fighting Falcon

[**Play in your browser**](https://f16.martysullens.com/) · [Alpha 0.2.0](CHANGELOG.md) · [GitHub](https://github.com/sumohax0r/F16-Fighting-Falcon)

F-16 Fighting Falcon is a browser-based 3D flight game built with Three.js and WebGL 2. Protect an airlift, thread a glacial gorge, strike a moving ship at night or dogfight with up to 10 players. Dynamic weather, customizable loadouts, and a detailed cockpit bring the jet to life on desktop and mobile.

[![An F-16 banking over a turquoise fjord between mountain peaks](dist/falcon-social.jpg)](https://f16.martysullens.com/)

## Pick your flight

- **Story Mode** follows Falcon One through [The Ninth Channel](docs/THE-NINTH-CHANNEL.md). Over four days and 15 chapters, trace false radio clearances across three countries and defend the witnesses to a ferry disaster. Each first clear saves the outcome in this browser. Revisit completed chapters and scenes without changing that history.
- **Missions** has [seven standalone sorties](docs/SORTIES.md) with separate crews and objectives. Fly the bomb run yourself in Breakwater, defend two bombers in Night Shift or intercept incoming missiles in Dead Air. Play in any order. These flights have no effect on story progress.
- **Free Flight** includes a tropical coast, a desert canyon, a forest valley, a glacier and three cities. Start at Port Alder to fly between towers. Fast passes can shatter windows. Watch for treetops and power lines. See [collision coverage](docs/COLLISION.md).
- **Multiplayer** supports Co-op vs AI, Red vs Blue base defense, Team Dogfight and King of the Hill. Dogfight ends at five kills. Hold the hill uncontested for 60 seconds to win. Host a public room or invite friends to a private one.
- **Loadout** lets you trade agility for fuel and firepower. Fit missiles on all three station pairs for six rounds, or replace the inner tanks with bombs for four drops. The inner stations also accept a jammer or survey pod. Rocket pods use the outer stations. Six paint schemes change your local aircraft. Required mission equipment appears in the hangar without replacing your saved Free Flight choices.

Choose **Easy**, **Medium**, **Hard** or **Certain Death** in **Settings → Flight**, Free Flight, or a mission briefing. The choice carries over to your next solo flight. Co-op hosts set their own difficulty before launch. Medium is the default. In Free Flight and co-op, Easy gives you a wider lock window and slower enemy reactions. Higher levels give you less time to line up a shot or dodge a launch. PvP uses the same rules for both teams.

### Graphics and frame rate

**Settings → Graphics** defaults to **Auto** with native resolution. On a new display setup, the main menu opens before the benchmark starts. Auto measures the animated menu in the background, starting at Ultra and stepping down to the highest preset that sustains 50 FPS (20 ms per frame). You can open settings or start flying at any time. If interrupted, Auto can try again when you return to the menu. Browsers without GPU timing support use measured frame intervals. Slower devices can fall back to a 30 FPS budget.

This browser remembers successful results for up to seven days, separately for different displays, resolutions and combinations of effects. Auto checks for sustained slowdowns and recovery in flight. Only the benchmark and sustained flight performance train the saved recommendation. Use **Flight frame rate** to set a separate FPS cap.

| Profile | Rendering features |
| --- | --- |
| Ultra Low | Reduced scenery resolution, simple shading and fewer cloud samples |
| Low | Sharper scenery, more foliage and texture filtering |
| Medium | Local sun shadows, ambient occlusion, indirect light, light shafts, bloom, canopy reflections, wheel ruts and grime |
| High | Longer shadows, temporal anti-aliasing, scenery reflections on water, dynamic focus and finer particles |
| Ultra | Three shadow cascades, more detailed clouds, close-range rock relief and the highest reflection quality |

Open **Settings → Graphics → Advanced graphics** to adjust materials, lighting, world interaction and cinematography. Each **Auto** button shows the current profile’s choice. Explicit settings stay fixed even when Auto adapts. Motion blur also offers Subtle and Cinematic. Automatic blur and focus respect the device’s reduced-motion preference.

Select **Run benchmark** from the main menu’s advanced settings to test your changes with a short flight using the Auto profile. **Reset effects to Auto** clears individual overrides and leaves the selected profile and resolution alone. Scenery reflections on water use temporal anti-aliasing, including when you force them on below High.

Wheel marks on grass show compressed soil and raised edges for the current flight, with the oldest tracks replaced after long taxi runs. They leave the landing physics unchanged. Runway marks fade over two minutes. Rain rinses accumulated grime, and ground crews clean the aircraft when you refuel.

Select a profile to hold its default effects fixed. Adaptive scenery and adaptive clouds can still adjust their own resolution independently. Native resolution keeps the aircraft and instruments at display resolution up to the 4K limit. Use **~** to check frame timing and, on desktop, the active profile.

### City flights

Choose **Port Alder**, **Summit City** or **Solana** as the Free Flight starting point. Fly out from the towers along the main roads to see suburban courts, longer country drives and working yards. Fast passes can shatter windows. Leave room for balconies and rooftop equipment.

Press **Q** to cycle through each loaded weapon type. Switch targets with **T** in solo flights or **Y** in multiplayer. Hold **Space** through release to follow the impact. Missiles can strike a facade before reaching a target behind it. A bomb can bring down several buildings. Houses, detached farm buildings and parked cars can be destroyed separately. Rewind to before the impact in replay to see the original street again.

### Landing away from base

Lower the gear, level the wings and ease onto a straight stretch of pavement or a smooth field. Check for traffic, signs and trees before committing. Grass slows the jet faster and gives the tires less grip. Ease off the brakes to steer through a skid. A wingtip scrape can damage that wing while leaving the jet controllable. A steep slope or a hard touchdown can still collapse the gear.

### Fuel and return flights

A light jet rolls faster and recovers speed more quickly after a turn. Leave more room for turns with full tanks and heavy stores. Handling improves as you burn fuel, release weapons or drop the external tanks.

The fuel readout estimates remaining time at your current power. A clean jet has about 9 minutes 23 seconds at 60% throttle or 1 minute 40 seconds in continuous afterburner. Hard turns burn more. Press **J** to shed external tanks and the fuel still in them. **R** reloads weapons in Free Flight without refilling the tanks.

For a quick introduction to air refueling, choose **Tanker rendezvous** on the Free Flight start menu. Hold **B** until you slow to about **292 kt**, then release. Approach from behind with gear up, match heading and speed, and hold steady. Formation assist closes the last gap. Watch the boom lower and the fuel counter climb. Steer away, brake, change power or press **N** to break contact. Tankers refill only the tanks still on your jet.

In Free Flight and multiplayer, press **N** or tap the fuel readout while airborne to track a passing Atlas tanker. You can also select one on the map. The navigation cue leads the moving aircraft. Press **N** again before joining for a ground stop, then once more to restore your previous waypoint. Stop with the gear down on airport pavement or the carrier landing strip. Fuel and repairs progress together as the crew mounts one weapon at a time. Check the three gauges at the top of the screen. A full stop takes five seconds. Leave early to keep just the fuel, weapons and repairs already received. In team matches Blue uses the airport and Red uses the carrier.

Approach the carrier from the stern with the gear fully down to deploy the tailhook. After a wire catch, the crew services your jet and tows it to the catapult. To request an early tow, release the brakes and throttle, then hold **W** or **Shift** for 0.75 seconds. Release the controls during the tow. Once aligned, hold **W** or **Shift** for 0.75 seconds to launch. Holding the same input through the tow keeps the engine off. On a controller, hold **D-pad up** or **RT**. On touch, hold **+** or **A/B**.

Free Flight fighters and multiplayer interceptors need fuel and missiles too. The lead fighter breaks pursuit after 90 seconds or 27 km of chasing, whichever comes first. Other interceptors stagger their returns. Low fuel or an empty rack can send them home earlier. You can intercept a returning fighter before it lands, or use that time to refuel yourself.

### Flight controls and warnings

Fly with a keyboard, mouse, gamepad, or touch controls. On a standard gamepad, press **D-pad left** to change weapons and hold **LB + RB** together to eject.

On a phone, turn the screen sideways and steer with the left stick. For motion steering, tap **Phone tilt**, allow motion access if prompted, then tap **Center** in your preferred flying position. Slide the right throttle up or down to set power and hold **A/B** for afterburner. Tap the weapon in the bottom bar to cycle stores. Hold **Fire** to follow a shot. To eject, open the flight menu at the top right and hold **Eject** for 1.25 seconds. Release early to cancel.

In **Settings → Controls → Keyboard**, you can reassign gear, camera, weapon selection, HUD, reload, tank release and refueling route. **Reset keys** restores the defaults. The keyboard instructions below use the default layout.

In **Settings → Audio**, preview the four warning sounds and adjust the radio independently. A rapid warble means a missile is coming for you. Two descending chirps mean an ally needs cover. For brighter backgrounds, try **Settings → Flight → HUD and captions → Large + contrast**.

Use the arrow keys for pitch and bank, **A/D** for rudder and **Q** to select a weapon. Hold **L** and move to either edge of the screen to look all the way around. Each visit starts in Fair weather. Pick a different forecast on the homepage to preview it before flying.

Hold **E** for 1.25 seconds in flight to eject. At altitude, steer in freefall with **←** and **→**, dive with **↑** and slow down with **↓** or **Shift**. The parachute opens automatically near the ground. Steer and brake for landing, or hold **X** for 1.25 seconds to skip recovery. In multiplayer, a safe landing gets you back in the air fastest.

You can join an ongoing multiplayer match with an open seat. Craters, collapsed buildings, broken windows, wrecks and other damage stay on the map through respawns and reconnects. A new match restores the landscape.

**Escape** pauses a solo flight. In multiplayer it opens your menu while your aircraft keeps flying. Only the current server owner can pause or resume everyone. **Reconfigure match** returns everyone to the lobby after confirmation and resets the scores.

When you respawn in the air in Dogfight or King of the Hill, you have four seconds of protection. Choose **Engage** to give it up early. Protected aircraft cannot score or contest the hill.

## Run locally

With Node.js 24 installed, run this command from the repository root.

```sh
node server/index.mjs --static
```

Open [localhost on port 8787](http://127.0.0.1:8787/) in a WebGL 2 browser. The local server uses in-memory SQLite databases by default. See the [server guide](server/README.md) for persistence, moderation, and hosting.

## Development

The browser loads ES modules directly from `dist/`. The folder contains the editable game source and its assets. No bundler or dependency installation is needed. Run `npm test` with Node.js 24 or newer to check the flight model, missions, multiplayer, feedback, and web assets.

Run `npm run build` before deployment. The build updates the startup size estimates from the current files. The loading screen replaces estimates with browser measurements, including the selected title image and streamed scenery. Loaded MB counts content after HTTP decompression, including cached files. Downloaded MB counts response bodies sent over the network. Both exclude external services and multiplayer API traffic.

The build also refreshes the three loading images from the live scene when the [title artwork](ARTWORK.md#updating-the-opening-frame) is stale. Recapturing the scene requires local Chrome or Chromium with WebGL 2.

- The [original playtest](docs/PLAYTEST.md) covers the retired Northstar campaign. The [current campaign brief](docs/THE-NINTH-CHANNEL.md) includes flight times and consequences.
- [Server guide](server/README.md) covers the multiplayer process, backups, accounts, and the admin portal.
- [Analytics guide](ANALYTICS.md) explains the optional GA4 events and how to report on flights and combat.
- [Trailer tools](tools/trailer/README.md) show how to render the game with dedicated cameras.
- [Artwork notes](ARTWORK.md) document how the menu, aircraft, and terrain assets were made.

## Feedback and contributions

Use **Feedback** in the game or the pause menu to send a title and description privately to the game's moderators. For a public bug report, include your browser, device, mission, and steps to reproduce it. Keep passwords, invitation links, and other personal information out of reports. Include a focused test or a before-and-after screenshot when proposing a change.

## License

The original source code is available under the [MIT license](LICENSE). See [third-party notices](THIRD_PARTY_NOTICES.md) for components, fonts, and asset credits.
