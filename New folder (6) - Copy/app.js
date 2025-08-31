// === Node Editor Core ===
const graphContainer = document.getElementById("graphContainer");
const nodesContainer = document.getElementById("nodes");
const wiresSVG = document.getElementById("wires");
const previewCanvas = document.getElementById("preview");
const ctx = previewCanvas.getContext("2d");

let nodes = [];
let connections = [];
let nodeIdCounter = 0;
let draggingNode = null;
let offsetX = 0, offsetY = 0;

let draggingWire = null; // {fromPort, path}

// === Node Factory ===
function createNode(type, x = 100, y = 100) {
  const template = document.getElementById("nodeTemplate");
  const nodeEl = template.content.firstElementChild.cloneNode(true);

  nodeEl.style.left = x + "px";
  nodeEl.style.top = y + "px";

  const id = nodeIdCounter++;
  nodeEl.dataset.id = id;
  nodeEl.querySelector(".node-title").textContent = type;

  // Dragging
  const header = nodeEl.querySelector(".node-header");
  header.addEventListener("mousedown", e => {
    draggingNode = nodeEl;
    offsetX = e.offsetX;
    offsetY = e.offsetY;
  });

  // Inputs & outputs
  const inputs = nodeEl.querySelector(".inputs");
  const outputs = nodeEl.querySelector(".outputs");

  if (type === "Image") {
    outputs.appendChild(makePort(id, "out", "output"));
    nodeEl.querySelector(".node-body").innerHTML = `
      <button onclick="loadImage(${id})">Select Image</button>
      <img id="preview-${id}" width="100%">
    `;
  } else if (type === "Color") {
    outputs.appendChild(makePort(id, "out", "output"));
    nodeEl.querySelector(".node-body").innerHTML = `
      <input type="color" id="color-${id}" value="#ff0000">
    `;
  } else if (type === "Opacity") {
    inputs.appendChild(makePort(id, "in", "input"));
    outputs.appendChild(makePort(id, "out", "output"));
    nodeEl.querySelector(".node-body").innerHTML = `
      <input type="range" id="opacity-${id}" min="0" max="1" step="0.01" value="1">
    `;
  } else if (type === "Blend") {
    inputs.appendChild(makePort(id, "A", "input"));
    inputs.appendChild(makePort(id, "B", "input"));
    outputs.appendChild(makePort(id, "out", "output"));
    nodeEl.querySelector(".node-body").innerHTML = `
      <select id="blend-${id}">
        <option value="multiply">Multiply</option>
        <option value="screen">Screen</option>
        <option value="overlay">Overlay</option>
      </select>
    `;
  } else if (type === "Blur") {
    inputs.appendChild(makePort(id, "in", "input"));
    outputs.appendChild(makePort(id, "out", "output"));
    nodeEl.querySelector(".node-body").innerHTML = `
      <input type="range" id="blur-${id}" min="0" max="20" step="1" value="0">
    `;
  } else if (type === "Output") {
    inputs.appendChild(makePort(id, "in", "input"));
    nodeEl.querySelector(".node-body").innerHTML = `
      <span>Final Output</span>
    `;
  }

  nodesContainer.appendChild(nodeEl);
  nodes.push({ id, type, el: nodeEl });
  return nodeEl;
}

// === Make input/output ports ===
function makePort(nodeId, name, kind) {
  const port = document.createElement("div");
  port.dataset.node = nodeId;
  port.dataset.name = name;
  port.dataset.kind = kind; // "input" or "output"

  port.addEventListener("mousedown", e => {
    if (kind === "output") {
      startWire(port);
      e.stopPropagation();
    }
  });

  port.addEventListener("mouseup", e => {
    if (kind === "input" && draggingWire) {
      finishWire(port);
      e.stopPropagation();
    }
  });

  return port;
}

// === Wire handling ===
function startWire(fromPort) {
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("stroke", "white");
  path.setAttribute("fill", "none");
  path.setAttribute("stroke-width", "2");
  wiresSVG.appendChild(path);
  draggingWire = { fromPort, path };
}

function finishWire(toPort) {
  connections.push({ from: draggingWire.fromPort, to: toPort, path: draggingWire.path });
  draggingWire = null;
}

// Update wire positions
function updateWires() {
  function portPos(port) {
    const rect = port.getBoundingClientRect();
    const containerRect = graphContainer.getBoundingClientRect();
    return {
      x: rect.left - containerRect.left + rect.width / 2,
      y: rect.top - containerRect.top + rect.height / 2
    };
  }

  // Active dragging wire follows mouse
  if (draggingWire) {
    const from = portPos(draggingWire.fromPort);
    const mouse = { x: mouseX, y: mouseY };
    draggingWire.path.setAttribute("d", bezierPath(from, mouse));
  }

  // All permanent wires
  connections.forEach(conn => {
    const from = portPos(conn.from);
    const to = portPos(conn.to);
    conn.path.setAttribute("d", bezierPath(from, to));
  });
}

// Bezier path for wires
function bezierPath(from, to) {
  const dx = (to.x - from.x) * 0.5;
  return `M ${from.x},${from.y} C ${from.x + dx},${from.y} ${to.x - dx},${to.y} ${to.x},${to.y}`;
}

let mouseX = 0, mouseY = 0;
graphContainer.addEventListener("mousemove", e => {
  mouseX = e.offsetX;
  mouseY = e.offsetY;
});

// === Load image into Image Node ===
function loadImage(nodeId) {
  const input = document.getElementById("fileHidden");
  input.onchange = e => {
    const file = e.target.files[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    document.getElementById(`preview-${nodeId}`).src = url;
  };
  input.click();
}

// === Node Dragging ===
document.addEventListener("mousemove", e => {
  if (draggingNode) {
    draggingNode.style.left = (e.pageX - offsetX) + "px";
    draggingNode.style.top = (e.pageY - offsetY) + "px";
  }
});
document.addEventListener("mouseup", () => draggingNode = null);

// === Toolbar Buttons ===
document.getElementById("addImage").onclick = () => createNode("Image", 100, 100);
document.getElementById("addColor").onclick = () => createNode("Color", 200, 150);
document.getElementById("addOpacity").onclick = () => createNode("Opacity", 300, 200);
document.getElementById("addBlend").onclick = () => createNode("Blend", 400, 250);
document.getElementById("addBlur").onclick = () => createNode("Blur", 500, 300);
document.getElementById("addOutput").onclick = () => createNode("Output", 600, 350);

// === Rendering (basic) ===
function render() {
  ctx.fillStyle = "black";
  ctx.fillRect(0, 0, previewCanvas.width, previewCanvas.height);

  // TODO: traverse connections to evaluate properly
  const outputNode = nodes.find(n => n.type === "Output");
  if (outputNode) {
    const imgNode = nodes.find(n => n.type === "Image");
    if (imgNode) {
      const imgEl = imgNode.el.querySelector("img");
      if (imgEl && imgEl.complete) {
        ctx.drawImage(imgEl, 0, 0, previewCanvas.width, previewCanvas.height);
      }
    }
  }

  updateWires();
  requestAnimationFrame(render);
}
render();
