// app.js
// Node-based image editor with graph evaluator (Image, Color, Opacity, Blend, Blur, Output)

// DOM refs
const graphContainer = document.getElementById("graphContainer");
const nodesContainer = document.getElementById("nodes");
const wiresSVG = document.getElementById("wires");
const previewCanvas = document.getElementById("preview");
const pctx = previewCanvas.getContext("2d");

let nodes = [];            // {id, type, el}
let connections = [];      // {from, fromPort, to, toPort, wire}
let nodeIdCounter = 0;

let draggingNode = null;
let offsetX = 0, offsetY = 0;
let connecting = null;     // {fromNode, fromPort, wire}

// ---------------- Node factory ----------------
function createNode(type, x = 120, y = 80) {
  const template = document.getElementById("nodeTemplate");
  const nodeEl = template.content.firstElementChild.cloneNode(true);

  nodeEl.style.left = x + "px";
  nodeEl.style.top = y + "px";

  const id = nodeIdCounter++;
  nodeEl.dataset.id = id;
  nodeEl.querySelector(".node-title").textContent = type;

  // header drag
  const header = nodeEl.querySelector(".node-header");
  header.addEventListener("mousedown", (e) => {
    draggingNode = nodeEl;
    offsetX = e.offsetX;
    offsetY = e.offsetY;
  });

  const inputs = nodeEl.querySelector(".inputs");
  const outputs = nodeEl.querySelector(".outputs");
  const body = nodeEl.querySelector(".node-body");

  // Helper for creating ports (adds data-node/data-name attributes)
  function addPort(container, name, kind) {
    const port = document.createElement("div");
    port.className = "port";
    port.dataset.node = id;
    port.dataset.name = name;
    port.dataset.kind = kind; // "in" or "out"
    port.style.width = "14px";
    port.style.height = "14px";
    port.style.borderRadius = "50%";
    port.style.margin = "6px";
    port.style.background = kind === "out" ? "transparent" : "transparent";
    container.appendChild(port);

    // events to begin / finish connection
    if (kind === "out") {
      port.addEventListener("mousedown", (e) => {
        e.stopPropagation();
        // create temporary wire path
        const wire = document.createElementNS("http://www.w3.org/2000/svg", "path");
        wire.setAttribute("stroke", "#7c9cff");
        wire.setAttribute("stroke-width", "3");
        wire.setAttribute("fill", "none");
        wire.setAttribute("stroke-linecap", "round");
        wiresSVG.appendChild(wire);
        connecting = { fromNode: id, fromPort: name, wire };
      });
    } else {
      port.addEventListener("mouseup", (e) => {
        e.stopPropagation();
        if (connecting) {
          // complete connection only if connecting.fromNode !== this node (no self-loop)
          if (connecting.fromNode !== id) {
            // remove existing connection to this input (single-source model)
            connections = connections.filter(c => !(c.to === id && c.toPort === name));
            // push new connection
            connections.push({
              from: connecting.fromNode,
              fromPort: connecting.fromPort,
              to: id,
              toPort: name,
              wire: connecting.wire
            });
            updateWire(connecting.wire, getPortCenter(getPortEl(connecting.fromNode, connecting.fromPort)), getPortCenter(getPortEl(id, name)));
            connecting = null;
          } else {
            // same node - cancel
            connecting.wire.remove();
            connecting = null;
          }
        }
      });
    }

    return port;
  }

  // Node-specific UI
  if (type === "Image") {
    addPort(outputs, "image", "out");
    body.innerHTML = `<button class="choose">Choose Image</button><img id="preview-${id}" style="max-width:100%;display:block;margin-top:8px">`;
    body.querySelector(".choose").addEventListener("click", () => loadImage(id));
  } else if (type === "Color") {
    addPort(outputs, "image", "out");
    body.innerHTML = `<input type="color" id="color-${id}" value="#ff6b6b">`;
  } else if (type === "Opacity") {
    addPort(inputs, "image", "in");
    addPort(outputs, "image", "out");
    body.innerHTML = `<input id="opacity-${id}" type="range" min="0" max="1" step="0.01" value="1"><input id="opacityNum-${id}" type="number" min="0" max="1" step="0.01" value="1" style="width:60px;margin-left:6px">`;
    const r = body.querySelector(`#opacity-${id}`);
    const n = body.querySelector(`#opacityNum-${id}`);
    r.addEventListener("input", () => { n.value = r.value; });
    n.addEventListener("input", () => { r.value = n.value; });
  } else if (type === "Blend") {
    addPort(inputs, "A", "in");
    addPort(inputs, "B", "in");
    addPort(outputs, "image", "out");
    body.innerHTML = `
      <select id="blend-${id}">
        <option value="source-over">normal (source-over)</option>
        <option value="multiply">multiply</option>
        <option value="screen">screen</option>
        <option value="overlay">overlay</option>
        <option value="darken">darken</option>
        <option value="lighten">lighten</option>
        <option value="color-dodge">color-dodge</option>
        <option value="color-burn">color-burn</option>
        <option value="hard-light">hard-light</option>
        <option value="soft-light">soft-light</option>
        <option value="difference">difference</option>
        <option value="exclusion">exclusion</option>
      </select>
      <div style="margin-top:6px"><label>Alpha</label> <input id="blendAlpha-${id}" type="range" min="0" max="1" step="0.01" value="1"></div>
    `;
  } else if (type === "Blur") {
    addPort(inputs, "image", "in");
    addPort(outputs, "image", "out");
    body.innerHTML = `<input id="blur-${id}" type="range" min="0" max="50" step="1" value="0">`;
  } else if (type === "Output") {
    addPort(inputs, "image", "in");
    body.innerHTML = `<div style="padding:6px">Output</div>`;
  }

  nodesContainer.appendChild(nodeEl);
  nodes.push({ id, type, el: nodeEl });
  return nodeEl;
}

