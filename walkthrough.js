const sample = [
  ["D01", 1.8, 39, "A", "North"], ["D02", 2.3, 52, "B", "West"],
  ["D03", 1.4, 33, "A", "East"], ["D04", 2.0, 46, "B", "North"],
  ["D05", 0, 29, "C", "West"], ["D06", 1.6, 37, "A", "East"],
  ["D07", 64, 900, "C", "North"], ["D08", 2.4, 56, "B", "West"],
  ["D09", 1.9, 41, "C", "East"], ["D10", 1.3, null, "B", "West"],
  ["D11", 1.7, 42, "A", "North"], ["D12", 2.2, 48, "B", "East"],
  ["D13", 1.5, 35, "C", "West"], ["D14", 2.1, 49, "A", "North"],
  ["D15", 1.9, 43, "C", "East"], ["D16", 2.3, 55, "B", "West"],
];

function quantile(values, fraction) {
  const sorted = [...values].sort((a, b) => a - b);
  const index = (sorted.length - 1) * fraction;
  const low = Math.floor(index);
  return sorted[low] + (sorted[Math.ceil(index)] - sorted[low]) * (index - low);
}

const valid = sample.filter(([,volume,weight]) => volume > 0 && weight > 0);
const bounds = [1, 2].map(column => {
  const values = valid.map(row => row[column]);
  const q1 = quantile(values, .25);
  const q3 = quantile(values, .75);
  const range = q3 - q1;
  return [q1 - 1.5 * range, q3 + 1.5 * range];
});
const clean = valid.filter(row => bounds.every(([low, high], i) => row[i + 1] >= low && row[i + 1] <= high));
const codes = [3, 4].map(column => [...new Set(clean.map(row => row[column]))].sort());
const shuffled = [...clean];
let seed = 42;
for (let i = shuffled.length - 1; i > 0; i--) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  const j = seed % (i + 1);
  [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
}
const rest = Math.ceil(clean.length * .4);
const trainSize = clean.length - rest;
const validationSize = rest - Math.ceil(rest * .5);
const stages = ["raw", "clean", "encode", "split"];
const starts = [0, 2650, 7600, 11100];
const duration = 17000;
const elements = Object.fromEntries([
  "status", "decision", "rows", "caption", "playback", "play", "time", "clock",
  "validation", "rejections", "allowed", "iqr", "encoding", "encoding-map",
  "partitions", "partition-bar", "partition-labels",
].map(name => [name, document.getElementById("sample-" + name)]));
const categoryLabel = document.getElementById("category-label");
const controls = [...document.querySelectorAll("button[data-stage]")];
const format = new Intl.NumberFormat("en-GB", {maximumFractionDigits: 2});
const partNames = ["Training", "Validation", "Test"];
const partitionSizes = [trainSize, validationSize, rest - validationSize];
const rejected = [...sample.filter(row => !valid.includes(row)), ...valid.filter(row => !clean.includes(row))];
const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
let elapsed = 0;
let origin;
let request;
let playing = false;
let hasStarted = false;
let resumeOnEntry = false;
let inViewport = false;
let rendered = "";

function rejectionReason(row) {
  const [, volume, weight] = row;
  if (volume === null) return "Missing volume";
  if (weight === null) return "Missing weight";
  if (volume <= 0) return "Volume must be positive";
  if (weight <= 0) return "Weight must be positive";
  const exceeded = bounds.map(([low, high], index) => {
    const value = row[index + 1];
    if (value >= low && value <= high) return "";
    const metric = index === 0 ? "volume" : "weight";
    return metric + " " + format.format(value) + (value > high ? " > " + format.format(high) : " < " + format.format(low));
  }).filter(Boolean);
  return exceeded.length ? "Outside IQR limits (" + exceeded.join(" and ") + ")" : "";
}

function add(tag, text, parent) {
  const node = document.createElement(tag);
  node.textContent = text;
  parent.append(node);
  return node;
}

const rejectionCards = rejected.map(row => {
  const item = add("li", "", elements.rejections);
  add("strong", row[0], item);
  add("span", rejectionReason(row), item);
  return item;
});
elements.iqr.textContent = "The volume range is " + bounds[0].map(value => format.format(value)).join(" to ") +
  ". The weight range is " + bounds[1].map(value => format.format(value)).join(" to ") +
  ". Each range is Q1 − 1.5 × IQR to Q3 + 1.5 × IQR on rows with positive measurements.";

