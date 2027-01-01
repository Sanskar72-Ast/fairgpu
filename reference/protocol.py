from dataclasses import dataclass
from itertools import combinations, product
from typing import Callable

NAMES = ("Atlas", "Boreal", "Cobalt")
HOURS = frozenset(range(1, 7))
Bundle = tuple[int, ...]
Targets = tuple[int, int, int]
Allocation = tuple[Bundle, Bundle, Bundle]


@dataclass(frozen=True)
class Snapshot:
    epoch: int
    offline: frozenset[int]
    history: Targets = (1, 2, 0)

    def __post_init__(self):
        if not self.offline <= HOURS - {1} or len(self.history) != 3:
            raise ValueError("Bad calendar or history")
        if any(type(h) is not int or h < 0 for h in self.history):
            raise ValueError("Invalid shortfall count")


@dataclass(frozen=True)
class Ask:
    epoch: int
    agent: int
    target: int
    pool: Bundle
    tried: tuple[Bundle, ...]


@dataclass(frozen=True)
class Plan:
    snapshot: Snapshot
    slots: Allocation

    @property
    def targets(self):
        return tuple(min(2, len(s)) for s in self.slots)

    @property
    def score(self):
        return score(self.targets, self.snapshot.history)

    def calendar(self):
        cells = ["X" if h in self.snapshot.offline else "-" for h in sorted(HOURS)]
        for name, hours in zip(NAMES, self.slots):
            for h in hours:
                cells[h - 1] = name[0]
        return "".join(cells)


def score(targets, history):
    return (sum(t > 0 for t in targets), targets.count(2),
            sum(h for t, h in zip(targets, history) if t == 2))


@dataclass(frozen=True)
class LocalAgent:
    eligible: frozenset[int]
    consecutive: bool

    def accepts(self, slots: Bundle) -> bool:
        return (set(slots) <= self.eligible
                and (len(slots) < 2 or not self.consecutive
                     or any(y == x + 1 for x, y in zip(slots, slots[1:]))))

    def answer(self, query: Ask) -> Bundle | None:
        for witness in combinations(query.pool, query.target):
            if not self.accepts(witness):
                continue
            slots = witness
            if query.agent == 0 and 1 not in witness:
                if query.target < 2 or any(self.accepts((1, h)) for h in witness):
                    continue
                slots = (1,) + witness
            if slots not in query.tried:
                return slots
        return None


def negotiate(snapshot: Snapshot, ask: Callable[[Ask], Bundle | None]) -> Plan:
    def search(targets, remaining, prefix):
        i = len(prefix)
        if sum(targets[i:]) > len(remaining):
            return None
        if i == 3:
            return Plan(snapshot, prefix)
        tried = []
        while True:
            query = Ask(snapshot.epoch, i, targets[i], tuple(sorted(remaining)), tuple(tried))
            offer = ask(query)
            if offer is None:
                return None
            if (min(2, len(offer)) != targets[i] or len(offer) > (3 if i == 0 else 2)
                    or offer in tried
                    or any(type(h) is not int for h in offer)
                    or tuple(sorted(set(offer))) != offer or not set(offer) <= remaining
                    or (i == 0 and 1 not in offer)):
                raise ValueError("Invalid offer")
            result = search(targets, remaining.difference(offer), prefix + (offer,))
            if result is not None:
                return result
            tried.append(offer)

    available = HOURS - snapshot.offline
    targets = product((2, 1), (2, 1, 0), (2, 1, 0))
    for t in sorted(targets, key=lambda t: score(t, snapshot.history), reverse=True):
        if sum(t) <= len(available):
            result = search(t, available, ())
            if result is not None:
                return result
    raise RuntimeError("No agreement. Check the completed-slot assumption.")


def validate_for_commit(plan: Plan, current: Snapshot, confirm: Callable[[int, Bundle], bool]):
    if plan.snapshot != current:
        raise ValueError("Stale plan")
    if len(plan.slots) != 3 or 1 not in plan.slots[0]:
        raise ValueError("Missing group or changed completed hour")
    free = HOURS - current.offline
    for i, slots in enumerate(plan.slots):
        if (len(slots) > (3 if i == 0 else 2) or any(type(h) is not int for h in slots)
                or tuple(sorted(set(slots))) != slots or not set(slots) <= free):
            raise ValueError("Invalid or conflicting allocation")
        free = free.difference(slots)
        if confirm(i, slots) is not True:
            raise ValueError("Missing or negative confirmation")