// ---------------- Ports / wires helpers ----------------
function getPortEl(nodeId, portName) {
  // select element with data-node and data-name
  return nodesContainer.querySelector(`[data-node="${nodeId}"][data-name="${portName}"]`) || nodesContainer.querySelector(`[data-node="${nodeId}"][data-name="${portName}"]`);
}
// but because ports are appended as divs without exposing data-name to DOM attributes in earlier code,
// we rely on dataset attributes we set: search within node element:
function findPortElWithinNode(nodeEl, name, kind) {
  const ports = [...nodeEl.querySelectorAll(".port")];
  return ports.find(p => p.dataset.name === name && p.dataset.kind === kind);
}
function getPortEl(nodeId, portName) {
  const node = nodes.find(n => n.id === +nodeId);
  if (!node) return null;
  return findPortElWithinNode(node.el, portName, "in") || findPortElWithinNode(node.el, portName, "out") || node.el.querySelector(`.port[data-name="${portName}"]`);
}

function getPortCenter(portEl) {
  const rect = portEl.getBoundingClientRect();
  const parentRect = graphContainer.getBoundingClientRect();
  // coordinates relative to graph container (SVG uses same coordinate space)
  return {
    x: rect.left + rect.width / 2 - parentRect.left,
    y: rect.top + rect.height / 2 - parentRect.top
  };
}

function updateWire(wire, start, end) {
  const dx = (end.x - start.x) * 0.5;
  const d = `M ${start.x} ${start.y} C ${start.x + dx} ${start.y}, ${end.x - dx} ${end.y}, ${end.x} ${end.y}`;
  wire.setAttribute("d", d);
}

function updateAllWires() {
  const parentRect = graphContainer.getBoundingClientRect();
  connections.forEach(conn => {
    const fromNode = nodes.find(n => n.id === conn.from);
    const toNode = nodes.find(n => n.id === conn.to);
    if (!fromNode || !toNode) return;
    const fromEl = findPortElWithinNode(fromNode.el, conn.fromPort, "out");
    const toEl = findPortElWithinNode(toNode.el, conn.toPort, "in");
    if (!fromEl || !toEl) return;
    const start = getPortCenter(fromEl);
    const end = getPortCenter(toEl);
    updateWire(conn.wire, start, end);
  });
}

