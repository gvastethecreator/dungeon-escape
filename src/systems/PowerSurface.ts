// Both backends shade the same visible surface, including the view model.
// Use explicit texel reads so branches can skip all work between events.
const surface = /* glsl */ `
  float ice = clock.x;
  float fire = clock.y;
  float look = clock.z;
  float motion = clock.w;
  if (ice < 0.0 && fire < 0.0 && relic.w <= 0.0) {return source;}
  vec3 c = source;
  vec2 p = coord - vec2(0.5);
  vec2 q = p * vec2(eye.w, 1.0);
  float radius = length(q);
  float depth = readDepth(zMap, coord);
  vec4 projected = inverseVP * vec4(p * vec2(2.0,Y_SIGN), depth * Z_SCALE + Z_BIAS, 1.0);
  vec3 world = projected.xyz / max(projected.w,0.0001);
  vec3 ray = world - eye.xyz;
  float dist = length(ray);
  float l = dot(source,vec3(0.3,0.59,0.11));
  float relief = min(1.0,0.18 + 4.8 * l);
  vec2 stone = world.xz + vec2(0.65,-0.82)*world.y;
  vec4 n = readTile(grain,stone * 0.21);
  vec4 small = readTile(grain,stone * 0.57 + vec2(0.17,0.34));
  float fiber = n.x * 0.65 + small.x * 0.35;
  float d = distance(world,relic.xyz);
  if(relic.w > 0.0) {
    float light = relic.w / (0.24 + d*d*2.3);
    vec3 tint = vec3(0.13,0.78,1.0);
    if(look == 2.0){tint=vec3(0.53,0.3,1.0);}
    if(look == 3.0){tint=vec3(1.0,0.77,0.33);}
    c += light*tint*(0.1+relief+n.y*0.8);
  }
  if(ice >= 0.0){
    float wake = smoothstep(0.0,0.12,ice);
    float thaw = smoothstep(10.0,10.48,ice);
    float warning = smoothstep(7.9,9.96,ice);
    float beat = pow(0.5+0.5*cos(ice*9.42),4.0)*warning*(0.2+0.8*motion);
    float hit = wake*(1.0-smoothstep(0.12,0.54,ice));
    float snap = smoothstep(9.96,10.04,ice)*(1.0-smoothstep(10.04,10.35,ice));
    float impulse = (hit+snap)*(0.22+0.78*motion);
    if(look == 1.0){
      float flood = ice*19.0 - min(d,16.0) + (fiber-0.5)*6.0;
      float drift = readTile(grain,stone*0.078).r;
      float coat = smoothstep(-0.3,0.9,flood)*(1.0-smoothstep(0.0,0.64,thaw+(fiber-0.55)*2.0));
      float front = exp(-abs(flood)*1.6)*wake;
      float glint = pow(max(0.0,cos(d*1.7+world.y*2.8-ice*2.55+n.z*1.3)),7.0)*(0.25+0.75*motion);
      float vein = n.y*(0.4+small.x)+small.y*0.26;
      float rim = abs(n.y-readTile(grain,stone*0.21+vec2(0.004)).y);
      float dust = smoothstep(0.49,0.71,fiber+small.w*0.07);
      vec3 bend = readScene(beauty,coord+(n.zw-vec2(0.5))*0.012*motion);
      vec3 shell = mix(c,bend,0.29)*vec3(0.52,1.38,1.87);
      shell += vec3(0.032,0.115,0.2)*(dust+n.z*0.21+glint*0.68)*relief;
      shell += vec3(0.38,0.83,1.0)*(rim*0.24+vein*(0.065+glint*0.49+beat*0.32+snap*0.47))*relief;
      shell += vec3(0.012,0.043,0.073)*smoothstep(2.5,13.0,dist)*(0.7+glint*0.3);
      c = mix(c,shell,coat*(0.26+0.74*smoothstep(0.32,0.57,drift+0.1*(n.z-0.5))));
      c += vec3(0.25,0.8,1.0)*(front*0.52+impulse*0.1)*relief;
    }else if(look == 2.0){
      vec3 ink = vec3(0.013,0.014,0.044)+l*vec3(0.58,0.64,1.2);
      ink += vec3(0.09,0.24,0.33)*smoothstep(0.09,0.19,l);
      ink += vec3(0.13,0.32,0.49)*smoothstep(0.17,0.33,l);
      float gleam = (1.0-smoothstep(0.0,0.56,abs(fract(ice*0.5)*10.0-dist)))*motion;
      ink += vec3(0.04,0.24,0.38)*gleam*smoothstep(0.018,0.095,l)*(0.6+beat);
      c = mix(c,ink,wake*(1.0-thaw)*0.8);
      c += vec3(0.22,0.33,0.7)*(impulse+beat*0.23)*relief;
    }else{
      float t = ice - 10.0*step(10.0,ice);
      float wave = exp(-abs(radius-1.65*t)*20.0)*motion;
      float speed = ice*2.35 + warning*ice*0.67;
      float phase = fract(speed*0.18);
      float scan = exp(-abs(phase*19.0-dist)*1.45)*(0.2+motion*0.8);
      float farMask = smoothstep(3.0,13.0,dist);
      float deltaZ = abs(readDepth(zMap,coord+vec2(0.0025,0.0035))-depth);
      float edge = smoothstep(0.00014,0.0013,deltaZ);
      float etching = length(readScene(beauty,coord+vec2(0.002,0.002))-c);
      edge = max(edge,smoothstep(0.13,0.39,etching)*0.66);
      vec2 shift = p*(wave*0.19+0.035*impulse+0.012*farMask+0.021*beat)*motion;
      vec3 nearTap = readScene(beauty,coord-shift);
      vec3 farTap = readScene(beauty,coord+shift);
      float light = dot(c+nearTap+farTap,vec3(0.1,0.197,0.036));
      vec3 silver = vec3(0.005,0.004,0.009)+vec3(0.55,0.78,0.79)*pow(max(light*3.0,0.0),1.36)*0.52;
      silver += vec3(0.87,0.45,0.09)*(0.38+scan+beat)*edge;
      silver += vec3(0.26,0.21,0.11)*scan*relief + vec3(0.018,0.026,0.029)*farMask;
      silver += vec3(0.72,0.32,0.034)*smoothstep(0.091,0.26,light)*(0.47+scan);
      silver += vec3(nearTap.r,0.0,farTap.b)*(wave*2.4+0.24);
      c = mix(c,silver,wake*(1.0-thaw));
      c += vec3(1.0,0.84,0.49)*(wave*0.42+impulse*0.07)*relief;
    }
  }
  if(fire >= 0.0){
    float flare = smoothstep(0.08,0.18,fire)*(1.0-smoothstep(0.17,0.47,fire));
    float fade = 1.0-smoothstep(0.34,1.6,fire);
    float dark = 1.0-smoothstep(0.08,0.16,fire);
    float energy = 0.35+0.65*motion;
    c *= 1.0-0.85*dark*energy;
    if(look==1.0){
      vec3 offset = world-pyre;
      float reach = length(offset.xz);
      float r = max(0.0,fire-0.1)*7.6;
      float tail = 1.0-smoothstep(1.1,2.6,fire);
      float burn = smoothstep(-0.3,0.55,r-reach+fiber*1.6-0.8)*tail*smoothstep(0.1,0.19,fire);
      float wave = exp(-abs(r-reach+2.2*fiber-1.0)*0.9)*fade;
      float heat = (flare*0.59+wave*1.12)*energy*smoothstep(0.09,0.18,fire);
      float charred = burn*(1.0-smoothstep(0.15,1.5,abs(offset.y)));
      c *= 1.0-charred*(0.38+fiber*0.62);
      c += vec3(1.0,0.16,0.012)*relief*(heat+charred*n.y*(0.15+fade*2.25)*(0.32+1.2*smoothstep(0.42,0.66,small.r)));
      c += vec3(1.0,0.57,0.09)*charred*small.y*wave*0.97;
      // Intersect a rising front with the view ray. Stone in front clips it.
      vec2 dir = normalize(ray.xz+vec2(0.00001));
      vec2 origin = eye.xz-pyre.xz;
      float along = dot(origin,dir);
      float disc = along*along-dot(origin,origin)+r*r;
      float crossing = sqrt(max(0.0,disc))-along;
      float path = max(0.001,length(ray.xz));
      vec3 plume = eye.xyz + ray*(crossing/path) - pyre;
      // Project onto the circumference so tongues keep their width at oblique angles.
      vec2 flow = vec2(ANGLE(dir.x,dir.y)*r,plume.y-fire*2.85);
      vec4 smoke = readTile(grain,flow*vec2(0.24,0.13));
      vec4 lick = readTile(grain,flow*vec2(0.58,0.24)+vec2(smoke.r*0.38,fire*-0.45));
      float fuel = smoke.x*0.59+lick.x*0.41;
      float fireline = fuel*5.95-2.25-max(0.0,plume.y);
      float visible = step(0.0,disc)*step(0.0,crossing)*smoothstep(-0.15,0.42,path-crossing)*fade*smoothstep(0.12,0.24,fire);
      visible *= energy;
      float flame = smoothstep(-0.17,0.49,fireline)*visible;
      float vapor = smoothstep(-1.68,0.32,fireline)*visible;
      c = mix(c,readScene(beauty,coord+0.035*(lick.xy-vec2(0.5,0.1))*motion),vapor*0.29);
      c += vec3(0.105,0.019,0.008)*vapor+vec3(1.7,0.16,0.008)*flame;
      c += vec3(1.65,0.77,0.13)*smoothstep(0.26,0.91,fireline)*visible;
      float ash = smoothstep(0.59,0.71,smoke.x)*(1.0-flame)*visible*smoothstep(0.0,1.2,plume.y);
      c = mix(c,vec3(0.13,0.074,0.056)*smoke.w,ash*0.49);
      c += vec3(1.8,0.5,0.035)*ash*step(0.79,lick.w);
    }else if(look==2.0){
      float halo = exp(-radius*4.2);
      c += vec3(1.0,0.21,0.022)*(halo+0.28)*(flare*1.7*energy+fade*0.66)*(0.1+relief)*(0.78+0.37*fiber);
    }else{
      float ring = exp(-abs(radius-(fire-0.1)*1.45)*24.0)*smoothstep(0.05,0.14,fire);
      ring *= motion;
      float lens = (ring*0.22+flare*0.085+fade*0.022)*motion;
      vec2 shift = p*lens + vec2(sin(p.y*73.0-fire*23.0),cos(p.x*87.0+fire*17.0))*lens*0.035;
      vec3 plus = readScene(beauty,coord+shift);
      vec3 minus = readScene(beauty,coord-shift);
      vec3 split = vec3(plus.r,c.g,minus.b);
      float corona = exp(-radius*3.2)+exp(-abs(q.y)*72.0)*0.38;
      float reverse = 1.0-smoothstep(0.005,0.074,l);
      float shade = smoothstep(0.003,0.025,c.r-c.b);
      c = mix(c,split,fade*0.82*(1.0-dark));
      c += vec3(1.0,0.185,0.03)*(ring*relief*1.35+corona*fade*0.12*(1.0-dark));
      c += vec3(1.0,0.62,0.24)*flare*energy*(reverse*corona*1.4+ring)*(1.0-shade);
      c *= 1.0-fade*smoothstep(0.42,1.0,radius)*0.86;
    }
  }
  return c;
`;

