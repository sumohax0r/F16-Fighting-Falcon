# Falcon multiplayer server

Run **one Node 24 process** with the matching `server/` and `dist/` directories. It uses built-in modules, including `node:sqlite`. Even an API-only process reads `dist/fjord.bin` at startup. All requests for a room must reach the same process.

For queued updates that let active matches finish, see [Updating between multiplayer matches](patching.md).

## Local trial

From the game project directory, run `node server/index.mjs --static`. Open <http://127.0.0.1:8787/> in two tabs with different pilot names. Check readiness with `curl -fsS http://127.0.0.1:8787/multiplayer/health`. Expect `{"ok":true}`. Stop with Ctrl+C or SIGTERM.

By default both databases are in memory and there is no administrator account. A restart clears rooms, flights, private PINs, queue tickets and sessions even with persistent databases. The registry marks any open rooms and visits as ended on startup. Restart after changing the static file list or terrain.

## Persistent installation

The Linux examples assume an unprivileged service account named `falcon`, Node 24 at `/usr/bin/node` and read-only application files in `/opt/falcon`. Keep both SQLite files and their journal files **outside the web root**, in a private directory writable by that account.

- `FALCON_DB` holds room and pilot history, connections, chat, feedback, review notes, the moderation audit log, rules, site tags and the room limit.
- `FALCON_ACCOUNTS` points to a separate private account database containing invitations, usernames, salts and scrypt password hashes. Keep it separate from game data and release directories.
- `FALCON_GEOIP` optionally selects the [offline country database directory](regions.md). Missing coverage yields `XX`. Country estimates can be inaccurate.

### Create the first owner once

Run the following in Bash on the host before starting the service. Replace `owner` with the desired username. Use 3–32 ASCII letters, digits, dots, underscores or hyphens and a unique password of 14–128 characters. The hidden prompt sends the password through stdin. The password stays out of command arguments, environment variables and shell history. Bootstrap refuses a populated account database.

```bash
cd /opt/falcon
sudo install -d -o falcon -g falcon -m 0700 /var/lib/falcon
(
  set +ax
  unset password
  IFS= read -r -s -p 'Owner password: ' password || exit 1
  printf '\n' >&2
  builtin printf '%s' "$password"
) | sudo -n -u falcon env FALCON_ACCOUNTS=/var/lib/falcon/accounts.sqlite \
  /usr/bin/node --input-type=module -e '
    import {readFileSync} from "node:fs";
    import {createAdminAuth} from "./server/admin-auth.mjs";
    const auth = createAdminAuth({path: process.env.FALCON_ACCOUNTS});
    try { await auth.bootstrap("owner", readFileSync(0, "utf8")); }
    finally { auth.close(); }
  '
```

### Service and HTTPS

Save as `/etc/systemd/system/falcon-rooms.service`. Replace `https://game.example.org` with the exact public origin, including a nonstandard port if needed, without a trailing slash.

```ini
[Unit]
Description=Falcon multiplayer rooms
After=network.target

[Service]
User=falcon
WorkingDirectory=/opt/falcon
ExecStart=/usr/bin/node /opt/falcon/server/index.mjs --static
Environment=HOST=127.0.0.1
Environment=PORT=8787
Environment=FALCON_DB=/var/lib/falcon/registry.sqlite
Environment=FALCON_ACCOUNTS=/var/lib/falcon/accounts.sqlite
Environment=PUBLIC_ORIGIN=https://game.example.org
Environment=TRUST_PROXY=1
UMask=0077
NoNewPrivileges=true
Restart=on-failure
RestartSec=3
TimeoutStopSec=6

[Install]
WantedBy=multi-user.target
```

Terminate TLS at the same-origin reverse proxy. Keep the Node listener on loopback. Set `TRUST_PROXY=1` only when the trusted proxy is the only path to Node and overwrites `X-Real-IP` with the verified client address. IP limits, connection logs and country rules depend on this. Without proxy trust the server uses the socket address.

Use this location inside an HTTPS nginx server block. If nginx serves `dist/` separately, omit `--static` and use `location ~ ^/(?:multiplayer/|admin(?:/|$))` in place of `location /`. Keep the paths intact and streaming unbuffered. Forward cookies, authorization and `X-Falcon-*` headers. Exclude them and request bodies from logs.

```nginx
location / {
    proxy_pass http://127.0.0.1:8787;
    proxy_http_version 1.1;
    proxy_set_header Host $http_host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_buffering off;
    proxy_cache off;
    proxy_read_timeout 60s;
}
```

Start the service after stopping any foreground instance. Check both paths through TLS and verify the anonymous dashboard request returns **401**.

