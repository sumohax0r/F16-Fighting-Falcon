# Local room load test

Run from the game's project directory with Node 24+ and the built terrain in `dist/`. Start with the small default ramp. Run one command at a time and keep other CPU-heavy work idle.

```sh
node tools/room-load.mjs
node tools/room-load.mjs --seats=10 --stages=16,32,40,50 --seconds=6
node tools/room-load.mjs --seats=10 --stages=16,32 --seconds=6 --mode=teams
node tools/room-load.mjs --seats=1 --stages=32,128,256 --seconds=6
node --test tests/room-load.mjs
```

The client forks its own room process on an ephemeral 127.0.0.1 port. It accepts no external destination. Each pilot opens a real stream, reads compact snapshots with the browser decoder, pursues targets at altitude, posts pose updates about every 80 ms and fires on lock. For comparison, add `--format=legacy`. Co-op uses the server's normal NPCs. Pilot movement is synthetic. These runs exclude browser rendering, asset downloads, TLS, reverse proxies and internet latency.

The disposable server uses a separate simulated address per pilot and admits rooms without queue pacing. Its normal resource monitor runs in observation mode. The harness stops advancing if the monitor reports pressure, client or server saturation, excessive memory or stalled ticks. Limits are 256 rooms, 512 pilots, 160 new pilots per stage and ten increasing stages. The configured service room limit is separate. Ctrl+C stops the run.

## Reading a row

Each line is one JSON sample after 1.2 seconds of settling. Room and pilot counts are concurrent. `activePilots` counts pilots with an acknowledged pose in the window. A pilot waiting to respawn still receives frames.

- `server.cpuPct` and `client.cpuPct` measure CPU time relative to one core. `eluPct` measures event-loop utilization. `server.pressure` includes peaks from the admission monitor. `rssMiB` is resident memory at sample end.
- `server.tickMs` measures intervals between actual per-room simulation steps. The nominal interval is 50 ms. `frameGapMs` measures received frame spacing and `stateRttMs` measures state acknowledgments. Rates are per connected pilot.
- `frameMbps` and `stateMbps` count payloads. `server.txMbps` and `rxMbps` include HTTP overhead from all sockets, excluding transport headers. Divide transmit Mbps by eight to estimate outgoing MB/s.
- A null `stop` means the sample cleared the safety checks. A completed ramp establishes a tested workload only. Recheck the deployment host's upload budget, file descriptor allowance and available memory before changing limits.

## VM test with one interceptor per pilot

Each trial used a disposable service, the game’s flight logic and compact decoder, and a fresh on-disk SQLite registry. The server and client generator ran on the same test VM. These tests exercise actual room streams and player updates over loopback. They exclude public network latency, reverse proxy work, TLS and game rendering. The measured HTTP traffic is the volume before those overheads.

```sh
node tools/room-load.mjs --profile=service --seats=4 --stages=10,20,30,40 --seconds=10
node tools/room-load.mjs --profile=service --seats=4 --stages=40 --seconds=15
```

This profile uses the 8 km default, a high-altitude start, the service health sampler, country lookup and the pressure gate. The test registry has its own room limit. The simulator removes pacing between admissions to let all 40 rooms start nearly together. It never connects to the production service or opens the live registry.

| Scenario | Pilots + AI | Game CPU, one core | Whole VM CPU, mean / peak | Game peak MiB | HTTP out Mbps | Tick p99 ms |
| :-- | --: | --: | --: | --: | --: | --: |
| 10 staggered | 40 + 40 | 13.7% | 14.7% / 20.2% | 134.8 | 4.44 | 52.24 |
| 20 staggered | 80 + 80 | 19.6% | 19.8% / 26.9% | 126.9 | 10.41 | 51.61 |
| 30 staggered | 120 + 120 | 26.1% | 25.8% / 29.5% | 144.2 | 15.26 | 51.97 |
| 40 staggered | 160 + 160 | 31.9% | 31.7% / 34.0% | 146.3 | 20.76 | 51.61 |
| 40 together | 160 + 160 | 38.1% | 39.7% / 51.3% | 147.3 | 21.94 | 51.94 |

The two 40-room samples maintained 160 streams and 160 interceptors. In the simultaneous trial the pilots fired 545 times, received 24,000 snapshots, and produced 28,268 state acknowledgments. All pressure samples stayed below the 80% admission threshold. The highest VM memory reading across both runs was 14.83%. These short measurements do not establish sustained capacity or the maximum room count. The live room limit stayed at 32. See the [full measurements](room-load-40.json).

## Earlier local measurements with the previous AI ratio

These six-second windows came from an earlier local benchmark using the compact ramps above. Each pilot received about ten frames per second. No window reached the 80% admission threshold.

| Mode | Rooms × seats | Pilots + NPCs | Server CPU, one core | HTTP out | Tick p99 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Co-op | 32 × 10 | 320 + 160 | 14.86% | 81.34 Mbps | 51.48 ms |
| Teams | 32 × 10 | 320 + 0 | 13.93% | 60.93 Mbps | 51.59 ms |
| Co-op | 32 × 1 | 32 + 32 | 6.78% | 1.57 Mbps | 52.98 ms |
| Co-op | 50 × 10 | 500 + 250 | 20.19% | 106.25 Mbps | 51.23 ms |
| Co-op | 256 × 1 | 256 + 256 | 13.27% | 12.90 Mbps | 51.48 ms |

At 32 full co-op rooms, legacy frames used 169.17 Mbps in a matched run. Activity varies with launches and respawns. Peak server sockets reached 960 at 320 pilots and 1,346 at 500.
