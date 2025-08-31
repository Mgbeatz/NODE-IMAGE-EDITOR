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

let connecting = null; // {fromNode, fromPort, wire}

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
function makePort(nodeId, name, portType) {
  const port = document.createElement("div");
  port.dataset.node = nodeId;
  port.dataset.name = name;
  port.dataset.type = portType;
  port.classList.add("port");

  port.addEventListener("mousedown", e => {
    if (portType === "output") {
      // Start new connection
      const wire = document.createElementNS("http://www.w3.org/2000/svg", "path");
      wire.setAttribute("stroke", "#fff");
      wire.setAttribute("stroke-width", "2");
      wire.setAttribute("fill", "none");
      wiresSVG.appendChild(wire);

      connecting = { fromNode: nodeId, fromPort: name, wire };
    }
    e.stopPropagation();
  });

  port.addEventListener("mouseup", e => {
    if (connecting && portType === "input") {
      // Finish connection
      connections.push({
        from: connecting.fromNode,
        fromPort: connecting.fromPort,
        to: parseInt(port.dataset.node),
        toPort: port.dataset.name,
        wire: connecting.wire
      });
      updateWire(connecting.wire, getPortCenter(document.querySelector(`[data-node="${connecting.fromNode}"][data-name="${connecting.fromPort}"]`)), getPortCenter(port));
      connecting = null;
    }
    e.stopPropagation();
  });

  return port;
}

// === Get port position ===
function getPortCenter(port) {
  const rect = port.getBoundingClientRect();
  return {
    x: rect.left + rect.width / 2 + window.scrollX,
    y: rect.top + rect.height / 2 + window.scrollY
  };
}

// === Update wire path ===
function updateWire(wire, start, end) {
  const dx = (end.x - start.x) / 2;
  const d = `M${start.x},${start.y} C${start.x + dx},${start.y} ${end.x - dx},${end.y} ${end.x},${end.y}`;
  wire.setAttribute("d", d);
}

// === Live wire drawing ===
document.addEventListener("mousemove", e => {
  if (draggingNode) {
    draggingNode.style.left = (e.pageX - offsetX) + "px";
    draggingNode.style.top = (e.pageY - offsetY) + "px";
    // Update connected wires
    updateConnections();
  }
  if (connecting) {
    const fromPort = document.querySelector(`[data-node="${connecting.fromNode}"][data-name="${connecting.fromPort}"]`);
    const start = getPortCenter(fromPort);
    const end = { x: e.pageX, y: e.pageY };
    updateWire(connecting.wire, start, end);
  }
});
document.addEventListener("mouseup", () => draggingNode = null);

// === Update all wires ===
function updateConnections() {
  connections.forEach(conn => {
    const fromPort = document.querySelector(`[data-node="${conn.from}"][data-name="${conn.fromPort}"]`);
    const toPort = document.querySelector(`[data-node="${conn.to}"][data-name="${conn.toPort}"]`);
    if (fromPort && toPort) {
      updateWire(conn.wire, getPortCenter(fromPort), getPortCenter(toPort));
    }
  });
}

// === Toolbar Buttons ===
document.getElementById("addImage").onclick = () => createNode("Image", 100, 100);
document.getElementById("addColor").onclick = () => createNode("Color", 200, 150);
document.getElementById("addOpacity").onclick = () => createNode("Opacity", 300, 200);
document.getElementById("addBlend").onclick = () => createNode("Blend", 400, 250);
document.getElementById("addBlur").onclick = () => createNode("Blur", 500, 300);
document.getElementById("addOutput").onclick = () => createNode("Output", 600, 350);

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

// === Rendering placeholder ===
function render() {
  ctx.fillStyle = "black";
  ctx.fillRect(0, 0, previewCanvas.width, previewCanvas.height);

  // Just draws first connected Image → Output for now
  const outputNode = nodes.find(n => n.type === "Output");
  if (!outputNode) return;

  const inputConn = connections.find(c => c.to === outputNode.id);
  if (!inputConn) return;

  const srcNode = nodes.find(n => n.id === inputConn.from);
  if (srcNode && srcNode.type === "Image") {
    const imgEl = srcNode.el.querySelector("img");
    if (imgEl && imgEl.complete) {
      ctx.drawImage(imgEl, 0, 0, previewCanvas.width, previewCanvas.height);
    }
  }

  requestAnimationFrame(render);
}
render();
