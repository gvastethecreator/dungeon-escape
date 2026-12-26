// Local coordinates run from the wick upwards. Size is in the same units.
// Wind is a velocity in the plane of the flame. RGB is emitted radiance,
// alpha is the fraction of the background obscured by soot.
const flame = `
  vec2 q=point/max(size,vec2(.0001));
  float rate=.18+.82*motion;
  float t=seconds*rate;
  vec2 bent=q-wind*(q.y*q.y*.53*rate);
  vec2 uv=bent*vec2(2.63,2.57)-vec2(.0,t*2.43);
  float drift=fireNoise(uv*.83+vec2(.39*t,.0));
  float swash=fireNoise(uv.yx*1.41+vec2(.17*t,drift));
  vec2 curl=uv+vec2(drift-.5,swash-.5)*1.76;
  float fuel=fireNoise(curl*2.2)+.48*(fireNoise(curl*5.3)-.5)+.24*(fireNoise(curl*11.4)-.5);
  float height=.37*drift+.37*swash+.53*fuel+density-.91-bent.y*.85;
  float burn=smoothstep(.21,.64,height);
  float core=smoothstep(.46,.93,height);
  float smoke=smoothstep(-.58,.17,height)*(1.0-burn)*smoothstep(.08,.53,bent.y);
  vec3 heat=color*burn*(.49+.84*fuel)+sqrt(color)*core*core*core*.84;
  return vec4(heat,smoke*(.46+.51*swash))*smoothstep(.0,.18,density);
`;
const noise = `
  vec2 cell=floor(p);
  vec2 u=fract(p);
  u=u*u*(vec2(3.0)-2.0*u);
  vec4 h=fract((vec4(cell.x)+vec4(.0,1.0,.0,1.0))*.1031
               +(vec4(cell.y)+vec4(.0,.0,1.0,1.0))*.11369);
  h=h*(h+vec4(31.32));
  vec4 corners=fract(h*(h+vec4(17.17)));
  return mix(mix(corners.x,corners.y,u.x),mix(corners.z,corners.w,u.x),u.y);
`;
function wgsl(body: string) {
  return body
    .replace(/\b(?:float|vec[234]) (\w+)\s*=/g, "var $1 =")
    .replace(/\b(vec[234])\(/g, "$1f(");
}
export const fireGLSL = `
float fireNoise(vec2 p){${noise}}
vec4 organicFire(vec2 point, vec2 size, vec3 color, vec2 wind, float density, float seconds, float motion){${flame}}
`;
export const fireWGSL = `
fn organicFire(point:vec2f, size:vec2f, color:vec3f, wind:vec2f, density:f32, seconds:f32, motion:f32)->vec4f{${wgsl(flame)}}
fn fireNoise(p:vec2f)->f32{${wgsl(noise)}}
`;