// mouse movement for live wire while connecting
document.addEventListener("mousemove", (e) => {
  if (draggingNode) {
    draggingNode.style.left = (e.pageX - offsetX) + "px";
    draggingNode.style.top = (e.pageY - offsetY) + "px";
    // update wires because node moved
    updateAllWires();
  }
  if (connecting) {
    // animate the connecting.wire to mouse
    const fromEl = findPortElWithinNode(nodes.find(n => n.id === connecting.fromNode).el, connecting.fromPort, "out");
    if (!fromEl) return;
    const start = getPortCenter(fromEl);
    const parentRect = graphContainer.getBoundingClientRect();
    const end = { x: e.clientX - parentRect.left, y: e.clientY - parentRect.top };
    updateWire(connecting.wire, start, end);
  }
});

document.addEventListener("mouseup", () => {
  // if connection was started and mouse up on nothing -> cancel
  if (connecting) {
    connecting.wire.remove();
    connecting = null;
  }
  draggingNode = null;
});

// ---------------- Image load ----------------
function loadImage(nodeId) {
  const input = document.getElementById("fileHidden");
  input.onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const imgEl = document.getElementById(`preview-${nodeId}`);
    imgEl.src = url;
    // wait for load so evaluation can use it
    await new Promise((res) => { imgEl.onload = res; imgEl.onerror = res; });
    render(); // trigger immediate render
  };
  input.click();
}

// ---------------- Graph evaluation ----------------
// For each render pass we create a per-frame cache to avoid recomputation.
function evaluateNode(nodeId, outW, outH, cache = {}) {
  if (cache[nodeId]) return cache[nodeId]; // already computed this frame

  const node = nodes.find(n => n.id === +nodeId);
  if (!node) return null;

  // helper to create an empty canvas
  function makeCanvas(w = outW, h = outH) {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    return c;
  }

  // helper: find connection feeding a named input port
  function getInputConn(targetNodeId, portName) {
    return connections.find(c => c.to === +targetNodeId && c.toPort === portName);
  }

  let result = null;

  if (node.type === "Image") {
    const imgEl = node.el.querySelector("img");
    if (!imgEl || !imgEl.src || !imgEl.complete) { cache[nodeId] = null; return null; }
    const out = makeCanvas(outW, outH);
    const g = out.getContext("2d");
    // draw image covering canvas (preserve aspect would be nicer later)
    g.drawImage(imgEl, 0, 0, outW, outH);
    result = out;
  } else if (node.type === "Color") {
    const color = node.el.querySelector("input[type=color]").value;
    const out = makeCanvas(outW, outH);
    const g = out.getContext("2d");
    g.fillStyle = color;
    g.fillRect(0, 0, outW, outH);
    result = out;
  } else if (node.type === "Opacity") {
    // input: 'image'
    const conn = getInputConn(nodeId, "image");
    const inCanvas = conn ? evaluateNode(conn.from, outW, outH, cache) : null;
    if (!inCanvas) { cache[nodeId] = null; return null; }
    const alphaEl = node.el.querySelector(`#opacity-${nodeId}`);
    const alpha = alphaEl ? parseFloat(alphaEl.value) : 1;
    const out = makeCanvas(outW, outH);
    const g = out.getContext("2d");
    g.globalAlpha = alpha;
    g.drawImage(inCanvas, 0, 0, outW, outH);
    g.globalAlpha = 1;
    result = out;
  } else if (node.type === "Blur") {
    const conn = getInputConn(nodeId, "image");
    const inCanvas = conn ? evaluateNode(conn.from, outW, outH, cache) : null;
    if (!inCanvas) { cache[nodeId] = null; return null; }
    const blurEl = node.el.querySelector(`#blur-${nodeId}`);
    const radius = blurEl ? Number(blurEl.value) : 0;
    if (!radius) { cache[nodeId] = inCanvas; return inCanvas; }
    const out = makeCanvas(outW, outH);
    const g = out.getContext("2d");
    g.filter = `blur(${radius}px)`;
    g.drawImage(inCanvas, 0, 0, outW, outH);
    g.filter = "none";
    result = out;
  } else if (node.type === "Blend") {
    // inputs: A, B
    const connA = getInputConn(nodeId, "A");
    const connB = getInputConn(nodeId, "B");
    const canvasA = connA ? evaluateNode(connA.from, outW, outH, cache) : null;
    const canvasB = connB ? evaluateNode(connB.from, outW, outH, cache) : null;

    // if neither input present, nothing to do
    if (!canvasA && !canvasB) { cache[nodeId] = null; return null; }

    // If only one input present, just return it (or draw color over)
    const out = makeCanvas(outW, outH);
    const g = out.getContext("2d");
    if (canvasA) g.drawImage(canvasA, 0, 0, outW, outH);
    const modeEl = node.el.querySelector(`#blend-${nodeId}`);
    const alphaEl = node.el.querySelector(`#blendAlpha-${nodeId}`);
    const mode = modeEl ? modeEl.value : "source-over";
    const alpha = alphaEl ? Number(alphaEl.value) : 1;

    if (canvasB) {
      g.globalCompositeOperation = mode;
      g.globalAlpha = alpha;
      g.drawImage(canvasB, 0, 0, outW, outH);
      g.globalAlpha = 1;
      g.globalCompositeOperation = "source-over";
    }

    result = out;
  } else if (node.type === "Output") {
    // pass through input 'image' to output
    const conn = getInputConn(nodeId, "image");
    const inCanvas = conn ? evaluateNode(conn.from, outW, outH, cache) : null;
    result = inCanvas;
  }

  cache[nodeId] = result;
  return result;
}