```sh
sudo systemctl daemon-reload
sudo systemctl enable --now falcon-rooms.service
curl -fsS http://127.0.0.1:8787/multiplayer/health
curl -fsS https://game.example.org/multiplayer/health
curl -fsSI https://game.example.org/admin
curl -sS -o /dev/null -w '%{http_code}\n' https://game.example.org/admin/api/dashboard
```

Use `sudo journalctl -u falcon-rooms.service -n 50` for startup diagnostics and `sudo systemctl stop falcon-rooms.service` to shut down.

## Administration and privacy

Sign in at **`/admin` over HTTPS**. The owner can invite a pilot from the player history. The invited pilot has 24 hours to enroll with the same browser profile used to join. After enrollment, sign in with the new username and password. Revocation also invalidates active sessions. Only the owner manages administrators and sees the audit log. Hosting a room grants no portal access.

Under **Restrictions**, select **Word** to review or remove entries. The server imports the starter list once per spelling into SQLite and preserves removals across restarts. Entries marked **Game defaults** match common spelling variants and respect word boundaries. Custom rules keep literal matching. Rules apply to new pilot names, public and private server names, and both chat channels. Moderator announcements are exempt. The chat flood limit allows four lines in two seconds and two copies of a line in six seconds across both channels per pilot.

Admin sessions expire in 30 minutes. The session cookie is scoped to `/admin` with Secure, HttpOnly and SameSite=Strict. The service checks supplied origins, throttles sign-in and enrollment, and requires a session CSRF header for moderation and sign-out. Private room PIN attempts are limited per client and per room.

Administrators can send room notices, remove pilots, close rooms, set the room limit and manage rules. User rules match the browser ID hash. Clearing cookies changes that identity. IP and country rules can affect multiple pilots. Server rules match exact titles or codes case-insensitively. Word rules match substrings in pilot names, room titles and chat.

The registry records pilot names and hashed browser IDs, IP addresses, user agents, estimated countries, room visits and **both global and team chat, including blocked messages**. The owner audit records successful sign-ins, enrollments and moderation actions. Daily totals use UTC. Recent logs show up to 200 entries each plus any older live rooms and seats. **There is no automatic history purge.** Choose a retention period, restrict access to the files and arrange deletion under your policy. Never paste credentials or invitation links into chat.

The owner can configure an optional GA4 measurement ID and classic JavaScript tags under **Site tags**. The game loads analytics only when configured and skips them under Do Not Track or Global Privacy Control. Custom header and footer tags run in one sandboxed frame. They cannot inspect the game DOM or access its login cookies. Treat all published tag contents as public. Never store credentials there.

Active counts describe recently used browser tabs. Menu activity expires after 45 seconds without input. Active flights and recent interactions renew a lease every 14.5 seconds. Tabs report departure on focus loss and a missing heartbeat expires after 16 seconds. Lobby membership and in-flight co-op or versus play count toward multiplayer. Browsing the room list counts toward the menu.

## Feedback

Anyone can send a JSON `POST /multiplayer/feedback` with a single-line `title` (1–100 characters) and a multiline `description` (1–2,000 characters). The server accepts up to six attempts per IP each minute and returns HTTP 201 with `{id}` on success. Feedback has no public read endpoint. The server saves the submitted text without adding a pilot, browser ID, IP or device details to the record. Keep private information out of submissions and exclude admin search queries from proxy logs.

Signed-in administrators use `GET /admin/api/feedback` to review the newest submissions first. Filter by `status` (`all`, `new`, `reviewing`, `planned`, `done`, `closed`) or search the title, description and internal note with `q` (up to 100 characters). Page numbers start at 1. The default `limit` is 20 and the maximum is 100. Status counts reflect the search across all statuses.

Send `POST /admin/api/feedback` with the session's `X-Falcon-CSRF` header, the numeric `id`, and either `status`, `note` or both. Notes accept up to 1,000 characters. Include the item's `updatedAt` timestamp to catch concurrent edits. If another reviewer saved changes first, HTTP 409 signals that the reviewer should refresh before retrying. The owner audit records the administrator, item number and resulting status. Feedback and internal notes follow the registry's retention policy, including after closure.

## Rooms and controls

Up to ten pilots can join a lobby. Private rooms remain listed. Joining requires the four-digit PIN or the invite link. Only the host receives the PIN in room snapshots. The host chooses **Low altitude** (default), **High altitude** or **Open sea**, with 2, 4, 8, 12, 16 or 24 km of starting separation. The default is 8 km. Both modes start airborne and return to the lobby eight seconds after victory.

