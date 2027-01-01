from itertools import product
from check import labs
from protocol import Ask, HOURS, LocalAgent, NAMES, Snapshot, negotiate


def catalogue(snapshot, agent_id, worker):
    pool = tuple(sorted(HOURS - snapshot.offline - (set() if agent_id == 0 else {1})))
    rows = []
    for target in (1, 2):
        tried = []
        while True:
            offer = worker.answer(Ask(snapshot.epoch, agent_id, target, pool, tuple(tried)))
            if offer is None:
                break
            tried.append(offer)
            rows.append((target, offer))
    return rows


def compare(failed):
    state = Snapshot(1 + int(failed), frozenset({4}))
    agents = labs(failed)
    trace = []

    def ask(query):
        answer = agents[query.agent].answer(query)
        trace.append((query, answer))
        return answer

    plan = negotiate(state, ask)
    positive = sum(answer is not None for _, answer in trace)
    total = 0
    print(plan.calendar(), "  rules left out of 32   selective / all bundles")
    for i, name in enumerate(NAMES):
        actual = catalogue(state, i, agents[i])
        total += len(actual)
        selective = all_bundles = 0
        for *mask, consecutive in product((False, True), repeat=5):
            allowed = {h for h, bit in zip([2, 3, 5, 6], mask) if bit}
            if i == 0:
                allowed.add(1)
            candidate = LocalAgent(frozenset(allowed), consecutive)
            if all(candidate.answer(q) == reply for q, reply in trace if q.agent == i):
                selective += 1
            if catalogue(state, i, candidate) == actual:
                all_bundles += 1
        print(f"{name:8} {selective:2} / {all_bundles:2}")
    print(f"{positive} offers, {len(trace)-positive} exhausted, {total} all-bundle offers")


if __name__ == "__main__":
    compare(False)
    compare(True)