export const powerGLSL = /* glsl */ `
  uniform sampler2D uDepth;
  uniform sampler2D uTile;
  uniform vec4 uClock, uRelic, uEye;
  uniform vec3 uPyre;
  uniform mat4 uInverseVP;
  vec4 readTile(sampler2D tex,vec2 p){return texture2D(tex,fract(p));}
  float readDepth(sampler2D tex,vec2 p){return texture2D(tex,p).r;}
  vec3 readScene(sampler2D tex,vec2 p){return texture2D(tex,p).rgb;}
  vec3 powers(vec3 source, vec2 coord, sampler2D beauty, sampler2D zMap, sampler2D grain,
    vec4 clock, vec4 relic, vec4 eye, vec3 pyre, mat4 inverseVP) {
    ${surface.replace("ANGLE", "atan").replace("Y_SIGN", "2.0").replace("Z_SCALE", "2.0").replace("Z_BIAS", "-1.0")}
  }
`;

// Only local declarations and vector constructors differ in the arithmetic above.
// WebGPU's texture origin is at the top and NDC depth already runs from 0 to 1.
export const powerWGSL = /* wgsl */ `
  fn powers(source: vec3f, coord: vec2f, beauty: texture_2d<f32>, zMap: texture_depth_2d,
    grain: texture_2d<f32>, clock: vec4f, relic: vec4f, eye: vec4f, pyre: vec3f, inverseVP: mat4x4f) -> vec3f {
    ${surface
      .replace("ANGLE", "atan2")
      .replace("Y_SIGN", "-2.0")
      .replace("Z_SCALE", "1.0")
      .replace("Z_BIAS", "0.0")
      .replace(/\b(?:float|vec[234]) (\w+) =/g, "var $1 =")
      .replace(/\b(vec[234])\(/g, "$1f(")}
  }
  fn readTile(tex: texture_2d<f32>, p:vec2f) -> vec4f {
    return textureLoad(tex,vec2i(fract(p)*256.0),0);
  }
  fn readDepth(tex: texture_depth_2d,p:vec2f) -> f32 {
    return textureLoad(tex,vec2i(clamp(p,vec2f(0.0),vec2f(0.99999))*vec2f(textureDimensions(tex))),0);
  }
  fn readScene(tex: texture_2d<f32>,p:vec2f) -> vec3f {
    return textureLoad(tex,vec2i(clamp(p,vec2f(0.0),vec2f(0.99999))*vec2f(textureDimensions(tex))),0).rgb;
  }
`;
