/* ui.js - reads the script, calls the engine, draws the three views. */
(function () {
  "use strict";

  /* one accent per algorithm, used in the table and in the timeline */
  var ACCENTS = ["#2f6fed", "#0e9f6e", "#7a5af8", "#e8850c", "#d6298c"];
  /* one calm colour per job, so the same job looks the same in every lane */
  var JOBS = ["#3f7ef7", "#12a273", "#7a5af8", "#e08b12", "#d9488b", "#0e9bb5", "#5b6b8c", "#a1721f"];
  var NS = "http://www.w3.org/2000/svg";
  var LINE = 22;

  var scriptBox = document.getElementById("script");
  var quantumBox = document.getElementById("quantum");
  var gutter = document.getElementById("gutter");
  var marks = document.getElementById("marks");
  var problemsBox = document.getElementById("problems");
  var countBadge = document.getElementById("count");
  var verdict = document.getElementById("verdict");
  var ledgerBody = document.querySelector("#ledger tbody");
  var lanes = document.getElementById("lanes");
  var legend = document.getElementById("legend");
  var jobsBody = document.querySelector("#jobs tbody");
  var detailTitle = document.getElementById("detail-title");
  var detailNote = document.getElementById("detail-note");

  var selected = 0;

  function accent(index) { return ACCENTS[index % ACCENTS.length]; }
  function jobColour(index) { return JOBS[index % JOBS.length]; }

  function el(tag, attrs, text) {
    var node = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (key) { node.setAttribute(key, attrs[key]); });
    if (text != null) node.textContent = text;
    return node;
  }

  function svg(tag, attrs, text) {
    var node = document.createElementNS(NS, tag);
    if (attrs) Object.keys(attrs).forEach(function (key) { node.setAttribute(key, attrs[key]); });
    if (text != null) node.textContent = text;
    return node;
  }

  function fixed(value) { return value.toFixed(2); }

  /* ---- the text ---------------------------------------------------------- */

  function quantumOfText(text) {
    var match = /^\s*(?:quantum|q|slice)\s*=?\s*(\d+)\s*$/im.exec(text);
    return match ? Number(match[1]) : null;
  }

  function setQuantumInText(text, value) {
    var line = "quantum " + value;
    if (/^\s*(?:quantum|q|slice)\s*=?\s*\d+\s*$/im.test(text)) {
      return text.replace(/^\s*(?:quantum|q|slice)\s*=?\s*\d+\s*$/im, line);
    }
    return line + "\n" + text;
  }

  function drawGutter(lineCount, problems) {
    var bad = {};
    problems.forEach(function (problem) { bad[problem.line] = true; });
    gutter.textContent = "";
    for (var i = 1; i <= Math.max(lineCount, 1); i += 1) {
      gutter.appendChild(el("i", bad[i] ? { "class": "bad" } : null, String(i)));
    }
  }

  /* the soft band behind a line the parser complains about */
  function drawMarks(problems) {
    marks.textContent = "";
    problems.forEach(function (problem) {
      if (!problem.line) return;
      var band = el("i");
      band.style.top = ((problem.line - 1) * LINE + 14) + "px";
      marks.appendChild(band);
    });
    marks.style.transform = "translateY(" + (-scriptBox.scrollTop) + "px)";
  }

  function drawProblems(problems) {
    problemsBox.textContent = "";
    if (!problems.length) { problemsBox.hidden = true; return; }
    problemsBox.hidden = false;
    problems.forEach(function (problem) {
      var row = el("p");
      row.appendChild(el("b", null, problem.line ? "line " + problem.line : "script"));
      row.appendChild(document.createTextNode(" \u2014 " + problem.message));
      problemsBox.appendChild(row);
    });
  }

  scriptBox.addEventListener("scroll", function () {
    marks.style.transform = "translateY(" + (-scriptBox.scrollTop) + "px)";
  });

  /* ---- 01 the comparison ------------------------------------------------- */

  function lowest(plans, field) {
    return Math.min.apply(null, plans.map(function (plan) { return plan.mean(field); }));
  }

  function drawVerdict(plans) {
    function winners(field) {
      var low = lowest(plans, field);
      return plans.filter(function (plan) { return Math.abs(plan.mean(field) - low) < 1e-9; })
        .map(function (plan) { return plan.label(); });
    }
    verdict.textContent = "";
    function sentence(label, names, value, last) {
      verdict.appendChild(document.createTextNode(label + " "));
      var strong = el("b", null, names.join(" / "));
      verdict.appendChild(strong);
      verdict.appendChild(document.createTextNode(" " + fixed(value) + (last ? ". " : ". ")));
    }
    sentence("Shortest average wait:", winners("wait"), lowest(plans, "wait"), false);
    sentence("Shortest turnaround:", winners("turnaround"), lowest(plans, "turnaround"), false);
    sentence("Fastest first answer:", winners("respond"), lowest(plans, "respond"), false);
    verdict.appendChild(document.createTextNode(
      "The CPU is busy " + (plans[0].utilisation() * 100).toFixed(1) + "% of the "
      + plans[0].span() + " time units."));
  }

  function drawLedger(plans) {
    ledgerBody.textContent = "";
    var floors = { wait: lowest(plans, "wait"), turnaround: lowest(plans, "turnaround"),
                   respond: lowest(plans, "respond") };

    plans.forEach(function (plan, index) {
      var row = el("tr", { tabindex: "0", "aria-selected": index === selected ? "true" : "false" });
      row.style.setProperty("--acc", accent(index));

      var name = el("td", { "class": "name", "data-label": "algorithm" });
      name.appendChild(el("span", { "class": "dot" }));
      name.appendChild(document.createTextNode(plan.label()));
      row.appendChild(name);

      [["wait", floors.wait, "avg wait"],
       ["turnaround", floors.turnaround, "avg turnaround"],
       ["respond", floors.respond, "avg response"]].forEach(function (pair) {
        var cell = el("td", { "data-label": pair[2] }, fixed(plan.mean(pair[0])));
        if (Math.abs(plan.mean(pair[0]) - pair[1]) < 1e-9) cell.className = "best";
        row.appendChild(cell);
      });

      row.appendChild(el("td", { "data-label": "cpu busy" }, (plan.utilisation() * 100).toFixed(0) + "%"));
      row.appendChild(el("td", { "data-label": "switches" }, String(plan.switches())));
      row.appendChild(el("td", { "data-label": "finishes at" }, String(plan.span())));

      row.addEventListener("click", function () { select(index); });
      row.addEventListener("keydown", function (event) {
        if (event.key === "Enter" || event.key === " ") { event.preventDefault(); select(index); }
      });
      ledgerBody.appendChild(row);
    });
  }

  /* ---- 02 the timeline --------------------------------------------------- */

  function tickStep(span) {
    var steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500];
    for (var i = 0; i < steps.length; i += 1) {
      if (span / steps[i] <= 14) return steps[i];
    }
    return 1000;
  }

  function drawLanes(plans, jobs) {
    lanes.textContent = "";
    var span = plans[0].span() || 1;
    var W = 1000, labelW = 118, padRight = 20, laneH = 34, gap = 10, top = 16;
    var plotW = W - labelW - padRight;
    var axisY = top + plans.length * (laneH + gap) + 4;
    var H = axisY + 30;
    function x(t) { return labelW + (t / span) * plotW; }

    var root = svg("svg", { viewBox: "0 0 " + W + " " + H, role: "img",
                            "aria-label": "timeline of every algorithm" });

    var step = tickStep(span);
    for (var t = 0; t <= span; t += step) {
      root.appendChild(svg("line", { x1: x(t), x2: x(t), y1: top - 6, y2: axisY,
                                     stroke: "#eef0f5", "stroke-width": 1 }));
      root.appendChild(svg("text", { x: x(t), y: axisY + 18, fill: "#98a2b3", "font-size": 11,
                                     "text-anchor": "middle", "font-family": "inherit" }, String(t)));
    }
    root.appendChild(svg("line", { x1: labelW, x2: W - padRight, y1: axisY, y2: axisY,
                                   stroke: "#e2e7ef", "stroke-width": 1 }));

    plans.forEach(function (plan, index) {
      var y = top + index * (laneH + gap);
      var isOn = index === selected;

      if (isOn) {
        root.appendChild(svg("rect", { x: 0, y: y - 7, width: W, height: laneH + 4,
                                       fill: "#f5f7fb", rx: 10 }));
      }
      root.appendChild(svg("text", { x: 2, y: y + 16, fill: accent(index), "font-size": 13,
                                     "font-weight": isOn ? 700 : 600, "font-family": "inherit" },
                           plan.label()));

      plan.gantt.forEach(function (block) {
        var left = x(block.start), width = Math.max(1.6, x(block.end) - left);
        var jobIndex = block.name === null ? -1
          : jobs.findIndex(function (job) { return job.name === block.name; });
        var rect = svg("rect", {
          x: left, y: y, width: width, height: laneH - 10, rx: 6,
          fill: block.name === null ? "#f2f4f8" : jobColour(jobIndex),
          stroke: block.name === null ? "#e2e7ef" : "none",
          "stroke-dasharray": block.name === null ? "4 4" : "none",
          "fill-opacity": block.name === null ? 1 : (isOn ? 1 : 0.86)
        });
        rect.appendChild(svg("title", null, (block.name === null ? "idle" : block.name)
          + " " + block.start + "\u2192" + block.end));
        root.appendChild(rect);
        if (width > 30) {
          root.appendChild(svg("text", {
            x: left + width / 2, y: y + (laneH - 10) / 2 + 4, fill: "#ffffff",
            "font-size": 11, "font-weight": 600, "text-anchor": "middle", "font-family": "inherit"
          }, block.name === null ? "" : block.name));
        }
      });

      var hit = svg("rect", { x: 0, y: y - 7, width: W, height: laneH + 4, fill: "transparent" });
      hit.style.cursor = "pointer";
      hit.addEventListener("click", function () { select(index); });
      root.appendChild(hit);
    });

    lanes.appendChild(root);

    legend.textContent = "";
    jobs.forEach(function (job, index) {
      var item = el("span");
      var dot = el("i");
      dot.style.background = jobColour(index);
      item.appendChild(dot);
      item.appendChild(document.createTextNode(job.name));
      legend.appendChild(item);
    });
    var idle = el("span");
    var idleDot = el("i");
    idleDot.style.background = "#f2f4f8";
    idleDot.style.border = "1px dashed #e2e7ef";
    idle.appendChild(idleDot);
    idle.appendChild(document.createTextNode("idle"));
    legend.appendChild(idle);
  }

  /* ---- 03 per job -------------------------------------------------------- */

  function drawJobs(plan, jobs) {
    var index = Math.max(0, ["FCFS", "SJN", "SRTN", "Priority", "RR"].indexOf(plan.name));
    detailTitle.textContent = "Per job \u2014 " + plan.label();
    detailNote.textContent = "average wait " + fixed(plan.mean("wait"))
      + " \u00b7 turnaround " + fixed(plan.mean("turnaround"));
    jobsBody.textContent = "";
    var ceiling = Math.max.apply(null, plan.entries.map(function (entry) { return entry.wait; }));

    plan.entries.forEach(function (entry) {
      var jobIndex = jobs.findIndex(function (job) { return job.name === entry.name; });
      var row = el("tr");
      row.style.setProperty("--acc", jobColour(jobIndex));

      var name = el("td", { "class": "name", "data-label": "job" });
      name.appendChild(el("span", { "class": "dot" }));
      name.appendChild(document.createTextNode(entry.name));
      row.appendChild(name);

      [["arrive", entry.arrived], ["burst", entry.length], ["prio", entry.weight],
       ["start", entry.started], ["finish", entry.finished], ["turnaround", entry.turnaround],
       ["wait", entry.wait]].forEach(function (pair) {
        row.appendChild(el("td", { "data-label": pair[0] }, String(pair[1])));
      });

      var barCell = el("td", { "class": "barcell", "data-label": "wait shape" });
      var track = el("div");
      var fill = el("i");
      fill.style.width = (ceiling ? Math.max(3, (entry.wait / ceiling) * 100) : 3) + "%";
      track.appendChild(fill);
      barCell.appendChild(track);
      row.appendChild(barCell);
      row.appendChild(el("td", { "data-label": "response" }, String(entry.respond)));
      jobsBody.appendChild(row);
    });
  }

  /* ---- wiring ------------------------------------------------------------ */

  function select(index) {
    selected = index;
    render();
  }

  function render() {
    var text = scriptBox.value;
    var fallback = Number(quantumBox.value) || 3;
    var parsed = window.CPULab.parseScript(text, fallback);

    drawGutter(text.split("\n").length, parsed.problems);
    drawMarks(parsed.problems);
    drawProblems(parsed.problems);
    document.body.classList.toggle("is-broken", parsed.problems.length > 0);

    if (parsed.problems.length) {
      countBadge.textContent = "not read";
      countBadge.className = "badge bad";
      verdict.textContent = "Fix the lines marked in the script and the five plans appear here.";
      ledgerBody.textContent = "";
      lanes.textContent = "";
      legend.textContent = "";
      jobsBody.textContent = "";
      detailTitle.textContent = "Per job";
      detailNote.textContent = "";
      return;
    }

    countBadge.className = "badge";
    countBadge.textContent = parsed.jobs.length + " jobs \u00b7 q=" + parsed.quantum;

    var plans = window.CPULab.runAll(parsed.jobs, parsed.quantum);
    if (selected >= plans.length) selected = 0;

    drawVerdict(plans);
    drawLedger(plans);
    drawLanes(plans, parsed.jobs);
    drawJobs(plans[selected], parsed.jobs);
  }

  scriptBox.addEventListener("input", render);

  quantumBox.addEventListener("change", function () {
    var value = Math.max(1, Math.round(Number(quantumBox.value) || 3));
    quantumBox.value = value;
    scriptBox.value = setQuantumInText(scriptBox.value, value);
    render();
  });

  Array.prototype.forEach.call(document.querySelectorAll("[data-example]"), function (button) {
    button.addEventListener("click", function () {
      scriptBox.value = window.CPULab.examples[button.getAttribute("data-example")];
      var inText = quantumOfText(scriptBox.value);
      if (inText) quantumBox.value = inText;
      selected = 0;
      render();
    });
  });

  document.getElementById("clear").addEventListener("click", function () {
    scriptBox.value = "";
    selected = 0;
    render();
    scriptBox.focus();
  });

  window.CPULab.examples = {
    A: "# A - staggered arrivals\nquantum 3\nP1   0   7   3\nP2   3   4   2\nP3   5   2   5\nP4   9   6   1\nP5  14   3   4\n",
    B: "# B - two jobs arrive together, and the CPU idles\nquantum 3\nP1   0   5   2\nP2   6   9   1\nP3   6   3   4\nP4  10   4   3\nP5  18   2   5\n",
    C: "# C - a long gap, and jobs that arrive together\nquantum 2\nP1   0   4   3\nP2   0   2   1\nP3   0   6   2\nP4  14   3   4\nP5  14   5   0\n"
  };

  scriptBox.value = window.CPULab.examples.A;
  quantumBox.value = quantumOfText(scriptBox.value) || 3;
  render();
}());
