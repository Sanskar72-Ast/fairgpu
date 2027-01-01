# FairGPU

[Try the simulation](https://sanskar72-ast.github.io/fairgpu/) · [Watch the demo](https://sanskar72-ast.github.io/fairgpu/demo.html) · [Read the paper](https://sanskar72-ast.github.io/fairgpu/paper.html) · [Research and guides](https://sanskar72-ast.github.io/fairgpu/#research)

A scheduling experiment by meditants for HackOrbit, problem 5.

Three labs booked the same GPU for two hours each. An hour into the day, the lab cancels slot 4. Boreal can still finish by splitting its job across slots 3 and 5. Then its checkpoint fails.

Now both Boreal and Atlas need slot 2. Who gives it up?

Atlas does. Either choice lets two labs finish, and everyone still gets a demo. Boreal has had to settle for a smaller result twice before. Atlas has only had to do that once. That single difference decides who gets the hour.

The harder question is how much Boreal needs to tell the scheduler. Its agent can rule out every pair left after Atlas takes slot 2 without saying what went wrong. Even that short answer gives something away. [The paper](docs/paper.pdf) measures how much an observer could work out from those replies.

## Try it

Open [docs/index.html](docs/index.html) in a browser. The simulation runs locally. You can also serve the site from the project root.

```sh
python3 -m http.server 8000 --directory docs
```

Open [localhost:8000](http://localhost:8000). The [captioned walkthrough](docs/walkthrough.mp4) is in the same folder.

1. Take slot 4 offline. Cobalt gets a limited result.
2. Withdraw Boreal’s offer. Atlas keeps its completed hour, Boreal takes 2 and 3, and Cobalt takes 5 and 6.
3. Open **Negotiation** to see which alternatives the labs ruled out. **Benchmark** compares the agreement with every possible calendar, including calendars with idle hours.
4. Under **Schedule**, change Atlas’s past shortfalls from 1 to 3. Slot 2 moves back to Atlas. Reset restores the original history.

## Why slot 2 changes hands

The lab first maximizes how many groups can show anything. Next it maximizes full runs. If plans still tie, the one giving full runs to labs with more past shortfalls wins. Only completed demo cycles count toward that history.

| Event | 1 | 2 | 3 | 4 | 5 | 6 | History score |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Original | Atlas | Atlas | Boreal | Boreal | Cobalt | Cobalt | 3 |
| Outage | Atlas | Atlas | Boreal | Offline | Boreal | Cobalt | 3 |
| Withdrawal | Atlas | Boreal | Boreal | Offline | Cobalt | Cobalt | 2 |

After the withdrawal, letting Atlas finish would give the same coverage and number of full runs. Boreal has two past shortfalls to Atlas’s one, so it gets priority. Cobalt can finish either way.

## How it works

Each lab runs in a separate browser worker. The scheduler ranks outcome triples and asks one lab at a time for a bundle of usable hours. When a lab has exhausted its options, the scheduler backtracks. The first feasible triple is optimal if all agents report every relevant alternative truthfully. Equal scores follow a fixed lab order.

The scheduler sends each lab its allocation for confirmation. Changing the stage or the history starts a new round and invalidates older replies. The evaluator checks the committed result independently. Four open hours with four choices each, including idle, give 256 calendars after the outage.

The rules are synthetic and visible in the source. Workers keep the negotiation messages narrow, but anyone with the browser can inspect the fixture. The disclosure check counts how many rule sets could reproduce a lab’s replies in one round. A negative answer can give away as much as a positive one. This is a simulation, with no live GPU jobs or language model calls.

## Reproduce the checks

The browser tests use Node’s built-in test runner. The independent Python model needs Python 3.10 or later. Neither requires installing packages.

```sh
node --test tests/scheduler.test.cjs
python3 -B reference/check.py
python3 -B reference/disclosure.py
python3 -B reference/history_sweep.py
```

The JavaScript tests cover 64 histories at each of the three stages, invalid replies and stale commitments. The Python check compares 200 seeded variations of availability, adjacency and history with exhaustive search.

The history sweep shows why score alone can miss a bias. After Boreal’s withdrawal, Atlas wins 40 of 64 histories. Boreal wins 24. Each has the stronger claim 24 times, but the fixed search order awards all 16 ties to Atlas. You can reproduce a tie by setting their histories equal in the app.

## Reading

[Research paper](docs/paper.pdf) · [System architecture](docs/architecture.pdf) · [Negotiation algorithm](docs/algorithm.pdf)

The [research section](https://sanskar72-ast.github.io/fairgpu/#research) links to the original papers below and describes how each shaped the simulation.

- Mahajan et al., *Themis: Fair and Efficient GPU Cluster Scheduling*, figure 6. Shared visibility and exclusive allocation.
- Song et al., *Decentralized Multi-Project Scheduling via Multi-Unit Combinatorial Auction*, algorithm 1. Offers for bundles of hours.
- Singh and Weiskircher, *A multi-agent system for decentralised fractional shared resource constraint scheduling*, section 2. Local decisions and historical burden.
- Chapman et al., *Decentralised Dynamic Task Allocation Using Overlapping Potential Games*, figure 2. Replanning as circumstances change.
- Bianchi et al., *How Well Can LLMs Negotiate? Negotiation Arena Platform and Analysis*, figure 7. Why persuasive wording stays out of the score.
