# Aircraft and camera collision coverage

The playable jet sweeps its fuselage, wings, tail and extended wheels from the previous pose to the next. Each scenery provider first checks the path with nine metres of clearance. Only nearby providers receive individual airframe station tests. The first contact stops the jet and selects the impact surface. Cameras use the same providers with their own clearance. Queries are independent of camera frustum culling.

## Scene checklist

| Scene objects | Collision source and behavior |
| --- | --- |
| Terrain, slopes, sea, river, runway, taxi lanes and carrier landing surface | Flight ground and extremity probes, suspension and gear logic. The camera samples terrain and sea level. Surface patterns, runway paint, wires lying on the deck and wave ripples add no obstacle. |
| Carrier hull, island, galleries, mast, radar, lights and deck tractors | Tapered deck and hull strips for the camera. Flight handles wheel support, hull strikes and departures. Both use stepped local bounds for fittings. Tow paths also sweep the jet. |
| Forest, garden trees, palms and river rocks | Near-tree placement tiles, crown and trunk ellipsoids, beveled slabs. Broken timber uses the stump and animated log poses. |
| City towers, rooftop equipment, houses, detached farm sheds, parked cars, marina, boatsheds, moored small craft, observatory, bypass, roads, street and yard furniture | District triangle grids and enclosed building volumes. Near and distant meshes share a damage record. The intact collider retires on impact. Falling facades are visual, while wreckage and roof slabs have a separate grid per impact. |
| Airfield buildings, control tower, open hangars, fences, runway fixtures, ground support vehicles, apron equipment and parked aircraft | Airfield batches and aircraft body bounds. Headless flights fall back to the shared fixture list. Damage follows the active structure and wreck state. |
| Listening post, radars, mountain relay | Station and reflector bounds, ship and practice radar poses, relay boxes updated with the collapsed roof. |
| Road vehicles, freight train and railway | Active vehicle and wreck transforms, track sections, buffers and stops. |
| Skala Bridge, Glacier Pass viaduct, power lines, pylons and cables | Span, tower, truss, cable and conductor tests. Detached bridge bays stop blocking immediately. Their falling animation is cosmetic. |
| Port warehouses, cargo stacks, cranes, buoys, lighthouses and turbines | Coastal bounds, with blade orientation from the wind farm clock. |
| Ferries, tugboats, freighters and signals ships | Existing relative-motion contact for intact civilian ships. Local hull and superstructure bounds follow ship poses, including separate sinking halves. |
| Story aircraft, helicopters, patrols, bombers, road convoys, launchers, boats, ferry pier, radio beacons, station and lantern | Actor-local shapes use the model heading, pitch and bank. The jet checks relative motion across each simulation frame. Hidden actors leave the query. |
| Range drone and multiplayer aircraft | Dedicated drone contact handles glancing damage. Other pilots and NPCs use relative motion, excluding the local pilot, dead actors and respawn jumps. |
| Missiles, rockets, bombs and flares | Ordnance follows its own weapon, damage and detonation rules. No camera obstruction from projectiles or countermeasures. |
| Pilot, ejection seat, parachute, canopy, fragments and detached aircraft parts | Escape and recovery use their own movement and ground logic. These pieces do not obstruct the player camera or damage passing aircraft. |
| Smoke, fires, spray, waterfall curtains, clouds, precipitation, contrails, vapor, exhaust, blast waves, shadows, navigation markers and cockpit overlays | Effects and display layers have no solid volume. |

Object bounds approximate fine details. Land traffic and rotating machinery use their most recent scene pose. Debris from a broken bridge, cosmetic fragments and animated water are excluded from rigid collision. Contact uses simplified shapes for moving bodies.

## Regression checks

Run Node 24 tests in the project directory.

```sh
node --test tests/solids.mjs tests/blowdown.mjs tests/forest-placement.mjs tests/scenery.mjs tests/airport.mjs tests/airfield-damage.mjs tests/apron.mjs tests/crossings.mjs tests/span-damage.mjs tests/moving-targets.mjs tests/coastal-contact.mjs tests/naval-solids.mjs tests/flight.mjs tests/landing.mjs tests/carrier-flight.mjs tests/deck-edge.mjs tests/chase.mjs
```