// ---------------- Rendering loop ----------------
function render() {
  const W = Number(document.getElementById("w").value) || previewCanvas.width;
  const H = Number(document.getElementById("h").value) || previewCanvas.height;
  previewCanvas.width = W;
  previewCanvas.height = H;

  // clear
  pctx.clearRect(0, 0, W, H);
  pctx.fillStyle = "#111";
  pctx.fillRect(0, 0, W, H);

  // find first output node
  const outputNode = nodes.find(n => n.type === "Output");
  if (!outputNode) {
    requestAnimationFrame(render);
    return;
  }

  // evaluate graph from output
  const cache = {};
  const resultCanvas = evaluateNode(outputNode.id, W, H, cache);
  if (resultCanvas) {
    pctx.drawImage(resultCanvas, 0, 0, W, H);
  }

  // update wires visuals (position)
  updateAllWires();

  requestAnimationFrame(render);
}
render();

// ---------------- Utilities ----------------
// updateAllWires is already declared above, but ensure it's accessible here.
// It uses the connections array and updates path d for each wire.
function updateAllWires() {
  const parentRect = graphContainer.getBoundingClientRect();
  connections.forEach(conn => {
    const fromNode = nodes.find(n => n.id === conn.from);
    const toNode = nodes.find(n => n.id === conn.to);
    if (!fromNode || !toNode) return;

    const fromEl = findPortElWithinNode(fromNode.el, conn.fromPort, "out");
    const toEl = findPortElWithinNode(toNode.el, conn.toPort, "in");
    if (!fromEl || !toEl) return;

    const start = getPortCenter(fromEl);
    const end = getPortCenter(toEl);
    updateWire(conn.wire, start, end);
  });
}

// Simple seed: add a couple nodes so editor isn't empty
(function seed() {
  const a = createNode("Image", 60, 80);
  const b = createNode("Blur", 360, 80);
  const c = createNode("Color", 60, 260);
  const d = createNode("Opacity", 360, 260);
  const out = createNode("Output", 660, 160);

  // no auto-connections on seed — user can connect interactively
})();
