"""run.py - the five algorithms and the numbers they produce.

Every algorithm takes the jobs and returns a Plan:

    plan.entries   one Entry per job, in the order the jobs were given
    plan.gantt     [(name, start, end)], with name None while the CPU is idle

Ties always go to the earlier arrival, then to the order of the jobs in the
script, so the same script always gives the same numbers.
"""

from collections import deque

DEFAULT_QUANTUM = 3


class Entry:
    """What happened to one job inside one plan."""

    __slots__ = ("name", "arrived", "length", "weight",
                 "started", "finished", "turnaround", "wait", "respond")

    def __init__(self, job, started, finished):
        self.name = job.name
        self.arrived = job.arrived
        self.length = job.length
        self.weight = job.weight
        self.started = started
        self.finished = finished
        self.turnaround = finished - job.arrived
        self.wait = self.turnaround - job.length
        self.respond = started - job.arrived

    def as_dict(self):
        return {name: getattr(self, name) for name in self.__slots__}


class Plan:
    """The result of one algorithm on one workload."""

    def __init__(self, name, jobs, entries, gantt, quantum=None):
        order = {job.name: index for index, job in enumerate(jobs)}
        self.name = name
        self.entries = sorted(entries, key=lambda entry: order[entry.name])
        self.gantt = gantt
        self.quantum = quantum

    @property
    def label(self):
        return self.name if self.quantum is None else f"{self.name} (q={self.quantum})"

    def mean(self, field):
        """The average of one metric over every job."""
        return sum(getattr(entry, field) for entry in self.entries) / len(self.entries)

    @property
    def span(self):
        """From time 0 to the moment the last job finished."""
        return self.gantt[-1][2] if self.gantt else 0

    @property
    def busy(self):
        """The time the CPU spent running a job rather than waiting for one."""
        return sum(end - start for name, start, end in self.gantt if name is not None)

    @property
    def utilisation(self):
        """Busy time over the whole span, between 0 and 1."""
        return self.busy / self.span if self.span else 0.0

    @property
    def throughput(self):
        """Finished jobs per time unit."""
        return len(self.entries) / self.span if self.span else 0.0

    @property
    def switches(self):
        """How often the CPU started a run: the number of runs minus one."""
        runs = sum(1 for name, start, end in self.gantt if name is not None)
        return max(0, runs - 1)

    def as_dict(self):
        return {
            "name": self.name,
            "label": self.label,
            "quantum": self.quantum,
            "entries": [entry.as_dict() for entry in self.entries],
            "gantt": [{"name": n, "start": s, "end": e} for n, s, e in self.gantt],
            "mean": {f: self.mean(f) for f in ("wait", "turnaround", "respond")},
            "span": self.span,
            "busy": self.busy,
            "utilisation": self.utilisation,
            "throughput": self.throughput,
            "switches": self.switches,
        }


def _arrival_order(jobs):
    """By arrival time; sorted() is stable, so equal arrivals keep script order."""
    return sorted(jobs, key=lambda job: job.arrived)


def _merge(gantt):
    """Join the neighbouring slices of the same job into one block."""
    merged = []
    for name, start, end in gantt:
        if end <= start:
            continue
        if merged and merged[-1][0] == name and merged[-1][2] == start:
            merged[-1] = (name, merged[-1][1], end)
        else:
            merged.append((name, start, end))
    return merged


def first_come(jobs):
    """FCFS: run in order of arrival, each job to its end."""
    entries, gantt, clock = [], [], 0
    for job in _arrival_order(jobs):
        if clock < job.arrived:
            gantt.append((None, clock, job.arrived))
            clock = job.arrived
        gantt.append((job.name, clock, clock + job.length))
        entries.append(Entry(job, clock, clock + job.length))
        clock += job.length
    return Plan("FCFS", jobs, entries, gantt)


