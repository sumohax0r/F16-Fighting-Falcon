# Updating between multiplayer matches

Use the host-side release tool to queue one tested build at a time. It supports the single Node process described in the [server guide](README.md). The **Operations** monitor shows the current and next build IDs and how many matches and pilots remain. The web service only reads a status marker. Uploads, shell commands and service management stay on the host.

## First installation

Start with a working checkout that includes the patch protocol. Older clients cannot receive update notices until they have loaded this version once. Make this initial change during a maintenance window. Subsequent releases can queue during play.

Use a dedicated release directory owned by the deployment account. Give the game process read and traverse access, keeping the SQLite databases, credentials, GeoIP data and service configuration outside the release tree. Use Node 24 on a POSIX filesystem with atomic rename and link support. Build and test the candidate before staging it.

```sh
export FALCON_RELEASE_ROOT=/opt/falcon-rollouts
export PORT=8787
node tools/patch.mjs stage alpha-001 .
node tools/patch.mjs init alpha-001
```

Each stage copies runtime files from a trusted checkout into a new release directory and stamps its HTML build identifier. Choose a new ID for each distinct build. The package version and the checkout stay unchanged. The `init` command creates the first `current` link and refuses to replace an existing one.

Point the service at `/opt/falcon-rollouts/current/server/index.mjs`. Start Node with `--static` if it also serves the game. Keep the same port and database paths as the existing service. Set the following environment variable on the **service** before starting it.

```ini
Environment=FALCON_PATCH_FILE=/opt/falcon-rollouts/pending.json
```

If a reverse proxy serves the game separately, use `/opt/falcon-rollouts/current/dist` as the document root. Configure revalidation of HTML, JavaScript, CSS and other unversioned assets on every load. Disable proxy caches for the multiplayer and admin endpoints. Pass through the `X-Falcon-Build` header. The built-in server uses `Cache-Control: no-store` for these requests.

## Prepare a version and release notes

Before staging each new game update, run these commands in the source checkout. Replace the example notes with a few short, player-facing changes. Each quoted argument becomes a bullet.

```sh
npm run release:prepare -- --dry-run "Improved cockpit visibility in rain." "Fixed missing river spray."
npm run release:prepare -- "Improved cockpit visibility in rain." "Fixed missing river spray."
npm run build
npm test
```

The preparation command reads the HTTPS homepage configured in `package.json` and checks its build ID against `/multiplayer/update`. For a fork, set the homepage to your own live deployment first. The service must be ready and the checkout must match the live version or the pending target. The dry run previews the number and notes without writing files.

By default, preparation increments the live patch number. It updates `package.json`, the homepage badge and release notes dropdown, the README and `CHANGELOG.md` together. Retrying against the same live build reuses the pending version and skips duplicate notes. Keep the changelog and version changes with the release source. Ordinary builds, staging, activation and rollback leave the version alone.

To skip an unpublished patch or start the next minor series, add `--target=X.Y.Z` to both preparation commands and reuse that target on retries. The target must be a higher patch in the live series or patch zero of the next minor series. For example, from `0.1.10`, use `--target=0.2.0` to start the next series. The release notes dropdown is generated from the recorded Alpha versions in `CHANGELOG.md`.

After activation, check that the public homepage shows the prepared version and its stamped build ID matches the ready service. Share the version and brief notes with players.

## Queue a patch

Run the tool from the new tested checkout with the same release root and loopback port. Supply the local process manager's restart command after `--`. The example assumes the operator can restart the existing systemd unit. The tool runs that program directly without a shell.

```sh
export FALCON_RELEASE_ROOT=/opt/falcon-rollouts
export PORT=8787
node tools/patch.mjs status
node tools/patch.mjs stage alpha-002 .
node tools/patch.mjs apply alpha-002 -- systemctl restart falcon-rooms.service
```

Keep the command running until it confirms activation. Use a persistent terminal or a service job for long matches. The tool takes the release lock, and the game notifies pilots. New admissions, queue claims and match starts pause. Active matches, chat and reconnections continue through the victory screen. An empty room or idle lobby does not hold up a release. The queue has no deadline that terminates a match.

When the last match ends, the tool switches the release link and restarts the service. The new process still blocks admission until the tool confirms its build ID and state over loopback. The operator then sees **Ready** and players on the previous build see **Reload game**. Reloading is explicit, so the game never forces an active solo pilot out of a flight. Old lobby sessions, PINs and queue reservations expire on restart. Players can create new rooms after loading the new build.

## Cancellation and recovery

- Press Ctrl+C while waiting for matches to cancel the queue. Once activation starts, let the readiness check finish.
- If restart or readiness fails, the tool reselects the previous build and requests another restart. Check the service and the Operations monitor. This switches code only. Database changes must remain compatible with the previous version.
- To return to a previously staged, compatible version, use `apply` with that release ID. It waits for active matches in the same way.
- After an unexpected host shutdown, a remaining `pending.json` keeps admissions paused. Check the operator job, the `current` link, running build and health endpoint. Only after confirming that no rollout job is active and the intended version is serving, clear the stale marker. Never publish the parent release directory.
