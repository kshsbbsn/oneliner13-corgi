# Corgi Astronaut Slurping Ramen in Zero Gravity

[![make.fun bounty](https://make.fun/badge/u-anhtan7d123-corgi-astronaut-slurping-ramen-in-zero-f73bc4e8.svg)](https://make.fun/bounty/u-anhtan7d123-corgi-astronaut-slurping-ramen-in-zero-f73bc4e8)
[![rank](https://make.fun/badge/u-anhtan7d123-corgi-astronaut-slurping-ramen-in-zero-f73bc4e8/kshsbbsn/oneliner13-corgi/rank.svg)](https://make.fun/bounty/u-anhtan7d123-corgi-astronaut-slurping-ramen-in-zero-f73bc4e8/leaderboard)
[![reward](https://make.fun/badge/u-anhtan7d123-corgi-astronaut-slurping-ramen-in-zero-f73bc4e8/kshsbbsn/oneliner13-corgi/reward.svg)](https://make.fun/bounty/u-anhtan7d123-corgi-astronaut-slurping-ramen-in-zero-f73bc4e8)

A cheerful corgi in a little white-and-orange astronaut suit floats weightlessly
inside a spacecraft cabin, happily slurping instant ramen with chopsticks.
Wavy noodles drift from the steaming cup to its open mouth, a loose noodle
loop and broth droplets float nearby, and through the big round porthole
behind it, Earth glows blue and green among the stars.

## How it works

`main.ts` is a self-contained illustration renderer written with the Node.js
standard library only — no image assets and no dependencies. It rasterises
vector-style shapes (ellipses, capsules, polygons, arcs, bezier steam curls)
at 2x resolution, box-downsamples for anti-aliasing, and encodes the result
with a hand-rolled PNG encoder.

## Run

```sh
node main.ts
```

This writes a 1024x1024 PNG to `/output/entry.png` (falling back to
`./entry.png` if `/output` is not writable). Set `ENTRY_OUT` to override the
output path:

```sh
ENTRY_OUT=./entry.png node main.ts
```

## License

MIT
