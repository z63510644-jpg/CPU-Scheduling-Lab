"""script.py - the job script, the plain-text format the lab reads.

    # a comment
    quantum 4
    P1  0  7  3
    P2  3  4  2

Blank lines and lines that start with # are ignored. `quantum N` sets the
Round Robin slice. Every other line is one job:

    name  arrival  burst  [priority]

The fields may be separated by spaces, tabs or commas, and the priority may be
left out (it is then 0). All the problems of the text are collected, with their
line numbers, before anything is simulated.
"""

from .jobs import Job

DIRECTIVES = ("quantum", "q", "slice")


class ScriptError(Exception):
    """Every problem found in the text: a list of (line number, message)."""

    def __init__(self, problems):
        self.problems = list(problems)
        super().__init__("; ".join(f"line {n}: {m}" for n, m in self.problems))


class Script:
    """A parsed workload: the jobs and the Round Robin quantum."""

    def __init__(self, jobs, quantum, lines=0):
        self.jobs = jobs
        self.quantum = quantum
        self.lines = lines

    def __len__(self):
        return len(self.jobs)


def _fields(line):
    """Split a line on spaces, tabs, commas and the = of `quantum=4`."""
    cleaned = line.replace(",", " ").replace("=", " ")
    return cleaned.split()


def parse(text, quantum=3):
    """Read a job script. Raises ScriptError when any line is wrong."""
    problems, jobs, taken = [], [], set()

    for number, raw in enumerate(text.splitlines(), 1):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue

        fields = _fields(line)
        head = fields[0].lower()

        if head in DIRECTIVES:
            if len(fields) != 2:
                problems.append((number, "write the slice as `quantum 4`"))
                continue
            try:
                value = int(fields[1])
            except ValueError:
                problems.append((number, f"the quantum must be a whole number, not {fields[1]!r}"))
                continue
            if value < 1:
                problems.append((number, "the quantum must be at least 1"))
                continue
            quantum = value
            continue

        if len(fields) < 3:
            problems.append((number, "a job line needs a name, an arrival and a burst: `P1 0 7 3`"))
            continue
        if len(fields) > 4:
            problems.append((number, "a job line has at most four fields: name, arrival, burst, priority"))
            continue

        name = fields[0]
        if name in taken:
            problems.append((number, f"{name} already appears on an earlier line"))
            continue
        try:
            arrived, length = int(fields[1]), int(fields[2])
            weight = int(fields[3]) if len(fields) == 4 else 0
        except ValueError:
            problems.append((number, "arrival, burst and priority must be whole numbers"))
            continue
        try:
            jobs.append(Job(name, arrived, length, weight))
        except ValueError as err:
            problems.append((number, str(err)))
            continue
        taken.add(name)

    if not jobs and not problems:
        problems.append((0, "the script is empty: add at least one job line"))
    if problems:
        raise ScriptError(problems)
    return Script(jobs, quantum, len(text.splitlines()))
