"""lab.py - run the CPU scheduling lab from the command line.

    python lab.py                      the three examples, all five algorithms
    python lab.py --example B          one example
    python lab.py --script jobs.txt    your own job script
    python lab.py --example A --quantum 4
    python lab.py --json               machine readable results
"""

import argparse
import json
import os
import sys

from cpusched import DEFAULT_QUANTUM, ScriptError, parse, run_all
from cpusched import report as text_report
from cpusched import workloads


def run_one(name, source, quantum, as_json):
    """Parse one script, run the five algorithms, print the results."""
    script = parse(source, quantum)
    plans = run_all(script.jobs, script.quantum)
    if as_json:
        print(json.dumps({"workload": name, "quantum": script.quantum,
                          "jobs": [job.__repr__() for job in script.jobs],
                          "plans": [plan.as_dict() for plan in plans]}, indent=2))
    else:
        print(text_report.report(script, plans))
    return script, plans


def main(argv=None):
    parser = argparse.ArgumentParser(description="Five CPU scheduling algorithms on one workload.")
    parser.add_argument("--example", default=None, choices=sorted(workloads.EXAMPLES),
                        help="run one of the example scripts")
    parser.add_argument("--script", default=None, help="path of a job script to read")
    parser.add_argument("--quantum", type=int, default=DEFAULT_QUANTUM,
                        help="Round Robin quantum when the script does not set one (default: %(default)s)")
    parser.add_argument("--json", action="store_true", help="print JSON instead of the report")
    args = parser.parse_args(argv)

    if args.script:
        with open(args.script, encoding="utf-8") as handle:
            sources = [(os.path.basename(args.script), handle.read())]
    elif args.example:
        sources = [(args.example, workloads.text(args.example))]
    else:
        sources = [(key, workloads.text(key)) for key in sorted(workloads.EXAMPLES)]

    try:
        for name, source in sources:
            if not args.json:
                print(f"\n### workload {name}: {workloads.EXAMPLES[name]['title']}"
                      if name in workloads.EXAMPLES else f"\n### workload {name}")
            run_one(name, source, args.quantum, args.json)
    except ScriptError as err:
        for number, message in err.problems:
            print(f"line {number}: {message}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
