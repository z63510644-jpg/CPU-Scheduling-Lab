"""report.py - the text report the command line prints."""

RULE = "-" * 86

HEADER = ("job", "arrive", "burst", "prio", "start", "finish", "turnaround", "wait", "respond")


def entry_table(plan):
    """One algorithm: the numbers of every job."""
    lines = [plan.label, RULE,
             "  ".join(f"{title:>9s}" if index else f"{title:>6s}"
                       for index, title in enumerate(HEADER))]
    for entry in plan.entries:
        values = (entry.name, entry.arrived, entry.length, entry.weight, entry.started,
                  entry.finished, entry.turnaround, entry.wait, entry.respond)
        lines.append("  ".join(f"{value:>9}" if index else f"{value:>6}"
                               for index, value in enumerate(values)))
    lines.append(f"{'mean':>6s}" + "  " + " " * 9 + "  " + " " * 9 + "  " + " " * 9
                 + "  " + " " * 9 + "  " + " " * 9
                 + f"{plan.mean('turnaround'):>9.2f}  {plan.mean('wait'):>9.2f}"
                 + f"  {plan.mean('respond'):>9.2f}")
    return "\n".join(lines)


def summary_table(plans):
    """The five algorithms side by side."""
    lines = ["comparison", RULE,
             f"{'algorithm':>14s}  {'wait':>7s}  {'turn':>7s}  {'respond':>7s}"
             f"  {'cpu':>6s}  {'jobs/u':>6s}  {'switch':>6s}"]
    for plan in plans:
        lines.append(f"{plan.label:>14s}  {plan.mean('wait'):>7.2f}"
                     f"  {plan.mean('turnaround'):>7.2f}  {plan.mean('respond'):>7.2f}"
                     f"  {100 * plan.utilisation:>5.1f}%  {plan.throughput:>6.3f}"
                     f"  {plan.switches:>6d}")
    return "\n".join(lines)


def gantt_line(plan):
    """The timeline as one line of text."""
    blocks = ["idle %d-%d" % (start, end) if name is None else f"{name} {start}-{end}"
              for name, start, end in plan.gantt]
    return "timeline  " + " | ".join(blocks)


def report(script, plans):
    """Everything, for one workload."""
    jobs = ", ".join(f"{job.name}({job.arrived},{job.length},{job.weight})" for job in script.jobs)
    parts = ["=" * 86,
             f" {len(script.jobs)} jobs: {jobs}",
             f" round robin quantum: {script.quantum}",
             "=" * 86]
    for plan in plans:
        parts += ["", entry_table(plan), gantt_line(plan)]
    parts += ["", summary_table(plans), ""]
    return "\n".join(parts)