Active and paused matches accept late pilots until the room fills or the match ends. Private rooms still require the PIN. New pilots join the existing round with its current teams, scores, base health and damage. The initial AI count stays fixed.

The server keeps an ordered damage history in memory for each match. Clients that send `X-Falcon-World: 1` receive the history in pages of up to 64 records before their first flight frame, then receive only new damage. Reconnecting restores the full history. The game applies each record once per map, using the match clock to locate moving objects. Temporary sounds and flashes expire separately. Respawning preserves the map. Starting a new match clears it.

### Co-op vs AI

Fly solo or together on Blue. **Auto** creates one interceptor per human at launch. The host can instead choose 1–25 interceptors. Set **AI respawn** to **Off** to win by eliminating the entire opposing flight. For continuous play, select 3, 5 (default), 10, 15, 30, 60 or 120 seconds.

**AI difficulty** affects reaction time, turning, aim, evasion, lock time and firing cadence. Choose Easy, Medium (default), Hard or Certain Death. At every difficulty the AI waits at least eight seconds after a pilot enters a new life before starting a lock. The same terrain visibility checks and missile flight rules apply at every level.

### Red vs Blue

**Red defends the carrier. Blue defends the North Coast airfield.** The host can drag pilots between teams or use the Move buttons. Each side needs at least one pilot. If either side empties during flight, the match returns to the lobby.

Destroy the opposing base or reach **40 points** first. Each base starts with **60 HP**. Fifteen direct bomb hits destroy a fresh base. The team earns two points for every four HP of accumulated damage, including damage shared across pilots.

| Action | Enemy base damage | Team points |
| --- | ---: | ---: |
| Shoot down an enemy jet | 0 | 1 |
| Direct bomb hit | 4 HP | 2 |
| Direct base missile hit | 1 HP | 2 per four hits |

Press **Q** or tap the weapon button to cycle through Dogfight, Base bomb and Base missile. Use **Space** to fire or release. Match the bomb impact marker to the target or aim the nose for a direct missile shot. The server checks the flight path for terrain. A green cue can still result in a miss. Only direct hits on the carrier deck, airfield pavement or designated airfield structures count.

### Pausing a match

Only the **current room host** can pause or resume the match for everyone. The simulation clock stops, including missiles in flight, AI, locks, cooldowns, service and rescue timers. Chat and reconnects stay available. If the host leaves while paused, the next host can resume or return everyone to the lobby. Return to the lobby before changing settings. Each new match starts unpaused.

A paused match still counts as active during a server update. The host can resume play or return to the lobby to let the update finish. A pending update blocks new starts.

### Flying, service and chat

- Use the **arrow keys** to pitch and bank. **A** and **D** control the rudder. On a gamepad, use the left stick to pitch and bank and **LB** and **RB** for the rudder.
- **W** and **S** adjust throttle. Hold **Shift** for afterburner, **B** for brakes or **Ctrl** to level the jet. Press **G** for landing gear.
- **Y** switches air targets online. Hold a target in sight until locked and press **Space** to fire. On a standard gamepad use **R3** to switch and **View** to fire. **M** or gamepad **X** opens the map.
- Every human jet carries four missiles. Red vs Blue adds two bombs and shares the four missiles between dogfighting and base attacks. Once all weapons are spent, the game marks a service destination unless the pilot already has a waypoint.
- **N** or the fuel readout marks a service destination. Tap again to restore the previous waypoint. Co-op pilots can follow an AI jet to its refueling stop or use the break to rearm.
- **Stop with gear down** to refuel, rearm and repair. The server meters ammunition one round at a time over five seconds. Leaving early preserves completed work. A new stop services the remaining deficit. In Red vs Blue, only the team's own base offers service. In co-op, either base works. Stop on the airport runway, taxiway, apron or carrier landing strip. Approach the carrier heading north, catch a wire and wait for the tow or hold throttle to request it early. Release throttle, then hold it again to launch.
- Press **T** or tap **Chat**. Choose **Global** or **Team**, press **Enter** to send or **Esc** to dismiss. Messages are limited to 240 characters and six sends per six seconds per pilot. Reconnecting restores up to 32 eligible messages.
- A dropped stream has 15 seconds to reconnect. Leaving explicitly frees the seat immediately. The longest-present remaining pilot inherits the host role. When the last pilot leaves or times out, the simulation stops and the empty lobby stays listed for **35 seconds**. The first pilot to join via **Take over** inherits the host role, code and settings. Private PINs still apply. A moderator closure takes effect immediately.

### Ejection and return to flight

