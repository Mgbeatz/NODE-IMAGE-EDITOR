// --- WebGL Node Editor ---

const graphContainer = document.getElementById("graphContainer");
const nodesContainer = document.getElementById("nodes");
const wiresSVG = document.getElementById("wires");
const previewCanvas = document.getElementById("preview");
const fileInput = document.getElementById("fileHidden");

let gl = previewCanvas.getContext("webgl2");
if (!gl) alert("WebGL2 not supported in this browser");

// --- Resize canvas ---
function resizeCanvas() {
  previewCanvas.width = graphContainer.clientWidth;
  previewCanvas.height = graphContainer.clientHeight;
  gl.viewport(0, 0, previewCanvas.width, previewCanvas.height);
}
window.addEventListener("resize", resizeCanvas);
resizeCanvas();

// --- Shader helpers ---
function compileShader(src, type) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.error(gl.getShaderInfoLog(shader));
  }
  return shader;
}

function createProgram(vsSrc, fsSrc) {
  const vs = compileShader(vsSrc, gl.VERTEX_SHADER);
  const fs = compileShader(fsSrc, gl.FRAGMENT_SHADER);
  const program = gl.createProgram();
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error(gl.getProgramInfoLog(program));
  }
  return program;
}

// --- Fullscreen quad ---
const quadVertices = new Float32Array([
  -1,-1, 0,0,
   1,-1, 1,0,
  -1, 1, 0,1,
  -1, 1, 0,1,
   1,-1, 1,0,
   1, 1, 1,1
]);
const quadVBO = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, quadVBO);
gl.bufferData(gl.ARRAY_BUFFER, quadVertices, gl.STATIC_DRAW);

// --- Node system ---
let nodes = [];
let connections = [];
let nodeIdCounter = 0;
let draggingNode = null;
let offsetX=0, offsetY=0;
let connecting = null;

// Node factory
function createNode(type, x=100,y=100) {
  const template = document.getElementById("nodeTemplate");
  const nodeEl = template.content.firstElementChild.cloneNode(true);

  nodeEl.style.left = x+"px";
  nodeEl.style.top = y+"px";

  const id = nodeIdCounter++;
  nodeEl.dataset.id = id;
  nodeEl.querySelector(".node-title").textContent = type;

  const header = nodeEl.querySelector(".node-header");
  header.addEventListener("mousedown", e => { draggingNode = nodeEl; offsetX=e.offsetX; offsetY=e.offsetY; });

  const inputs = nodeEl.querySelector(".inputs");
  const outputs = nodeEl.querySelector(".outputs");
  const body = nodeEl.querySelector(".node-body");

  function addPort(container,name,kind){
    const port = document.createElement("div");
    port.className="port";
    port.dataset.node=id;
    port.dataset.name=name;
    port.dataset.kind=kind;
    container.appendChild(port);

    if(kind==="out"){
      port.addEventListener("mousedown", e=>{
        e.stopPropagation();
        const wire = document.createElementNS("http://www.w3.org/2000/svg","path");
        wire.setAttribute("stroke","#7c9cff");
        wire.setAttribute("stroke-width","3");
        wire.setAttribute("fill","none");
        wiresSVG.appendChild(wire);
        connecting={fromNode:id,fromPort:name,wire};
      });
    } else {
      port.addEventListener("mouseup", e=>{
        e.stopPropagation();
        if(connecting && connecting.fromNode!==id){
          connections = connections.filter(c => !(c.to===id && c.toPort===name));
          connections.push({from:connecting.fromNode,fromPort:connecting.fromPort,to:id,toPort:name,wire:connecting.wire});
          connecting=null;
        }
      });
    }
    return port;
  }

  // Node-specific UI
  if(type==="Image"){
    addPort(outputs,"image","out");
    body.innerHTML=`<button class="choose">Choose Image</button><img id="preview-${id}" style="max-width:100%;display:block;margin-top:6px">`;
    body.querySelector(".choose").addEventListener("click",()=>loadImage(id));
  } else if(type==="Color"){
    addPort(outputs,"image","out");
    body.innerHTML=`<input type="color" id="color-${id}" value="#ff6b6b">`;
  } else if(type==="Opacity"){
    addPort(inputs,"image","in");
    addPort(outputs,"image","out");
    body.innerHTML=`<input id="opacity-${id}" type="range" min="0" max="1" step="0.01" value="1">`;
  } else if(type==="Blend"){
    addPort(inputs,"A","in");
    addPort(inputs,"B","in");
    addPort(outputs,"image","out");
    body.innerHTML=`<select id="blend-${id}">
      <option value="source-over">normal</option>
      <option value="multiply">multiply</option>
      <option value="screen">screen</option>
      <option value="overlay">overlay</option>
    </select>`;
  } else if(type==="Blur"){
    addPort(inputs,"image","in");
    addPort(outputs,"image","out");
    body.innerHTML=`<input id="blur-${id}" type="range" min="0" max="50" step="1" value="0">`;
  } else if(type==="Output"){
    addPort(inputs,"image","in");
    body.innerHTML=`<div style="padding:6px">Output</div>`;
  }

  nodesContainer.appendChild(nodeEl);
  nodes.push({id,type,el:nodeEl,texture:null,fbo:null});
  return nodeEl;
}

