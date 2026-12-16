"""jobs.py - one process of the workload."""


class Job:
    """A process: a name, the moment it arrives, the CPU time it needs, a priority.

    A smaller priority number means a higher priority, as in the textbook.
    """

    __slots__ = ("name", "arrived", "length", "weight")

    def __init__(self, name, arrived, length, weight=0):
        name = str(name).strip()
        if not name:
            raise ValueError("the job needs a name")
        if arrived < 0:
            raise ValueError(f"{name}: the arrival time cannot be negative")
        if length < 1:
            raise ValueError(f"{name}: the burst time must be at least 1")
        if weight < 0:
            raise ValueError(f"{name}: the priority cannot be negative")
        self.name = name
        self.arrived = arrived
        self.length = length
        self.weight = weight

    def __repr__(self):
        return (f"Job({self.name!r}, arrived={self.arrived}, "
                f"length={self.length}, weight={self.weight})")
