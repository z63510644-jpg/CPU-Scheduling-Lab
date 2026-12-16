"""workloads.py - the three example scripts that ship with the lab."""

EXAMPLES = {
    "A": {
        "title": "A - staggered arrivals",
        "note": "Jobs arrive one after another, so the ready queue grows and shrinks.",
        "text": """# A - staggered arrivals
quantum 3
P1   0   7   3
P2   3   4   2
P3   5   2   5
P4   9   6   1
P5  14   3   4
""",
    },
    "B": {
        "title": "B - two jobs at the same moment, and an idle CPU",
        "note": "P2 and P3 arrive together and the CPU idles between 5 and 6.",
        "text": """# B - two jobs arrive together, and the CPU idles
quantum 3
P1   0   5   2
P2   6   9   1
P3   6   3   4
P4  10   4   3
P5  18   2   5
""",
    },
    "C": {
        "title": "C - a long gap, and jobs that arrive together",
        "note": "Two jobs arrive at 0 and two more at 14, and the CPU idles in "
                "between; the priority number and the burst decide the rest.",
        "text": """# C - a long gap, and jobs that arrive together
quantum 2
P1   0   4   3
P2   0   2   1
P3   0   6   2
P4  14   3   4
P5  14   5   0
""",
    },
}


def text(key):
    """The script of one example."""
    return EXAMPLES[key]["text"]
