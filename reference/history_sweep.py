from collections import Counter
from itertools import product

from check import labs, oracle
from protocol import Snapshot, negotiate, validate_for_commit


def measure(failed):
    agents = labs(failed)
    outcomes = Counter()
    replies = Counter()
    ties = 0
    for history in product(range(4), repeat=3):
        state = Snapshot(1 + int(failed), frozenset({4}), history)
        trace = []

        def ask(query):
            bundle = agents[query.agent].answer(query)
            trace.append(bundle)
            return bundle

        plan = negotiate(state, ask)
        validate_for_commit(plan, state, lambda i, hours: agents[i].accepts(hours))
        assert plan.score == oracle(state, agents)
        outcomes[plan.calendar()] += 1
        replies[len(trace)] += 1
        candidates = history[:2] if failed else history
        ties += candidates.count(min(candidates)) > 1

    print('Withdrawal' if failed else 'Outage')
    print('Calendars', dict(outcomes))
    print('Number of replies', dict(replies))
    print('Tied best pairs', ties)
    print('Mean replies', sum(k * v for k, v in replies.items()) / replies.total())


if __name__ == '__main__':
    measure(False)
    measure(True)
