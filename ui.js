/* ui.js - reads the script, calls the engine, draws the three views. */
(function () {
  "use strict";

  var PALETTE = ["#3ee0a5", "#5aa9ff", "#b48bff", "#ffcc66", "#ff8f6b", "#4fd6e3", "#f27fb4", "#9ee07a"];
  var NS = "http://www.w3.org/2000/svg";

  var scriptBox = document.getElementById("script");
  var quantumBox = document.getElementById("quantum");
  var gutter = document.getElementById("gutter");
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
  var last = { plans: [], jobs: [] };

  function colour(index) { return PALETTE[index % PALETTE.length]; }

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

  function drawProblems(problems) {
    if (!problems.length) { problemsBox.hidden = true; problemsBox.textContent = ""; return; }
    problemsBox.hidden = false;
    problemsBox.textContent = "";
    problems.forEach(function (problem) {
      var row = el("p");
      row.appendChild(el("b", null, problem.line ? "line " + problem.line : "script"));
      row.appendChild(document.createTextNode(" \u2014 " + problem.message));
      problemsBox.appendChild(row);
    });
  }

  /* ---- 01 the comparison ------------------------------------------------- */

  function best(plans, field) {
    var low = Math.min.apply(null, plans.map(function (plan) { return plan.mean(field); }));
    return low;
  }

  function drawVerdict(plans) {
    function winners(field) {
      var low = best(plans, field);
      return plans.filter(function (plan) { return Math.abs(plan.mean(field) - low) < 1e-9; })
        .map(function (plan) { return plan.label(); });
    }
    var wait = winners("wait"), turn = winners("turnaround"), respond = winners("respond");
    var span = plans[0].span();
    var busy = plans[0].utilisation();

    verdict.textContent = "";
    function piece(label, names, value) {
      verdict.appendChild(document.createTextNode(label + " "));
      var win = el("b", { "class": "win" }, names.join(" / "));
      verdict.appendChild(win);
      verdict.appendChild(document.createTextNode(" " + fixed(value) + "   "));
    }
    piece("shortest average wait:", wait, best(plans, "wait"));
    piece("shortest turnaround:", turn, best(plans, "turnaround"));
    piece("fastest first answer:", respond, best(plans, "respond"));
    verdict.appendChild(document.createTextNode(
      "the CPU is busy " + (busy * 100).toFixed(1) + "% of the " + span + " time units."));
  }

  function drawLedger(plans, jobs) {
    ledgerBody.textContent = "";
    var floors = { wait: best(plans, "wait"), turnaround: best(plans, "turnaround"), respond: best(plans, "respond") };

    plans.forEach(function (plan, index) {
      var row = el("tr", { tabindex: "0", "aria-selected": index === selected ? "true" : "false" });
      var name = el("td", { "class": "name" });
      var swatch = el("span", { "class": "swatch" });
      swatch.style.background = colour(index);
      name.appendChild(swatch);
      name.appendChild(document.createTextNode(plan.label()));
      row.appendChild(name);

      [["wait", floors.wait], ["turnaround", floors.turnaround], ["respond", floors.respond]]
        .forEach(function (pair) {
          var cell = el("td", null, fixed(plan.mean(pair[0])));
          if (Math.abs(plan.mean(pair[0]) - pair[1]) < 1e-9) cell.className = "best";
          row.appendChild(cell);
        });

      row.appendChild(el("td", { "class": "dim" }, (plan.utilisation() * 100).toFixed(0) + "%"));
      row.appendChild(el("td", { "class": "dim" }, String(plan.switches())));
      row.appendChild(el("td", { "class": "dim" }, String(plan.span())));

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
      if (span / steps[i] <= 16) return steps[i];
    }
    return 1000;
  }

  function drawLanes(plans, jobs) {
    lanes.textContent = "";
    var span = plans[0].span() || 1;
    var W = 1000, labelW = 108, padRight = 16, laneH = 30, gap = 9, top = 14;
    var plotW = W - labelW - padRight;
    var axisY = top + plans.length * (laneH + gap) + 6;
    var H = axisY + 26;
    var x = function (t) { return labelW + (t / span) * plotW; };

    var root = svg("svg", { viewBox: "0 0 " + W + " " + H, role: "img",
                            "aria-label": "timeline of every algorithm" });

    var step = tickStep(span);
    for (var t = 0; t <= span; t += step) {
      root.appendChild(svg("line", { x1: x(t), x2: x(t), y1: top - 4, y2: axisY,
                                     stroke: "#16202b", "stroke-width": 1 }));
      root.appendChild(svg("text", { x: x(t), y: axisY + 14, fill: "#5d7186", "font-size": 10,
                                     "text-anchor": "middle", "font-family": "inherit" }, String(t)));
    }

    plans.forEach(function (plan, index) {
      var y = top + index * (laneH + gap);
      if (index === selected) {
        root.appendChild(svg("rect", { x: 0, y: y - 4, width: W, height: laneH + 2,
                                       fill: "rgba(62,224,165,0.05)", rx: 3 }));
      }
      var label = svg("text", { x: 0, y: y + 15, fill: index === selected ? "#3ee0a5" : "#8ba0b4",
                                "font-size": 11.5, "font-family": "inherit" }, plan.label());
      root.appendChild(label);

      plan.gantt.forEach(function (block) {
        var left = x(block.start), width = Math.max(1.4, x(block.end) - left);
        var jobIndex = block.name === null ? -1 : jobs.findIndex(function (job) { return job.name === block.name; });
        var rect = svg("rect", {
          x: left, y: y, width: width, height: laneH - 9, rx: 3,
          fill: block.name === null ? "#101a24" : colour(jobIndex),
          stroke: block.name === null ? "#26364a" : "none",
          "stroke-dasharray": block.name === null ? "3 3" : "none",
          "fill-opacity": block.name === null ? 1 : (index === selected ? 0.95 : 0.62)
        });
        rect.appendChild(svg("title", null, (block.name === null ? "idle" : block.name)
          + " " + block.start + "\u2192" + block.end));
        root.appendChild(rect);
        if (width > 26) {
          root.appendChild(svg("text", {
            x: left + width / 2, y: y + (laneH - 9) / 2 + 3.6, fill: "#04140f",
            "font-size": 10, "font-weight": 600, "text-anchor": "middle", "font-family": "inherit"
          }, block.name === null ? "" : block.name));
        }
      });

      var hit = svg("rect", { x: 0, y: y - 4, width: W, height: laneH + 2, fill: "transparent" });
      hit.style.cursor = "pointer";
      hit.addEventListener("click", function () { select(index); });
      root.appendChild(hit);
    });

    lanes.appendChild(root);

    legend.textContent = "";
    jobs.forEach(function (job, index) {
      var item = el("span");
      var dot = el("i");
      dot.style.background = colour(index);
      item.appendChild(dot);
      item.appendChild(document.createTextNode(job.name));
      legend.appendChild(item);
    });
    var idle = el("span");
    var idleDot = el("i");
    idleDot.style.background = "#101a24";
    idleDot.style.border = "1px dashed #26364a";
    idle.appendChild(idleDot);
    idle.appendChild(document.createTextNode("idle"));
    legend.appendChild(idle);
  }

  /* ---- 03 per job -------------------------------------------------------- */

  function drawJobs(plan, jobs) {
    detailTitle.textContent = "Per job \u2014 " + plan.label();
    detailNote.textContent = "average wait " + fixed(plan.mean("wait"))
      + " \u00b7 turnaround " + fixed(plan.mean("turnaround"));
    jobsBody.textContent = "";
    var top = Math.max.apply(null, plan.entries.map(function (entry) { return entry.wait; }));

    plan.entries.forEach(function (entry) {
      var index = jobs.findIndex(function (job) { return job.name === entry.name; });
      var row = el("tr");
      var name = el("td", { "class": "name" });
      var swatch = el("span", { "class": "swatch" });
      swatch.style.background = colour(index);
      name.appendChild(swatch);
      name.appendChild(document.createTextNode(entry.name));
      row.appendChild(name);
      [entry.arrived, entry.length, entry.weight, entry.started, entry.finished,
       entry.turnaround, entry.wait].forEach(function (value) {
        row.appendChild(el("td", null, String(value)));
      });
      var barCell = el("td", { "class": "barcell" });
      var track = el("div");
      var fill = el("i");
      fill.style.width = (top ? Math.max(2, (entry.wait / top) * 100) : 2) + "%";
      track.appendChild(fill);
      barCell.appendChild(track);
      row.appendChild(barCell);
      row.appendChild(el("td", null, String(entry.respond)));
      jobsBody.appendChild(row);
    });
  }

  /* ---- wiring ------------------------------------------------------------ */

  function select(index) {
    selected = index;
    render(false);
  }

  function render(redrawGutter) {
    var text = scriptBox.value;
    if (redrawGutter !== false) drawGutter(text.split("\n").length, []);
    var fallback = Number(quantumBox.value) || 3;
    var parsed = window.CPULab.parseScript(text, fallback);

    drawGutter(text.split("\n").length, parsed.problems);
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
    last = { plans: plans, jobs: parsed.jobs };
    if (selected >= plans.length) selected = 0;

    drawVerdict(plans);
    drawLedger(plans, parsed.jobs);
    drawLanes(plans, parsed.jobs);
    drawJobs(plans[selected], parsed.jobs);
  }

  scriptBox.addEventListener("input", function () { render(); });

  quantumBox.addEventListener("change", function () {
    var value = Math.max(1, Math.round(Number(quantumBox.value) || 3));
    quantumBox.value = value;
    scriptBox.value = setQuantumInText(scriptBox.value, value);
    render();
  });

  Array.prototype.forEach.call(document.querySelectorAll("[data-example]"), function (button) {
    button.addEventListener("click", function () {
      var key = button.getAttribute("data-example");
      scriptBox.value = window.CPULab.examples[key];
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

  /* the three example scripts, kept next to the page that offers them */
  window.CPULab.examples = {
    A: "# A - staggered arrivals\nquantum 3\nP1   0   7   3\nP2   3   4   2\nP3   5   2   5\nP4   9   6   1\nP5  14   3   4\n",
    B: "# B - two jobs arrive together, and the CPU idles\nquantum 3\nP1   0   5   2\nP2   6   9   1\nP3   6   3   4\nP4  10   4   3\nP5  18   2   5\n",
    C: "# C - a long gap, and jobs that arrive together\nquantum 2\nP1   0   4   3\nP2   0   2   1\nP3   0   6   2\nP4  14   3   4\nP5  14   5   0\n"
  };

  scriptBox.value = window.CPULab.examples.A;
  quantumBox.value = quantumOfText(scriptBox.value) || 3;
  render();
}());