const dictionaries = ["Sender", "Recipient"].map((label, index) => {
  const entry = add("div", "", elements["encoding-map"]);
  add("dt", label, entry);
  return add("dd", codes[index].map((value, code) => value + " → " + code).join(" · "), entry);
});
const partElements = partNames.map(label => {
  const part = label.toLowerCase();
  const bar = add("span", "", elements["partition-bar"]);
  bar.dataset.partition = part;
  const stat = add("div", "", elements["partition-labels"]);
  stat.dataset.partition = part;
  add("dt", label, stat);
  return {bar, count: add("dd", "", stat)};
});

const rows = new Map(sample.map(([id, volume, weight, sender, recipient]) => {
  const row = document.createElement("tr");
  const heading = add("th", id, row);
  heading.scope = "row";
  add("td", volume ?? "Missing", row);
  add("td", weight ?? "Missing", row);
  return [id, {row, cell: add("td", sender + " / " + recipient, row)}];
}));

function partition(index) {
  return index < trainSize ? 0 : index < trainSize + validationSize ? 1 : 2;
}

function render(index, progress) {
  const stage = stages[index];
  const checked = stage === "clean" ? Math.min(rejected.length, Math.floor(progress * 4)) : 0;
  const coded = stage === "encode" ? Math.min(clean.length, Math.floor(progress * 15)) : 0;
  const assigned = stage === "split" ? Math.min(clean.length, Math.floor(progress * 15)) : 0;
  const settled = progress >= .94;
  const key = [stage, checked, coded, assigned, settled].join("|");
  if (rendered === key) return;
  rendered = key;

  controls.forEach(button => button.setAttribute("aria-pressed", String(button.dataset.stage === stage)));
  elements.validation.hidden = stage !== "clean";
  elements.encoding.hidden = stage !== "encode";
  elements.partitions.hidden = stage !== "split";
  elements.iqr.toggleAttribute("data-pending", checked < rejected.length);
  elements.decision.hidden = false;
  const latest = rejected[checked - 1];
  rejectionCards.forEach((card, i) => {
    card.setAttribute("aria-hidden", String(i >= checked));
    card.toggleAttribute("data-pending", i >= checked);
    card.toggleAttribute("data-active", i === checked - 1 && !settled);
  });
  dictionaries[0].toggleAttribute("data-pending", !coded);
  dictionaries[1].toggleAttribute("data-pending", coded < 3);
  elements.allowed.textContent = sample.length + " input · " + (sample.length - checked) + " remaining";
  const counts = [0, 0, 0];
  const rejectedIds = new Set(rejected.slice(0, checked).map(row => row[0]));

  let rule;
  if (stage === "raw") {
    elements.status.textContent = sample.length + " synthetic records with volume, weight, sender and recipient.";
    rule = "Read the input before applying validation rules.";
  } else if (stage === "clean") {
    elements.status.textContent = settled
      ? clean.length + " retained after two measurement checks and one IQR rejection."
      : "Validating measurements before encoding values.";
    rule = settled ? "Keep the " + clean.length + " rows within the acceptance rules."
      : latest ? latest[0] + " · " + rejectionReason(latest) : "Check that weight and volume are present and positive.";
  } else if (stage === "encode") {
    const [id, , , sender, recipient] = clean[Math.max(0, coded - 1)];
    elements.status.textContent = coded + " / " + clean.length + " records encoded.";
    rule = coded ? id + " · " + sender + " / " + recipient + " → " +
      codes[0].indexOf(sender) + " / " + codes[1].indexOf(recipient) : "Build the sender and recipient dictionaries.";
  } else {
    elements.status.textContent = assigned + " / " + clean.length + " records assigned with seed 42.";
    rule = assigned ? shuffled[assigned - 1][0] + " → " + partNames[partition(assigned - 1)]
      : "Shuffle, then reserve disjoint training, validation and test partitions.";
  }
  elements.decision.textContent = rule;
  elements.caption.textContent = stage === "split" ? "Synthetic records by partition" : "Synthetic delivery records";
  categoryLabel.textContent = stage === "split" ? "Partition" : stage === "encode" ? "Sender / recipient code" : "Sender / recipient";

  const input = stage === "raw" || (stage === "clean" && !settled) ? sample : stage === "split" ? shuffled : clean;
  const orderedRows = input.map(([id, , , sender, recipient], i) => {
    const {row, cell} = rows.get(id);
    row.toggleAttribute("data-rejected", rejectedIds.has(id));
    row.toggleAttribute("data-updated", (stage === "split" && i === assigned - 1) ||
      (stage === "encode" && i === coded - 1) || (stage === "clean" && latest?.[0] === id));
    delete row.dataset.partition;
    cell.textContent = sender + " / " + recipient;
    if (stage === "encode" && i < coded) cell.textContent = codes[0].indexOf(sender) + " / " + codes[1].indexOf(recipient);
    if (stage === "split") {
      const bucket = i < assigned ? partition(i) : -1;
      cell.textContent = bucket < 0 ? "Pending" : partNames[bucket];
      if (bucket >= 0) {
        counts[bucket] += 1;
        row.dataset.partition = partNames[bucket].toLowerCase();
      }
    }
    return row;
  });
  if (orderedRows.length !== elements.rows.children.length ||
      orderedRows.some((row, i) => elements.rows.children[i] !== row)) {
    elements.rows.replaceChildren(...orderedRows);
  }
  partElements.forEach(({bar, count}, i) => {
    bar.style.flexGrow = String(counts[i]);
    count.textContent = counts[i] + " / " + partitionSizes[i];
  });
}

