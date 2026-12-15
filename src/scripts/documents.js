// Fixed, local contents. Never derive replacement data from the original file.
const text = new TextEncoder();
const gltf = '{"asset":{"version":"2.0"},"scenes":[{}],"scene":0}';

function blankGlb() {
  const json = text.encode(gltf.padEnd(Math.ceil(gltf.length / 4) * 4));
  const file = new Uint8Array(20 + json.length);
  const view = new DataView(file.buffer);
  [0x46546c67, 2, file.length, json.length, 0x4e4f534a].forEach((value, i) => view.setUint32(i * 4, value, true));
  file.set(json, 20);
  return file;
}

function blankPdf() {
  // A single blank page. All offsets are byte offsets because this string is ASCII.
  let pdf = "%PDF-1.4\n";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> >>",
  ];
  let table = "xref\n0 4\n0000000000 65535 f \n";
  objects.forEach((value, i) => {
    table += String(pdf.length).padStart(10, "0") + " 00000 n \n";
    pdf += (i + 1) + " 0 obj\n" + value + "\nendobj\n";
  });
  return text.encode(pdf + table + "trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n" + pdf.length + "\n%%EOF\n");
}

const contents = new Map([
  ["json", "{}\n"], ["yaml", "{}\n"], ["xml", "<empty/>\n"], ["gltf", gltf],
  ["txt", "\n"], ["md", "\n"], ["csv", "\n"], ["tsv", "\n"],
  ["obj", "# empty\n"], ["mtl", "# empty\n"],
]);

export function documentKind(format) {
  if (format === "pdf") return "pdf";
  if (format === "glb" || contents.has(format)) return "document";
  return "marker";
}

export function documentBytes(format) {
  if (format === "pdf") return blankPdf();
  if (format === "glb") return blankGlb();
  if (contents.has(format)) return text.encode(contents.get(format));
  // Other server-approved formats retain the name and MIME only. A nonempty
  // marker avoids zero-byte uploads, which some servers discard.
  return Uint8Array.of(0);
}
