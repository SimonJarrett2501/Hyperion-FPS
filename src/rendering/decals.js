import { gl, createBuffer } from './webgl.js';
import { writeMarks } from '../physics/decals.js';

const vao=gl.createVertexArray();
gl.bindVertexArray(vao);
let vertices=new Float32Array(8192);
const buffer=createBuffer(vertices);
gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0,3,gl.FLOAT,false,24,0);
gl.enableVertexAttribArray(1);
gl.vertexAttribPointer(1,3,gl.FLOAT,false,24,12);
gl.bindVertexArray(null);

export function drawMarks(marks) {
  const needed=marks.reduce((n,m)=>n+m.uv.length*3,0);
  if (!needed) return;
  if (vertices.length<needed) vertices=new Float32Array(needed*2);
  const count=writeMarks(marks,vertices);
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STREAM_DRAW,0,count);
  gl.enable(gl.POLYGON_OFFSET_FILL);
  gl.polygonOffset(-1,-1);
  gl.drawArrays(gl.TRIANGLES,0,count/6);
  gl.disable(gl.POLYGON_OFFSET_FILL);
  gl.bindVertexArray(null);
}
