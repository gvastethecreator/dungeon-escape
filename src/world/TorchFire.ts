import { fireGLSL, fireWGSL, fireBodyWGSL } from "../systems/OrganicFire";

// The basket feeds a narrow column. Let the edges cool into translucent smoke.
// The caller supplies the biome palette and already slows time for reduced motion.
const torch = `
  float y=coord.y;
  float x=2.0*coord.x-1.0;
  float clock=seconds+phase;
  float bend=lean*y*y;
  float flicker=fireNoise(vec2(phase+.72*x,3.6*y-clock*1.6))-.5;
  float axis=x-bend-flicker*y*.95*turbulence;
  float feed=1.36-1.42*abs(axis)-.08*y+.10*flicker;
  vec4 gas=organicFire(vec2(x+phase,y),vec2(x,y),vec2(.012,.007),vec2(.95,1.20),outerTint,vec2(lean*1.38,.0),feed,clock*.79,1.0);
  float heat=max(gas.r,max(gas.g,gas.b));
  float core=smoothstep(1.33,2.17,heat)*(1.0-smoothstep(.11,.42,y))*(1.0-smoothstep(.0,.35,abs(axis)));
  float baseFade=smoothstep(.028,.126,y);
  float tipFade=1.0-smoothstep(.72,.984,y);
  float margin=baseFade*tipFade*(1.0-smoothstep(.69,.99,abs(x)));
  vec3 light=mix(glowTint,outerTint,smoothstep(.0,.48,heat));
  light=mix(light,midTint,smoothstep(.62,1.80,heat));
  light=mix(light,coreTint,core);
  float lit=smoothstep(.012,.68,heat);
  float smoke=gas.w*.32*(1.0-smoothstep(.21,.78,abs(axis)));
  vec3 tint=mix(vec3(.082,.069,.062),light*intensity*(.58+.31*heat),smoothstep(.0,.24,heat));
  return vec4(tint,max(smoke,lit)*margin*opacity);
`;
export const torchGLSL = `
${fireGLSL}
vec4 torchFire(vec2 coord,float seconds,float phase,float opacity,float turbulence,float lean,float intensity,vec3 outerTint,vec3 midTint,vec3 coreTint,vec3 glowTint){${torch}}
`;
export const torchWGSL = `
fn torchFire(coord:vec2f, seconds:f32, phase:f32, opacity:f32, turbulence:f32, lean:f32, intensity:f32, outerTint:vec3f, midTint:vec3f, coreTint:vec3f, glowTint:vec3f)->vec4f{${fireBodyWGSL(torch)}}
${fireWGSL}
`;
