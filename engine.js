/* engine.js - the five algorithms, in the browser.
 *
 * This is the same simulation as cpusched/run.py and cpusched/script.py:
 * the same rules, the same tie breaks, the same numbers. The page needs it
 * because it calculates in the browser instead of asking a server.
 */
(function (root) {
  "use strict";

  var DIRECTIVES = ["quantum", "q", "slice"];
  var DEFAULT_QUANTUM = 3;
  var WHOLE = /^-?\d+$/;

  function whole(token) {
    return WHOLE.test(token) ? Number(token) : null;
  }

  function fieldsOf(line) {
    return line.replace(/,/g, " ").replace(/=/g, " ").trim().split(/\s+/).filter(Boolean);
  }

  /* ---- the script ------------------------------------------------------- */

  function parseScript(text, fallbackQuantum) {
    var problems = [];
    var jobs = [];
    var taken = {};
    var quantum = fallbackQuantum > 0 ? fallbackQuantum : DEFAULT_QUANTUM;
    var lines = String(text == null ? "" : text).split(/\r?\n/);

    lines.forEach(function (raw, index) {
      var number = index + 1;
      var line = raw.trim();
      if (!line || line.charAt(0) === "#") return;

      var fields = fieldsOf(line);
      var head = fields[0].toLowerCase();

      if (DIRECTIVES.indexOf(head) >= 0) {
        if (fields.length !== 2) {
          problems.push({ line: number, message: "write the slice as `quantum 4`" });
          return;
        }
        var value = whole(fields[1]);
        if (value === null) {
          problems.push({ line: number, message: "the quantum must be a whole number, not " + fields[1] });
          return;
        }
        if (value < 1) {
          problems.push({ line: number, message: "the quantum must be at least 1" });
          return;
        }
        quantum = value;
        return;
      }

      if (fields.length < 3) {
        problems.push({ line: number, message: "a job line needs a name, an arrival and a burst: `P1 0 7 3`" });
        return;
      }
      if (fields.length > 4) {
        problems.push({ line: number, message: "a job line has at most four fields: name, arrival, burst, priority" });
        return;
      }

      var name = fields[0];
      if (taken[name]) {
        problems.push({ line: number, message: name + " already appears on an earlier line" });
        return;
      }
      var arrived = whole(fields[1]);
      var length = whole(fields[2]);
      var weight = fields.length === 4 ? whole(fields[3]) : 0;
      if (arrived === null || length === null || weight === null) {
        problems.push({ line: number, message: "arrival, burst and priority must be whole numbers" });
        return;
      }
      if (arrived < 0) {
        problems.push({ line: number, message: name + ": the arrival time cannot be negative" });
        return;
      }
      if (length < 1) {
        problems.push({ line: number, message: name + ": the burst time must be at least 1" });
        return;
      }
      if (weight < 0) {
        problems.push({ line: number, message: name + ": the priority cannot be negative" });
        return;
      }

      jobs.push({ name: name, arrived: arrived, length: length, weight: weight, order: jobs.length });
      taken[name] = true;
    });

    if (!jobs.length && !problems.length) {
      problems.push({ line: 0, message: "the script is empty: add at least one job line" });
    }
    return { jobs: jobs, quantum: quantum, problems: problems, lines: lines.length };
  }

  /* ---- the plans -------------------------------------------------------- */

  function entry(job, started, finished) {
    var turnaround = finished - job.arrived;
    return {
      name: job.name, arrived: job.arrived, length: job.length, weight: job.weight,
      started: started, finished: finished, turnaround: turnaround,
      wait: turnaround - job.length, respond: started - job.arrived
    };
  }

  function Plan(name, jobs, entries, gantt, quantum) {
    var rank = {};
    jobs.forEach(function (job, index) { rank[job.name] = index; });
    this.name = name;
    this.quantum = quantum == null ? null : quantum;
    this.entries = entries.slice().sort(function (a, b) { return rank[a.name] - rank[b.name]; });
    this.gantt = gantt;
  }

  Plan.prototype.label = function () {
    return this.quantum == null ? this.name : this.name + " (q=" + this.quantum + ")";
  };
  Plan.prototype.mean = function (field) {
    var total = 0;
    for (var i = 0; i < this.entries.length; i += 1) total += this.entries[i][field];
    return total / this.entries.length;
  };
  Plan.prototype.span = function () {
    return this.gantt.length ? this.gantt[this.gantt.length - 1].end : 0;
  };
  Plan.prototype.busy = function () {
    var total = 0;
    this.gantt.forEach(function (block) {
      if (block.name !== null) total += block.end - block.start;
    });
    return total;
  };
  Plan.prototype.utilisation = function () {
    return this.span() ? this.busy() / this.span() : 0;
  };
  Plan.prototype.throughput = function () {
    return this.span() ? this.entries.length / this.span() : 0;
  };
  Plan.prototype.switches = function () {
    var runs = 0;
    this.gantt.forEach(function (block) { if (block.name !== null) runs += 1; });
    return Math.max(0, runs - 1);
  };

  function arrivalOrder(jobs) {
    return jobs.slice().sort(function (a, b) {
      return a.arrived - b.arrived || a.order - b.order;
    });
  }

  function merge(gantt) {
    var out = [];
    gantt.forEach(function (block) {
      if (block.end <= block.start) return;
      var last = out[out.length - 1];
      if (last && last.name === block.name && last.end === block.start) last.end = block.end;
      else out.push({ name: block.name, start: block.start, end: block.end });
    });
    return out;
  }

  function firstCome(jobs) {
    var entries = [], gantt = [], clock = 0;
    arrivalOrder(jobs).forEach(function (job) {
      if (clock < job.arrived) {
        gantt.push({ name: null, start: clock, end: job.arrived });
        clock = job.arrived;
      }
      gantt.push({ name: job.name, start: clock, end: clock + job.length });
      entries.push(entry(job, clock, clock + job.length));
      clock += job.length;
    });
    return new Plan("FCFS", jobs, entries, gantt);
  }

  function pick(ready, rank) {
    var best = ready[0];
    for (var i = 1; i < ready.length; i += 1) {
      var a = rank(best), b = rank(ready[i]);
      if (b[0] < a[0] || (b[0] === a[0] && b[1] < a[1])) best = ready[i];
    }
    return best;
  }

  function shortestJob(jobs) {
    var pending = arrivalOrder(jobs), entries = [], gantt = [], clock = 0;
    while (pending.length) {
      var ready = pending.filter(function (job) { return job.arrived <= clock; });
      if (!ready.length) {
        gantt.push({ name: null, start: clock, end: pending[0].arrived });
        clock = pending[0].arrived;
        continue;
      }
      var job = pick(ready, function (j) { return [j.length, j.arrived]; });
      pending.splice(pending.indexOf(job), 1);
      gantt.push({ name: job.name, start: clock, end: clock + job.length });
      entries.push(entry(job, clock, clock + job.length));
      clock += job.length;
    }
    return new Plan("SJN", jobs, entries, gantt);
  }

  function shortestRemaining(jobs) {
    var pending = arrivalOrder(jobs), left = {}, started = {}, entries = [], gantt = [], clock = 0;
    jobs.forEach(function (job) { left[job.name] = job.length; });

    while (entries.length < jobs.length) {
      var ready = pending.filter(function (job) { return job.arrived <= clock; });
      if (!ready.length) {
        gantt.push({ name: null, start: clock, end: pending[0].arrived });
        clock = pending[0].arrived;
        continue;
      }
      var job = pick(ready, function (j) { return [left[j.name], j.arrived]; });
      if (started[job.name] === undefined) started[job.name] = clock;

      var upcoming = pending.filter(function (other) { return other.arrived > clock; })
        .map(function (other) { return other.arrived; });
      var stop = clock + left[job.name];
      if (upcoming.length) stop = Math.min(stop, Math.min.apply(null, upcoming));

      gantt.push({ name: job.name, start: clock, end: stop });
      left[job.name] -= stop - clock;
      clock = stop;

      if (left[job.name] === 0) {
        pending.splice(pending.indexOf(job), 1);
        entries.push(entry(job, started[job.name], clock));
      }
    }
    return new Plan("SRTN", jobs, entries, merge(gantt));
  }

  function byPriority(jobs) {
    var pending = arrivalOrder(jobs), entries = [], gantt = [], clock = 0;
    while (pending.length) {
      var ready = pending.filter(function (job) { return job.arrived <= clock; });
      if (!ready.length) {
        gantt.push({ name: null, start: clock, end: pending[0].arrived });
        clock = pending[0].arrived;
        continue;
      }
      var job = pick(ready, function (j) { return [j.weight, j.arrived]; });
      pending.splice(pending.indexOf(job), 1);
      gantt.push({ name: job.name, start: clock, end: clock + job.length });
      entries.push(entry(job, clock, clock + job.length));
      clock += job.length;
    }
    return new Plan("Priority", jobs, entries, gantt);
  }

  function timeSliced(jobs, quantum) {
    var slice = quantum > 0 ? quantum : DEFAULT_QUANTUM;
    var order = arrivalOrder(jobs), left = {}, started = {}, entries = [], gantt = [];
    var queue = [], clock = 0, next = 0;
    jobs.forEach(function (job) { left[job.name] = job.length; });

    while (next < order.length && order[next].arrived <= clock) queue.push(order[next++]);

    while (queue.length || next < order.length) {
      if (!queue.length) {
        gantt.push({ name: null, start: clock, end: order[next].arrived });
        clock = order[next].arrived;
        while (next < order.length && order[next].arrived <= clock) queue.push(order[next++]);
      }
      var job = queue.shift();
      if (started[job.name] === undefined) started[job.name] = clock;

      var run = Math.min(slice, left[job.name]);
      gantt.push({ name: job.name, start: clock, end: clock + run });
      clock += run;
      left[job.name] -= run;

      while (next < order.length && order[next].arrived <= clock) queue.push(order[next++]);

      if (left[job.name] > 0) queue.push(job);
      else entries.push(entry(job, started[job.name], clock));
    }
    return new Plan("RR", jobs, entries, merge(gantt), slice);
  }

  function runAll(jobs, quantum) {
    return [firstCome(jobs), shortestJob(jobs), shortestRemaining(jobs),
            byPriority(jobs), timeSliced(jobs, quantum)];
  }

  var api = {
    parseScript: parseScript,
    runAll: runAll,
    DEFAULT_QUANTUM: DEFAULT_QUANTUM
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.CPULab = api;
}(typeof globalThis !== "undefined" ? globalThis : this));
