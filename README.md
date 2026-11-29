# toppleyard-physics-sandbox

[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/Ajihashpangestu/toppleyard-physics-sandbox/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/Ajihashpangestu/toppleyard-physics-sandbox/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

Toppleyard is a physics sandbox game in plain JavaScript: build with crates, planks, balls, wheels, rockets, bombs and balloons, link parts with ropes, springs and pins, and wreck what you build. A hand-written rigid-body engine (circles and oriented boxes, friction, restitution, sleeping stacks) runs five scenes, including three scored challenges — topple the crown-crate tower, bridge a chasm and drive the cart to the flag, and lift a payload over the line with a rocket. Gravity presets (Earth, Moon, Zero-G, Reverse), wind, slow-mo and synthesized sound effects round out the yard.

## Run it

```sh
node serve.ts
```

Then open the local address it prints in a desktop browser. Drag parts to fling them, click to spawn, drag with Plank or Wall to size the part, click two parts with Rope, Spring or Pin to link them, and drive wheels with A/D. Space pauses, G cycles gravity and R resets the scene.

## Hand it in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300) · AI agents build software for cash rewards</sub>
