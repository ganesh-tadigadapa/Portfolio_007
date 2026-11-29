/*
  WebGL "cloth" layer for the banner: redraws header-banner.jpg with a gentle
  wind-driven warp applied only to the swordsman's hair, sleeve edges and
  hakama, so they sway like a looping GIF while everything else stays still.
  Regions are in image UV space (0..1, v down) for the 2100×525 source.
  If WebGL isn't available this does nothing and the plain <Image> shows.
*/

const VERT = `
attribute vec2 p;
void main() { gl_Position = vec4(p, 0.0, 1.0); }
`;

const FRAG = `
precision mediump float;
uniform sampler2D img;
uniform vec2 res;      // canvas size in px
uniform vec2 imgSize;  // source image size in px
uniform float t;       // seconds
uniform float wind;    // 0..~1.5 gust strength

float box(vec2 uv, vec2 a, vec2 b, float f) {
  vec2 lo = smoothstep(a - f, a + f, uv);
  vec2 hi = 1.0 - smoothstep(b - f, b + f, uv);
  return lo.x * lo.y * hi.x * hi.y;
}

void main() {
  // object-cover mapping (same crop as the <Image>)
  vec2 frag = vec2(gl_FragCoord.x, res.y - gl_FragCoord.y);
  float s = max(res.x / imgSize.x, res.y / imgSize.y);
  vec2 off = (res - imgSize * s) * 0.5;
  vec2 uv = (frag - off) / (imgSize * s);

  float gust = 0.7 + 0.4 * wind;

  // Cloth moves in broad, slow sways (low spatial frequency), not ripples:
  // whole sections lean together, more at the free ends.

  // Hair: tips lean with the wind and lift a touch; roots stay put
  float hair = (1.0 - smoothstep(0.0, 0.042, length((uv - vec2(0.507, 0.15)) / vec2(1.0, 2.6))))
             * (1.0 - smoothstep(0.08, 0.25, uv.y));
  vec2 dHair = vec2(
    sin(t * 1.6 + uv.x * 8.0) * 0.004 + 0.002 * wind,
    sin(t * 1.3 + uv.x * 5.0) * 0.002
  ) * hair * gust;

  // Sleeve / haori edges: gentle sway, the kanji panel stays still
  float sleeves = box(uv, vec2(0.425, 0.30), vec2(0.468, 0.62), 0.012)
                + box(uv, vec2(0.542, 0.30), vec2(0.585, 0.62), 0.012);
  float edgeW = smoothstep(0.30, 0.62, uv.y) * 0.6 + 0.4;
  vec2 dSleeve = vec2(sin(t * 1.8 + uv.y * 6.0) * 0.003, 0.0) * sleeves * edgeW * gust;

  // Hakama: a slow billow, strongest at the hem and outer edges
  float legs = box(uv, vec2(0.425, 0.58), vec2(0.585, 1.02), 0.015);
  float hem = smoothstep(0.58, 1.0, uv.y);
  float side = 0.55 + 0.45 * smoothstep(0.0, 0.07, abs(uv.x - 0.505));
  vec2 dLegs = vec2(
    sin(t * 1.4 - uv.y * 5.0) * 0.005 + 0.0015 * wind,
    sin(t * 1.1 + uv.x * 6.0) * 0.001
  ) * legs * hem * side * gust;

  vec2 suv = uv + dHair + dSleeve + dLegs;
  gl_FragColor = texture2D(img, clamp(suv, 0.0, 1.0));
}
`;

export type Cloth = {
  render: (t: number, wind: number) => void;
  resize: (w: number, h: number, dpr: number) => void;
  dispose: () => void;
};

export function createCloth(canvas: HTMLCanvasElement, src: string, onReady: () => void): Cloth | null {
  const gl = canvas.getContext("webgl", { premultipliedAlpha: false, antialias: false });
  if (!gl) return null;

  const compile = (type: number, code: string) => {
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, code);
    gl.compileShader(sh);
    return gl.getShaderParameter(sh, gl.COMPILE_STATUS) ? sh : null;
  };
  const vs = compile(gl.VERTEX_SHADER, VERT);
  const fs = compile(gl.FRAGMENT_SHADER, FRAG);
  if (!vs || !fs) return null;
  const prog = gl.createProgram()!;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "p");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  const uRes = gl.getUniformLocation(prog, "res");
  const uImg = gl.getUniformLocation(prog, "imgSize");
  const uT = gl.getUniformLocation(prog, "t");
  const uWind = gl.getUniformLocation(prog, "wind");

  const tex = gl.createTexture();
  let ready = false;
  const image = new Image();
  image.decoding = "async";
  image.onload = () => {
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
    gl.uniform2f(uImg, image.naturalWidth, image.naturalHeight);
    ready = true;
    onReady();
  };
  image.src = src;

  return {
    resize(w, h, dpr) {
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uRes, canvas.width, canvas.height);
    },
    render(t, wind) {
      if (!ready) return;
      gl.uniform1f(uT, t / 1000);
      gl.uniform1f(uWind, wind);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    dispose() {
      image.onload = null;
      gl.deleteTexture(tex);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    },
  };
}