Hold **E** for **1.25 seconds** while airborne to eject manually. Release early to cancel. A shootdown or severe breakup can also trigger automatic ejection. A manual ejection counts as one aircraft loss and awards no points. If the server already registered an enemy kill, the attacker keeps that point.

Steer the parachute with **Left** and **Right** or **A** and **D**. Use **Up** to dive and **Down** to flare. Hold **Shift**, gamepad **LT** or the **Airbrake** touch control to slow your glide and descent. Level the canopy before landing on clear, flat ground or the flight deck. Avoid water, steep slopes, tall trees and structures. A passing jet or projectile can collapse the canopy without awarding a second kill.

- **Safe landing** activates the beacon and starts a **3-second** respawn timer.
- **Cutaway** starts a **5-second** timer without activating the beacon. Once the canopy opens fully, hold **X**, gamepad **B** or **Hold to cut** on touch for **1.25 seconds**. Release early to cancel.
- **Pilot loss** starts a **12-second** timer. This includes a failed landing or a crash without ejection. The server sets a descent deadline from the ejection altitude, allowing for a fully braked descent to sea level.
- **Relaunch** puts Blue on the North Coast runway and Red on the carrier. Protection lasts up to 12 seconds after the first flight update. It ends early if the jet exceeds 75 m/s or starts retracting its gear.

## Capacity and queue

The default limit is **32 rooms**. Administrators can set **0–128**. Zero pauses new room creation. Lowering the limit leaves current rooms intact, including vacant lobbies awaiting takeover. Existing lobbies still accept pilots. The limit persists with `FALCON_DB`.

The server samples host, process, event loop and applicable Linux resource limits every half second. CPU or memory above 80% pauses creation until each overloaded resource has two fresh readings below 75%. A healthy server allows two immediate creations, then replenishes one place every two seconds. Up to 128 creators can wait in arrival order.

Use JSON POSTs under `/multiplayer/`. A successful `create` returns HTTP 200 with membership. HTTP 202 returns a private queue ticket and status. HTTP 503 indicates a full queue. Send `{}` and the ticket as a bearer credential for the following calls.

- `wait` returns 202. Poll every `retryMs` (normally 2.5 seconds). A waiting ticket expires after 45 seconds without contact. Position zero means a 30-second reservation. Polling cannot extend it.
- `claim` returns 200 with membership and consumes the ticket. On 409 poll again. Renewed pressure preserves first place. A 410 means the ticket expired.
- `cancel` releases the place and returns 204.

## Flight protocol and tests

Each pilot opens an authenticated `GET /multiplayer/stream`. The NDJSON stream carries snapshots, chat and heartbeats. The browser requests compact snapshots with `X-Falcon-Frames: compact-1`. Older clients receive full JSON frames. Clients fly their own jets. The server checks pose, sequence and movement limits and owns NPCs, locks, projectiles, hits, inventories, scores and respawn timers.

Send `POST /multiplayer/pause` or `POST /multiplayer/resume` with the host's bearer token and a JSON body containing the current match number, such as `{"match":1}`. Both return the host's room snapshot and are safe to repeat. A change broadcasts the new room snapshot to all pilots. The room stays in `playing` phase and lists a boolean `paused` flag. While paused, a final frame replaces regular frame broadcasts. Reconnecting pilots receive the same frozen state. Non-hosts receive HTTP 403. Stale or inactive matches and attempts to send `state` or `fire` during a pause return HTTP 409.

Team frames include `battle` (compact index 8) with base HP, point limit, bombs per pilot, airborne base strikes, winner and victory reason (`base` or `points`). Compact index 7 remains the victory flag. A base strike uses `POST /multiplayer/fire` with target `base:bomb` or `base:missile`. An optional fresh `pose` follows the same validation as a flight update. The server calculates impact from the accepted pose. Clients that omit recovery support keep the legacy five-second airborne respawn.

During ejection, flight updates include `recovery: true`, `crashed: true` and a separate `rescue` pose. Compact actor index 18 carries `[status, pos, heading, bank, deploy, brake, flare]`. The client sends `cutting: true` in the rescue pose throughout a cutaway hold and repeats `status: "cut"` on completion until acknowledged. The room measures the hold independently and checks the deployment time, position, sequence and pilot life before starting the return timer.

Run the local tests from the project root with Node 24. Integration tests open loopback listeners.

```sh
node --test tests/multiplayer*.mjs tests/live-updates.mjs tests/admin*.mjs tests/feedback.mjs tests/registry.mjs tests/capacity.mjs tests/health.mjs tests/regions.mjs
node --test tests/hostile-ai.mjs tests/online-missiles.mjs tests/base-*.mjs tests/battle-hud.mjs tests/rearm.mjs tests/rescue*.mjs
```
