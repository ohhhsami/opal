// The sphere and pane share the existing bead artwork. Both maps can be tinted
// with workspace colours without allocating a GL context for each chart.
import { useSyncExternalStore } from "react";
const reference = new URL("../../assets/beads/glass-1.webp", import.meta.url).href;

const vertex = `#version 300 es
out vec2 uv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  uv = p * 2. - 1.;
  gl_Position = vec4(uv, 0., 1.);
}`;
const fragment = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 colour;
uniform sampler2D studio;
uniform bool sheet;
void main() {
  vec2 p = uv * .5 + .5;
  if (!sheet) {
    // Preserve the original sphere, including its lower-wall caustic and softbox.
    colour = texture(studio,p);
    return;
  }
  // Sample the interior of that same glass through a shallow, gently curved pane.
  vec2 normal = vec2(.18*sin(3.5*p.y+.7*p.x), .22*cos(2.7*p.x));
  vec3 ray = refract(vec3(0.,0.,-1.),normalize(vec3(normal,1.)),1./1.49);
  vec2 at = vec2(.49,.47)+(p-.5)*vec2(.59,.50)+ray.xy*.28;
  vec3 glass = vec3(texture(studio,at+.003*normal).r,texture(studio,at).g,texture(studio,at-.004*normal).b);
  colour = vec4(glass,1.);
}`;

type Maps = { sphere: string; plate: string };
let maps: Maps | null = null;
let started = false;
const listeners = new Set<() => void>();

async function bake(): Promise<Maps | null> {
  const source = new Image();
  source.src = reference;
  await source.decode();
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 384;
  const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: false, antialias: false, depth: false, powerPreference: "low-power" });
  if (!gl) return null;
  const program = gl.createProgram();
  const texture = gl.createTexture();
  try {
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type);
      if (!shader) return null;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    gl.useProgram(program);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    const shape = gl.getUniformLocation(program, "sheet");
    const render = (plate: boolean) => {
      gl.uniform1i(shape, Number(plate));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return new Promise<Blob | null>(resolve => canvas.toBlob(resolve));
    };
    const sphere = await render(false);
    const plate = await render(true);
    return sphere && plate && !gl.isContextLost() ? { sphere: URL.createObjectURL(sphere), plate: URL.createObjectURL(plate) } : null;
  } finally {
    gl.deleteTexture(texture);
    gl.deleteProgram(program);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!started) {
    started = true;
    void bake().then(result => {
      maps = result;
      for (const notify of listeners) notify();
    }).catch(() => { /* Existing chart paints remain available without the GPU. */ });
  }
  return () => { listeners.delete(listener); };
}
export const useGlassMaterial = () => useSyncExternalStore(subscribe, () => maps, () => null);