function updateTransport() {
  const finalChapter = elapsed >= starts.at(-1);
  const title = playing ? "Pause" : motion.matches ? (finalChapter ? "Start over" : "Next step")
    : elapsed >= duration ? "Replay" : "Play";
  if (elements.play.textContent !== title) elements.play.textContent = title;
  elements.time.value = String(elapsed);
  const reading = "0:" + String(Math.floor(elapsed / 1000)).padStart(2, "0") + " / 0:17";
  if (elements.clock.textContent !== reading) {
    elements.clock.textContent = reading;
    elements.time.setAttribute("aria-valuetext", reading);
  }
  const live = playing ? "off" : "polite";
  if (elements.status.getAttribute("aria-live") !== live) elements.status.setAttribute("aria-live", live);
}

function renderAt(milliseconds) {
  elapsed = Math.max(0, Math.min(milliseconds, duration));
  const index = starts.findLastIndex(time => time <= elapsed);
  const end = starts[index + 1] ?? duration;
  render(index, motion.matches ? 1 : (elapsed - starts[index]) / (end - starts[index]));
  updateTransport();
}

function pause() {
  if (playing) window.cancelAnimationFrame(request);
  origin = undefined;
  playing = false;
  updateTransport();
}

function advance(now) {
  if (!playing) return;
  origin ??= now - elapsed;
  renderAt(now - origin);
  if (elapsed < duration) request = window.requestAnimationFrame(advance);
  else pause();
}

function play() {
  if (playing) return;
  hasStarted = true;
  resumeOnEntry = false;
  if (motion.matches) {
    const index = starts.findIndex(time => time > elapsed);
    renderAt(index < 0 ? 0 : starts[index]);
    return;
  }
  playing = true;
  if (elapsed >= duration) renderAt(0);
  updateTransport();
  request = window.requestAnimationFrame(advance);
}

controls.forEach((button, index) => button.addEventListener("click", () => {
  hasStarted = true;
  resumeOnEntry = false;
  pause();
  const finish = starts[index + 1] ?? duration;
  renderAt(finish - (index < starts.length - 1 ? 50 : 0));
}));
elements.play.addEventListener("click", () => {
  resumeOnEntry = false;
  if (playing) pause();
  else play();
});
elements.time.addEventListener("input", () => {
  const position = Number(elements.time.value);
  hasStarted = true;
  resumeOnEntry = false;
  pause();
  renderAt(position);
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden && playing) {
    resumeOnEntry = elapsed < duration;
    pause();
  } else if (!document.hidden && inViewport && resumeOnEntry && !motion.matches) {
    play();
  }
});
motion.addEventListener("change", () => {
  if (motion.matches) {
    pause();
    resumeOnEntry = false;
  }
  renderAt(elapsed);
});
if ("IntersectionObserver" in window) {
  new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting && entry.intersectionRatio >= .6) {
      inViewport = true;
      if (!document.hidden && !motion.matches && (!hasStarted || resumeOnEntry)) play();
    } else if (!entry.isIntersecting) {
      inViewport = false;
      if (playing) {
        resumeOnEntry = elapsed < duration;
        pause();
      }
    }
  }, {threshold: [0, .6]}).observe(elements.playback);
}
elements.playback.hidden = false;
renderAt(0);
