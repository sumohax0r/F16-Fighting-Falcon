# Release notes

## 0.2.0 · Alpha

- See multiplayer damage, including crash craters, broken windows and destroyed vehicles, even when joining a match late.
- Use the main menu sooner. Auto graphics now tests your device after the menu opens and adjusts the preset as you play.
- See how much game data loaded and how much came over the network, including on repeat visits.
- Open the Release notes heading to scroll through every Alpha version.
- Fixed Space reopening the flight menu, stray boat shadows and a white outline during cutscenes.
- Track fuel below the throttle in external views. The gauge shows percent and kilograms on desktop, with a compact percentage on touch screens.

## 0.1.10 · Alpha

- Try emergency landings on grass and clear city streets. Independent suspension, tire squeal and skids make each surface feel different.
- Heavy fuel and weapon loads slow turns and acceleration. Feel the jet get more agile as you burn fuel or drop stores.
- A wingtip scrape can leave sparks and damage on one wing. Harder crashes scatter wreckage and can carve trenches in solo play.
- Blasts can undermine nearby buildings. Watch walls fall toward the crater and steer clear of collapsing sections.
- The desktop menu has a slimmer translucent toolbar, more room for the online count and clearer release notes.

## 0.1.9 · Alpha

- Fly with a new mobile stick and throttle slider. Hold A/B for afterburner, switch weapons from the bottom bar and find Eject in the flight menu.
- Explore redesigned menus, mission briefings and debriefs. Take on 14 optional Wing Tour objectives across seven standalone sorties.
- Story briefings now reflect earlier choices, with more ways to recover when a mission goes wrong.
- See finer aircraft, airfield and coastal detail, with continuous cockpit rain and less memory used by terrain on mobile.

## 0.1.8 · Alpha

- Fixed a thin bright ring that appeared around the horizon at high altitude.
- At friendly airfields and carriers, fuel and repairs now progress together while weapons mount one at a time. Stay five seconds for full service or leave early with what’s ready.
- Track fuel, ammunition and repairs in both cockpit and chase views. After a wire catch, hold throttle to request an early tow, then release and hold again to launch.

## 0.1.7 · Alpha

- Open Settings → Graphics → Advanced graphics to adjust 20 effects individually or leave them on Auto.
- Auto tests Ultra first and steps down to suit your display. Rerun the benchmark without losing your overrides.
- See finer surface detail, changing aircraft grime, softer contact shadows and improved water and canopy reflections.
- Leave tire marks and grass ruts, throw spray on wet runways and kick up dust on low passes.
- Tune motion blur, dynamic focus and color grading separately.

## 0.1.6 · Alpha

- The tailhook deploys on a gear-down approach from the stern. After refueling and tow, hold W or Shift for 0.75 seconds to launch.
- Press Q to cycle through every weapon type on board. Switch targets with T in solo flights or Y in multiplayer.
- Track fighters beyond the cockpit glass. After a shot, the sight can move to the next fighter in view.
- Follow the steering and speed cues to refuel in flight. Gear and damage notices now sit clear of the jet.
- Navigate one continuous island chart with labeled towns, cities, mission targets and waypoints.
- Fly low over Glacier Pass and Port Alder for new rock, forest, shoreline and building detail.
- The flight tools fold into one button. On-screen prompts now match your active controls.

## 0.1.5 · Alpha

- Play The Ninth Channel, a 15-chapter campaign, or choose from seven standalone missions.
- Explore three cities, a desert canyon and a glacier. Watch for trees, towers and power lines on low passes.
- Join Team Dogfight or King of the Hill in multiplayer.
- Press N in Free Flight or multiplayer to find a tanker. Match its speed from behind to refuel in flight.
- Fit six missiles or four bombs in the hangar. Mixed loads now track the correct weapon through release and impact.
- Enemy fighters break pursuit to refuel and rearm after long chases.
- Auto graphics starts on Ultra and remembers the highest of five presets that holds 50 FPS.
- Mach vapor now sweeps aft. Shockwaves follow the blast, and airport beacons glow without black squares.
- Select the version on the main menu to read past release notes.

## 0.1.3 · Alpha

- Rebalanced Free Flight and co-op dogfights. Easy gives pilots more time to aim and dodge. Harder opponents evade and attack sooner.
- Fuel runs out faster in combat. Dropped tanks take their fuel with them. Tap the fuel timer or press N for a refueling waypoint.
- AI pilots now return to land, refuel and rearm. You can follow and intercept them.
- Watch the cockpit canopy lift and the seat fire, then steer in freefall. Dive with Up, slow with Shift and let the chute open automatically near the ground.

## 0.1.2 · Alpha

- Rebuilt the ejection seat, pilot and parachute. Hold E to eject, Shift to brake and X to cut away.
- Free Flight missile hits now damage or destroy your jet. Q selects weapons and A/D control the rudder.
- Added full-circle free look, local moving rain showers and live homepage weather previews. New visits start on Fair.
- Escape keeps multiplayer running. Only the owner can pause, resume or return everyone to the lobby to reconfigure.

## 0.1.1 · Alpha

- The campaign now has ten missions, with new briefings, strike objectives and cinematic sequences.
- Free Flight lets you choose target types and review your loadout before takeoff.
- Multiplayer teams can attack the opposing base or carrier. Hosts can queue [live updates](server/patching.md) that wait for matches to finish.
- Low passes kick up water spray. Distant clouds no longer hide nearby explosions or smoke.

### Live patch · Flight and multiplayer

- Fixed AI locks that could reach 100% without a launch during an ordinary turn. Tracking, a confirmed lock and an incoming missile now have distinct alarms.
- Enemy missiles in Free Flight are visible in the cockpit, in external views and in replay. Hard turns and terrain can still save you.
- Water strikes throw up spray and foam. Heavier bombs create larger plumes, and the weapon camera pulls back to show them.
- Added 493 editable moderation rules for pilot names, public and private server names, and team and global chat. Repeated messages and chat floods are limited.

## 0.1.0 · Alpha

The first source release of **F-16 Fighting Falcon** includes the browser game, multiplayer service, admin portal, flight and rendering tests, and tools for building terrain and filming the trailer.

### Fly

- Explore the North Coast in Free Flight or fly seven campaign missions, including Glacier Pursuit, Silent Shutter, and Black Tide.
- Launch from a carrier, catch an arresting wire, break Mach 1, and fly through cloud and rain.
- Choose weapons and external fuel tanks in the hangar. Stores change the aircraft's weight and drag.
- Fly solo or host up to ten pilots in a cooperative or red-versus-blue room.

### Host

- Run the game and multiplayer service on Node.js 24 with built-in SQLite support.
- Moderate rooms, review player feedback, and copy reports as Markdown tickets from the admin portal.
- Optionally connect Google Analytics 4 for flight, combat, mission, and multiplayer statistics.

### Alpha limitations

Performance depends on WebGL 2 support and the GPU. Phone tilt needs a compatible device, permission, and a secure origin. A single server process owns all live rooms. Restarting it clears room sessions. Set persistent database paths before collecting feedback.
