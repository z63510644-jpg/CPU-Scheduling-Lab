"""CPU Scheduling Lab - five CPU scheduling algorithms on one workload.

The package is small and each module has one job:

    jobs.py       what a job is
    script.py     the plain-text script the lab reads
    run.py        the five algorithms and the numbers they produce
    report.py     the text report the command line prints
    workloads.py  the example scripts that ship with the lab
"""

from .jobs import Job
from .run import DEFAULT_QUANTUM, Entry, Plan, run_all
from .script import Script, ScriptError, parse

__all__ = ["Job", "Entry", "Plan", "Script", "ScriptError", "parse", "run_all",
           "DEFAULT_QUANTUM"]