def shortest_job(jobs):
    """SJN: always run the ready job with the smallest burst."""
    pending = _arrival_order(jobs)
    entries, gantt, clock = [], [], 0
    while pending:
        ready = [job for job in pending if job.arrived <= clock]
        if not ready:
            gantt.append((None, clock, pending[0].arrived))
            clock = pending[0].arrived
            continue
        job = min(ready, key=lambda j: (j.length, j.arrived))
        pending.remove(job)
        gantt.append((job.name, clock, clock + job.length))
        entries.append(Entry(job, clock, clock + job.length))
        clock += job.length
    return Plan("SJN", jobs, entries, gantt)


def shortest_remaining(jobs):
    """SRTN: SJN that a shorter newcomer can interrupt."""
    pending = _arrival_order(jobs)
    left = {job.name: job.length for job in jobs}
    started = {}
    entries, gantt, clock = [], [], 0

    while len(entries) < len(jobs):
        ready = [job for job in pending if job.arrived <= clock]
        if not ready:
            gantt.append((None, clock, pending[0].arrived))
            clock = pending[0].arrived
            continue

        job = min(ready, key=lambda j: (left[j.name], j.arrived))
        started.setdefault(job.name, clock)

        upcoming = [other.arrived for other in pending if other.arrived > clock]
        stop = clock + left[job.name]
        if upcoming:
            stop = min(stop, min(upcoming))

        gantt.append((job.name, clock, stop))
        left[job.name] -= stop - clock
        clock = stop

        if left[job.name] == 0:
            pending.remove(job)
            entries.append(Entry(job, started[job.name], clock))

    return Plan("SRTN", jobs, entries, _merge(gantt))


def by_priority(jobs):
    """Priority: the ready job with the smallest priority number runs next.

    Not preemptive: once a job starts it keeps the CPU to its end.
    """
    pending = _arrival_order(jobs)
    entries, gantt, clock = [], [], 0
    while pending:
        ready = [job for job in pending if job.arrived <= clock]
        if not ready:
            gantt.append((None, clock, pending[0].arrived))
            clock = pending[0].arrived
            continue
        job = min(ready, key=lambda j: (j.weight, j.arrived))
        pending.remove(job)
        gantt.append((job.name, clock, clock + job.length))
        entries.append(Entry(job, clock, clock + job.length))
        clock += job.length
    return Plan("Priority", jobs, entries, gantt)


def time_sliced(jobs, quantum=DEFAULT_QUANTUM):
    """RR: one slice each, then the job goes to the back of the queue."""
    if quantum < 1:
        raise ValueError("the time quantum must be at least 1")

    order = _arrival_order(jobs)
    left = {job.name: job.length for job in jobs}
    started = {}
    entries, gantt = [], []
    queue = deque()
    clock = 0
    nxt = 0

    while nxt < len(order) and order[nxt].arrived <= clock:
        queue.append(order[nxt])
        nxt += 1

    while queue or nxt < len(order):
        if not queue:
            gantt.append((None, clock, order[nxt].arrived))
            clock = order[nxt].arrived
            while nxt < len(order) and order[nxt].arrived <= clock:
                queue.append(order[nxt])
                nxt += 1

        job = queue.popleft()
        started.setdefault(job.name, clock)

        run = min(quantum, left[job.name])
        gantt.append((job.name, clock, clock + run))
        clock += run
        left[job.name] -= run

        while nxt < len(order) and order[nxt].arrived <= clock:
            queue.append(order[nxt])
            nxt += 1

        if left[job.name] > 0:
            queue.append(job)
        else:
            entries.append(Entry(job, started[job.name], clock))

    return Plan("RR", jobs, entries, _merge(gantt), quantum)


ALGORITHMS = (
    ("FCFS", first_come),
    ("SJN", shortest_job),
    ("SRTN", shortest_remaining),
    ("Priority", by_priority),
    ("RR", time_sliced),
)


def run_all(jobs, quantum=DEFAULT_QUANTUM):
    """The five algorithms on the same workload, in the order they are listed."""
    return [function(jobs, quantum) if name == "RR" else function(jobs)
            for name, function in ALGORITHMS]