// --- Drag & wires ---
document.addEventListener("mousemove",e=>{
  if(draggingNode){
    draggingNode.style.left=(e.pageX-offsetX)+"px";
    draggingNode.style.top=(e.pageY-offsetY)+"px";
    updateAllWires();
  }
  if(connecting){
    const startEl = nodesContainer.querySelector(`[data-node="${connecting.fromNode}"][data-name="${connecting.fromPort}"]`);
    const parentRect = graphContainer.getBoundingClientRect();
    const start={x:startEl.getBoundingClientRect().left-parentRect.left+7,y:startEl.getBoundingClientRect().top-parentRect.top+7};
    const end={x:e.clientX-parentRect.left,y:e.clientY-parentRect.top};
    connecting.wire.setAttribute("d",`M${start.x} ${start.y} C${start.x+(end.x-start.x)*0.5} ${start.y},${end.x-(end.x-start.x)*0.5} ${end.y},${end.x} ${end.y}`);
  }
});
document.addEventListener("mouseup",()=>{draggingNode=null;if(connecting){connecting.wire.remove();connecting=null;}});

// --- Wires update ---
function updateAllWires(){
  const parentRect = graphContainer.getBoundingClientRect();
  connections.forEach(c=>{
    const fromEl = nodesContainer.querySelector(`[data-node="${c.from}"][data-name="${c.fromPort}"]`);
    const toEl = nodesContainer.querySelector(`[data-node="${c.to}"][data-name="${c.toPort}"]`);
    if(!fromEl || !toEl) return;
    const start={x:fromEl.getBoundingClientRect().left-parentRect.left+7,y:fromEl.getBoundingClientRect().top-parentRect.top+7};
    const end={x:toEl.getBoundingClientRect().left-parentRect.left+7,y:toEl.getBoundingClientRect().top-parentRect.top+7};
    c.wire.setAttribute("d",`M${start.x} ${start.y} C${start.x+(end.x-start.x)*0.5} ${start.y},${end.x-(end.x-start.x)*0.5} ${end.y},${end.x} ${end.y}`);
  });
}

// --- Image loader ---
function loadImage(nodeId){
  fileInput.onchange = e=>{
    const file = e.target.files[0];
    if(!file) return;
    const url = URL.createObjectURL(file);
    const imgEl = document.getElementById(`preview-${nodeId}`);
    imgEl.src = url;
  };
  fileInput.click();
}

// --- Toolbar buttons ---
document.getElementById("addImage").onclick=()=>createNode("Image",80,80);
document.getElementById("addColor").onclick=()=>createNode("Color",200,80);
document.getElementById("addOpacity").onclick=()=>createNode("Opacity",320,80);
document.getElementById("addBlend").onclick=()=>createNode("Blend",440,80);
document.getElementById("addBlur").onclick=()=>createNode("Blur",560,80);
document.getElementById("addOutput").onclick=()=>createNode("Output",680,80);

// --- WebGL setup for textures & framebuffer ---
function createTexture(w,h){
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D,tex);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  return tex;
}
function createFBO(tex){
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  return fbo;
}

// --- Shaders ---
// Vertex shader: fullscreen quad
const vsSrc=`#version 300 es
in vec2 aPos;
in vec2 aUV;
out vec2 vUV;
void main(){vUV=aUV; gl_Position=vec4(aPos,0.0,1.0);}
`;

// Fragment shader: simple pass-through for now
const fsSrc=`#version 300 es
precision highp float;
uniform sampler2D uTexture;
in vec2 vUV;
out vec4 fragColor;
void main(){fragColor=texture(uTexture,vUV);}
`;

const quadProgram = createProgram(vsSrc,fsSrc);
const aPosLoc = gl.getAttribLocation(quadProgram,"aPos");
const aUVLoc = gl.getAttribLocation(quadProgram,"aUV");

// --- Rendering loop ---
function render(){
  gl.clearColor(0.0,0.0,0.0,1.0);
  gl.clear(gl.COLOR_BUFFER_BIT);

  gl.useProgram(quadProgram);
  gl.bindBuffer(gl.ARRAY_BUFFER,quadVBO);
  gl.enableVertexAttribArray(aPosLoc);
  gl.vertexAttribPointer(aPosLoc,2,gl.FLOAT,false,16,0);
  gl.enableVertexAttribArray(aUVLoc);
  gl.vertexAttribPointer(aUVLoc,2,gl.FLOAT,false,16,8);

  // TODO: Evaluate nodes recursively using FBOs/textures for each node
  // For now: draw a single image node if exists
  const imgNode = nodes.find(n=>n.type==="Image");
  if(imgNode){
    const imgEl = imgNode.el.querySelector("img");
    if(imgEl && imgEl.complete){
      if(!imgNode.texture){ imgNode.texture=createTexture(imgEl.width,imgEl.height); }
      gl.bindTexture(gl.TEXTURE_2D,imgNode.texture);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,imgEl);
      gl.drawArrays(gl.TRIANGLES,0,6);
    }
  }

  requestAnimationFrame(render);
}
render();
