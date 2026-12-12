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
const status = document.getElementById('sample-status');
const body = document.getElementById('sample-rows');
const caption = document.getElementById('sample-caption');
const categoryLabel = document.getElementById('category-label');
const controls = [...document.querySelectorAll('button[data-stage]')];
const validation = document.getElementById('sample-validation');
const partitions = document.getElementById('sample-partitions');
const format = new Intl.NumberFormat('en-GB', {maximumFractionDigits: 2});

function rejectionReason(row) {
  const [, volume, weight] = row;
  if (volume === null) return 'Missing volume';
  if (weight === null) return 'Missing weight';
  if (volume <= 0) return 'Volume must be positive';
  if (weight <= 0) return 'Weight must be positive';
  const exceeded = bounds.map(([low, high], index) => {
    const value = row[index + 1];
    if (value >= low && value <= high) return '';
    const metric = index === 0 ? 'volume' : 'weight';
    return metric + ' ' + format.format(value) + (value > high ? ' > ' + format.format(high) : ' < ' + format.format(low));
  }).filter(Boolean);
  return exceeded.length ? 'Outside IQR limits (' + exceeded.join(' and ') + ')' : '';
}

function buildEvidence() {
  const rejected = sample.filter(row => !clean.includes(row));
  const rows = document.getElementById('sample-rejections');
  for (const row of rejected) {
    const item = document.createElement('li');
    const record = document.createElement('strong');
    const reason = document.createElement('span');
    record.textContent = row[0];
    reason.textContent = rejectionReason(row);
    item.append(record, reason);
    rows.append(item);
  }
  document.getElementById('sample-allowed').textContent =
    sample.length + ' records → ' + valid.length + ' with positive measurements → ' + clean.length + ' kept';
  document.getElementById('sample-iqr').textContent = 'The volume range is ' +
    bounds[0].map(value => format.format(value)).join(' to ') + '. The weight range is ' +
    bounds[1].map(value => format.format(value)).join(' to ') +
    '. Each range is Q1 − 1.5 × IQR to Q3 + 1.5 × IQR, computed from rows with positive measurements.';

  const splitCounts = [['Training', trainSize], ['Validation', validationSize], ['Test', rest - validationSize]];
  const bar = document.getElementById('sample-partition-bar');
  const labels = document.getElementById('sample-partition-labels');
  for (const [label, count] of splitCounts) {
    const segment = document.createElement('span');
    segment.style.flexGrow = String(count);
    segment.dataset.partition = label.toLowerCase();
    bar.append(segment);
    const stat = document.createElement('div');
    stat.dataset.partition = segment.dataset.partition;
    const name = document.createElement('dt');
    const value = document.createElement('dd');
    name.textContent = label;
    value.textContent = count + ' / ' + clean.length;
    stat.append(name, value);
    labels.append(stat);
  }
}

const descriptions = {
  raw: `${sample.length} invented delivery records with two invalid observations and one outlier.`,
  clean: `${clean.length} records remain after removing ${sample.length - valid.length} invalid observations and ${valid.length - clean.length} IQR outlier.`,
  encode: `${codes[0].length} sender categories and ${codes[1].length} recipient categories mapped to numeric labels.`,
  split: `${trainSize} training, ${validationSize} validation and ${rest - validationSize} test records. Browser seed 42.`,
};

function render(stage) {
  const records = stage === 'raw' ? sample : stage === 'split' ? shuffled : clean;
  status.textContent = descriptions[stage];
  validation.hidden = stage !== 'clean';
  partitions.hidden = stage !== 'split';
  caption.textContent = stage === 'split' ? 'Illustrative dataset splits' : 'Synthetic delivery records';
  categoryLabel.textContent = stage === 'split' ? 'Partition' : stage === 'encode' ? 'Sender / recipient code' : 'Sender / recipient';
  controls.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.stage === stage)));
  body.replaceChildren(...records.map(([id, volume, weight, sender, recipient], i) => {
    const row = document.createElement('tr');
    let classification = `${sender} / ${recipient}`;
    if (stage === 'encode') classification = `${codes[0].indexOf(sender)} / ${codes[1].indexOf(recipient)}`;
    if (stage === 'split') {
      classification = i < trainSize ? 'Training' : i < trainSize + validationSize ? 'Validation' : 'Test';
      row.dataset.partition = classification.toLowerCase();
    }
    for (const [index, value] of [id, volume ?? 'Missing', weight ?? 'Missing', classification].entries()) {
      const cell = document.createElement(index === 0 ? 'th' : 'td');
      if (index === 0) cell.scope = 'row';
      cell.textContent = value;
      row.append(cell);
    }
    return row;
  }));
}
controls.forEach(button => button.addEventListener('click', () => render(button.dataset.stage)));
buildEvidence();
render('raw');
