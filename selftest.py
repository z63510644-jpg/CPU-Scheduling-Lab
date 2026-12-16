"""selftest.py - checks the lab against numbers worked out by hand.

    python selftest.py

Every check prints PASS or FAIL; the script exits non-zero when one fails.
"""

import sys

from cpusched import ScriptError, parse, run_all
from cpusched import workloads
from cpusched.run import first_come, time_sliced

# The averages the original hand-computed run of examples A and B gives,
# in the order FCFS, SJN, SRTN, Priority, RR.
EXPECTED = {
    "A": {"wait": (3.80, 3.40, 3.00, 4.80, 5.40),
          "turnaround": (8.20, 7.80, 7.40, 9.20, 9.80),
          "respond": (3.80, 3.40, 2.40, 4.80, 1.80)},
    "B": {"wait": (4.20, 2.60, 1.80, 4.40, 4.40),
          "turnaround": (8.80, 7.20, 6.40, 9.00, 9.00),
          "respond": (4.20, 2.60, 0.60, 4.40, 2.20)},
}

passed = failed = 0


def check(name, condition, detail=""):
    global passed, failed
    if condition:
        passed += 1
        print(f"PASS  {name}")
    else:
        failed += 1
        print(f"FAIL  {name}  {detail}")


def close(a, b):
    return abs(a - b) < 1e-9


def check_averages(key):
    script = parse(workloads.text(key))
    plans = run_all(script.jobs, script.quantum)
    for metric, wanted in EXPECTED[key].items():
        got = tuple(round(plan.mean(metric), 2) for plan in plans)
        check(f"example {key}: average {metric}", got == wanted, f"got {got}, want {wanted}")


def check_invariants(key):
    script = parse(workloads.text(key))
    for plan in run_all(script.jobs, script.quantum):
        check(f"example {key} {plan.label}: every job once",
              sorted(entry.name for entry in plan.entries) == sorted(job.name for job in script.jobs))
        check(f"example {key} {plan.label}: busy time is the sum of the bursts",
              plan.busy == sum(job.length for job in script.jobs),
              f"busy {plan.busy}")
        check(f"example {key} {plan.label}: the timeline has no hole and no overlap",
              plan.gantt[0][1] == 0
              and all(a[2] == b[1] for a, b in zip(plan.gantt, plan.gantt[1:]))
              and plan.gantt[-1][2] == plan.span)
        check(f"example {key} {plan.label}: wait and response follow their definitions",
              all(entry.wait == entry.turnaround - entry.length
                  and entry.turnaround == entry.finished - entry.arrived
                  and entry.respond == entry.started - entry.arrived
                  and entry.wait >= 0 for entry in plan.entries))


def check_quantum_larger_than_everything():
    """A quantum longer than every burst must give the FCFS numbers."""
    script = parse(workloads.text("A"))
    plain = first_come(script.jobs)
    sliced = time_sliced(script.jobs, 99)
    check("a quantum longer than every burst repeats FCFS",
          [entry.as_dict() for entry in plain.entries] == [entry.as_dict() for entry in sliced.entries]
          and plain.gantt == sliced.gantt)


def check_parser():
    bad = ["P1 0 7\nP1 1 2\n", "P1 0 0\n", "P1 zero 7\n", "", "quantum 0\nP1 0 1\n",
           "P1 0 7 2 9\n"]
    for text in bad:
        try:
            parse(text)
        except ScriptError:
            check(f"the parser rejects {text!r}", True)
        else:
            check(f"the parser rejects {text!r}", False, "it accepted the text")
    script = parse("quantum=5\n# comment\nP1, 0, 7, 3\n\nP2\t2\t1\n")
    check("the parser reads commas, tabs, comments and quantum=",
          script.quantum == 5 and len(script.jobs) == 2
          and script.jobs[1].weight == 0)


def main():
    for key in EXPECTED:
        check_averages(key)
        check_invariants(key)
    check_quantum_larger_than_everything()
    check_parser()
    print(f"\n{passed} passed, {failed} failed")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
