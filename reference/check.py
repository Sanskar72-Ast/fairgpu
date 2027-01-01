import random
from itertools import product
from protocol import Ask, HOURS, LocalAgent, NAMES, Plan, Snapshot, negotiate, validate_for_commit


def oracle(snapshot, agents):
    future = sorted(HOURS - snapshot.offline - {1})
    best = (-1, -1, -1)
    for owners in product(range(4), repeat=len(future)):
        allocated = [{1}, set(), set()]
        for h, owner in zip(future, owners):
            if owner < 3:
                allocated[owner].add(h)
        coverage = full = fairness = 0
        for agent, slots, debt in zip(agents, allocated, snapshot.history):
            useful = slots.intersection(agent.eligible)
            coverage += bool(useful)
            if len(useful) >= 2 and (not agent.consecutive or any(h+1 in useful for h in useful)):
                full += 1
                fairness += debt
        best = max(best, (coverage, full, fairness))
    return best


def labs(failed):
    return (LocalAgent(frozenset((1, 2, 3)), True),
            LocalAgent(frozenset((2, 3, 4, 5)), failed),
            LocalAgent(frozenset((4, 5, 6)), True))


def run(snapshot, agents, verbose=False):
    trace = []

    def ask(q: Ask):
        assert q.epoch == snapshot.epoch
        reply = agents[q.agent].answer(q)
        trace.append((q, reply))
        return reply

    plan = negotiate(snapshot, ask)
    validate_for_commit(plan, snapshot, lambda i, s: agents[i].accepts(s))
    assert plan.score == oracle(snapshot, agents), (snapshot, agents, plan)
    if verbose:
        print(f"Epoch {snapshot.epoch}   {plan.calendar()}   {plan.score}   {len(trace)} query replies")
        for q, reply in trace:
            print(f"  {NAMES[q.agent]:6} target={q.target} pool={q.pool} skip={q.tried}"
                  f" -> {reply if reply is not None else 'EXHAUSTED'}")
    return plan


def must_reject(action):
    try:
        action()
    except ValueError:
        return
    raise AssertionError("Invalid operation succeeded")


def main():
    baseline = Snapshot(0, frozenset())
    outage = Snapshot(1, frozenset({4}))
    changed = Snapshot(2, frozenset({4}))
    assert run(baseline, labs(False), True).calendar() == "AABBCC"
    old = run(outage, labs(False), True)
    assert old.calendar() == "AABXBC"
    assert run(changed, labs(True), True).calendar() == "ABBXCC"
    assert run(Snapshot(3, frozenset({4}), (3, 2, 0)), labs(True)).calendar() == "AABXCC"
    later = (LocalAgent(frozenset({1, 4, 5}), True),
             LocalAgent(frozenset({2, 6}), False), LocalAgent(frozenset({2, 5}), False))
    assert run(Snapshot(58, frozenset({3}), (3, 1, 1)), later).slots[0] == (1, 4, 5)
    yes = lambda i, s: True
    must_reject(lambda: validate_for_commit(old, changed, yes))
    must_reject(lambda: validate_for_commit(old, outage, lambda i, s: labs(True)[i].accepts(s)))
    for bad in [((1,), (2, 3), (3, 5)), ((1,), (2, 4), (5, 6)), ((2,), (3,), (5, 6))]:
        must_reject(lambda: validate_for_commit(Plan(changed, bad), changed, yes))
    must_reject(lambda: negotiate(changed, lambda q: (1, 4)))
    try:
        def timeout(q):
            raise TimeoutError()
        negotiate(changed, timeout)
    except TimeoutError:
        pass
    else:
        raise AssertionError("Silent timeout")
    print("PASS: reversed priority, stale plan, invalid promises, double booking, outage, locked slot, malformed offer, timeout")
    rng = random.Random(2027)
    for epoch in range(4, 204):
        offline = frozenset(h for h in sorted(HOURS - {1}) if rng.random() < 0.28)
        agents = tuple(LocalAgent(frozenset(h for h in sorted(HOURS) if h >= 2 and rng.random() < 0.65)
                                  | ({1} if i == 0 else set()), rng.choice((True, False))) for i in range(3))
        run(Snapshot(epoch, offline, tuple(rng.randrange(4) for _ in range(3))), agents)
    print("PASS: 200 seeded scenarios matched exhaustive scores")


if __name__ == "__main__":
    main()
