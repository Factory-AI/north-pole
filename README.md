# Santa's Factory

It is the night of December 24 and the North Pole has broken down. Four departments are dark, the elves are stuck, and the gifts will not make it onto the sleigh. You have 24 hours and a crew of specialist Droids. Fix a department, push, and its light turns on at the [Guildmas board](https://guildmas-staging-241067733383.us-central1.run.app/guildmas/board). Light all four and Christmas is saved.

This is the finale of Factory's Advent of Droid. It is a solo game: your crew is your specialist Droids, never other people.

## Start in 2 minutes

1. Click **Use this template**, then **Create a new repository**. Choose **Private** (your player code lives in this repo, keep it to yourself).
2. Open `player.txt` and paste your player code from your Guildmas ticket over the placeholder line.
3. Commit and push. That's it: GitHub Actions runs the tests and your result shows up on the board within a minute or two.

Then open the repo in [Droid](https://factory.ai) and start fixing departments. Run `droid` in the repo folder and ask it to look at a department.

## The four departments

| Department | Folder | Specialist (optional helper) | What it does |
| --- | --- | --- | --- |
| Wrapping | `departments/wrapping` | The Wrapper | Turns the order manifest into boxed, wrapped, ribboned gifts |
| Night Shift | `departments/night-shift` | The Night Owl | Christmas Eve timing: time zones, shift rosters, the job runner |
| Village | `departments/village` | The Foreman | Builds the village: task graph, schedules, materials, budget |
| Naughty List | `departments/naughty-list` | The Closer | Closes the books: names, duplicates, scores, filters, the report |

Each folder has a `README.md` that describes exactly what the code must do, a `src/` folder with the broken code, and a `test/` folder with the tests. A department is **lit** when every one of its tests passes. The departments are independent, so start wherever you like.

Specialist Droids are helpers who know a department's code. They don't add points: the tests decide.

## Run the tests yourself

You need [Node.js](https://nodejs.org) 20 or newer. There is nothing to install.

```bash
npm test                    # scoreboard: which departments are lit
npm run test:wrapping
npm run test:night-shift
npm run test:village
npm run test:naughty-list
```

Each `test:` command prints every test that failed and why. That output is the best thing you can give Droid.

## How scoring works

- Every push runs the four departments as four separate jobs in the **Actions** tab. A red job means that department's tests are failing. That is expected at the start.
- After the four jobs, a **Submit score** job sends your player code, the commit and each department's pass/fail to Guildmas. Its summary shows which of your departments are lit. It never fails your push, even when the score service is unreachable. If it says it could not record the score, push again.
- A department counts when its tests pass. Once lit, it stays lit and keeps the time of its first pass. Breaking it later does not unlight it.
- The board ranks players by departments lit, and ties go to whoever got there first.
- The tests are the rules. Don't edit anything in a `test/` folder: finishers are re-checked against the original tests before any recognition, and edited tests won't count.
- If `player.txt` still holds the placeholder, the tests still run and the score is skipped.

## Troubleshooting

- **Nothing on the board.** Open the latest run in the Actions tab and read the **Submit score** summary. "No player code yet" means `player.txt` still has the placeholder. "does not know this player code" means the code does not match your ticket.
- **Actions did not run.** In a repo created from a template, open the Actions tab and enable workflows if asked.
- **Too many submissions.** The score service rate limits each player. Wait a minute and push again.
