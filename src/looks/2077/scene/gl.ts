/** The few things this scene asks of WebGL 2. */
export type GL = WebGL2RenderingContext;

export interface Program {
  use(): void;
  set(name: string, ...values: number[]): void;
  free(): void;
  readonly handle: WebGLProgram;
}

export function program(gl: GL, vertex: string, fragment: string, attributes: readonly string[]): Program {
  const handle = gl.createProgram();
  for (const [kind, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(kind)!;
    gl.shaderSource(shader, `#version 300 es\nprecision highp float;\n${code}`);
    gl.compileShader(shader);
    gl.attachShader(handle, shader);
    gl.deleteShader(shader);
  }
  attributes.forEach((name, i) => gl.bindAttribLocation(handle, i, name));
  gl.linkProgram(handle);
  if (!gl.getProgramParameter(handle, gl.LINK_STATUS) && !gl.isContextLost()) {
    const logs = gl.getAttachedShaders(handle)?.map((s) => gl.getShaderInfoLog(s)).join("\n");
    throw new Error(`scene: ${gl.getProgramInfoLog(handle)}\n${logs}`);
  }
  const places = new Map<string, WebGLUniformLocation | null>();
  return {
    handle,
    use: () => gl.useProgram(handle),
    free: () => gl.deleteProgram(handle),
    set(name, ...v) {
      let at = places.get(name);
      if (at === undefined) places.set(name, (at = gl.getUniformLocation(handle, name)));
      if (v.length === 1) gl.uniform1f(at, v[0]);
      else if (v.length === 2) gl.uniform2f(at, v[0], v[1]);
      else if (v.length === 3) gl.uniform3f(at, v[0], v[1], v[2]);
      else gl.uniform4f(at, v[0], v[1], v[2], v[3]);
    },
  };
}

/** A buffer of floats and how they are laid out: how many each attribute takes. */
export function mesh(gl: GL, data: Float32Array | number, layout: readonly number[], { each = 0, corner }: {
  /** 1: one set of values for each instance */
  each?: number;
  /** Values for the corners of an instance, as attribute 0 */
  corner?: Float32Array;
} = {}): { vao: WebGLVertexArrayObject; buffer: WebGLBuffer } {
  const vao = gl.createVertexArray(), buffer = gl.createBuffer();
  gl.bindVertexArray(vao);
  let index = 0;
  if (corner) {
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, corner, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    index = 1;
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  if (typeof data === "number") gl.bufferData(gl.ARRAY_BUFFER, data * 4, gl.DYNAMIC_DRAW);
  else gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  const stride = layout.reduce((a, b) => a + b, 0) * 4;
  let offset = 0;
  for (const size of layout) {
    gl.enableVertexAttribArray(index);
    gl.vertexAttribPointer(index, size, gl.FLOAT, false, stride, offset);
    if (each) gl.vertexAttribDivisor(index, each);
    offset += size * 4;
    index++;
  }
  return { vao, buffer };
}

export interface Target { texture: WebGLTexture; frame: WebGLFramebuffer; width: number; height: number }

export function target(gl: GL, width: number, height: number): Target {
  const texture = gl.createTexture(), frame = gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  for (const [key, value] of [
    [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
  ]) gl.texParameteri(gl.TEXTURE_2D, key, value);
  gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  return { texture, frame, width, height };
}

export function freeTarget(gl: GL, t: Target): void {
  gl.deleteTexture(t.texture);
  gl.deleteFramebuffer(t.frame);
}

/** Colour and depth with smoothed edges, to be copied into a target. */
export function smoothTarget(gl: GL, width: number, height: number, samples: number): { frame: WebGLFramebuffer; free(): void } {
  const frame = gl.createFramebuffer(), colour = gl.createRenderbuffer(), depth = gl.createRenderbuffer();
  const n = Math.min(samples, gl.getParameter(gl.MAX_SAMPLES) as number);
  gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
  for (const [buffer, format, place] of [
    [colour, gl.RGBA8, gl.COLOR_ATTACHMENT0], [depth, gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT],
  ] as const) {
    gl.bindRenderbuffer(gl.RENDERBUFFER, buffer);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, format, width, height);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, place, gl.RENDERBUFFER, buffer);
  }
  return {
    frame,
    free: () => {
      gl.deleteFramebuffer(frame);
      gl.deleteRenderbuffer(colour);
      gl.deleteRenderbuffer(depth);
    },
  };
}
