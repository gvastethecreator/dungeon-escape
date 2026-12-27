import { fireGLSL, fireWGSL, fireBodyWGSL } from "../systems/OrganicFire";

// A bed of coals feeds split tongues below a single taper. Let the edges cool into translucent smoke.
// The caller supplies the biome palette and already slows time for reduced motion.
const torch = `
  float y=coord.y;
  float x=2.0*coord.x-1.0;
  float clock=seconds+phase;
  float lift=smoothstep(.12,.44,y);
  float flicker=fireNoise(vec2(phase+.72*x,3.6*y-clock*1.6))-.5;
  float axis=x-lean*y*y-flicker*y*.59*turbulence;
  float skirt=1.0-smoothstep(.16,.395,y);
  float licks=fireNoise(vec2(x*5.7+phase,4.3*y-clock*2.1));
  float radius=.43+.125*skirt+.12*lift-.15*y;
  float feed=1.33-.90*abs(axis)/radius-.17*y+.12*flicker;
  feed+=skirt*(.22+.94*(licks-.5));
  vec4 gas=organicFire(vec2(x+phase,y),vec2(x,y),vec2(.01,.007),vec2(.95,1.20),outerTint,vec2(lean*1.38,.0),feed,clock*.79,1.0);
  float bed=(1.0-smoothstep(.29,.49,abs(x)))*(1.0-smoothstep(.12,.19+.17*licks,y));
  float column=(1.0-smoothstep(.02,.33-.22*y,abs(axis)))*(1.0-smoothstep(.35,.71+.18*flicker,y));
  float heat=max(gas.r,max(gas.g,gas.b))+bed*(.61+.47*licks)+column*.83;
  float core=smoothstep(1.33,2.17,heat)*(1.0-smoothstep(.11,.42,y))*(1.0-smoothstep(.0,.35,abs(axis)));
  float baseFade=smoothstep(.012,.067,y);
  float tipFade=1.0-smoothstep(.72,.984,y);
  // At coal height the prongs leave only the inner radius exposed.
  float mouth=.45+.52*smoothstep(.19,.53,y);
  float margin=baseFade*tipFade*(1.0-smoothstep(mouth-.09,mouth,abs(x)));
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
