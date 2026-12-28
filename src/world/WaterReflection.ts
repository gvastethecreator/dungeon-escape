import { FLOOR_UV_SCALE } from "./FloorWear";

// Each connected pool has a box projection of the surrounding masonry.
// Project bright sources separately to keep the reflected flame narrow.
export const reflectionFunctions = /* glsl */ `
uniform sampler2D uFloor,uWall;
uniform vec3 uWake;
uniform vec4 uHand,uLamp,uKey,uEyes;
uniform vec3 uTint,uFlame,uKeyTint;
uniform float uSlime;

vec2 wake(vec3 foot,vec2 p,float t,float noise){
 float age=clamp(t-foot.z,0.,1.);
 vec2 dir=p-foot.xy;
 float delta=length(dir)-age*1.15+noise*.018;
 return dir/(.01+length(dir))*sin(delta*69.)*(1.-smoothstep(0.,.086,abs(delta)))*(1.-age)*.32;
}

float streak(vec4 source,vec2 p,vec2 slope,float spread){
 vec2 eye=cameraPosition.xz;
 vec2 axis=source.xy-eye;
 vec2 dir=axis/max(.001,length(axis));
 vec2 d=p-source.xy;
 float across=dot(d,vec2(-dir.y,dir.x));
 float along=dot(d,dir);
 float w=.041+abs(along)*.024;
 float x=across/w+slope.x*5.8;
 float y=along/spread+slope.y*6.4;
 return source.w/(1.+x*x*3.+y*y*3.+along*along/(spread*spread)*.32);
}`;

export function waterReflection(ice: boolean) {
  return /* glsl */ `
vec2 address=(vTile+vLiquidUv)*${FLOOR_UV_SCALE};
vec2 gaze=p-cameraPosition.xz;
float range=length(gaze);
vec2 dir=gaze/max(.001,range);
vec4 fine=texture2D(map,p.yx*.48-uDrift.yx);
vec2 liquidRipple=${
    ice
      ? "(bed.rg-.5)*.026"
      : `(bed.rg-.5)*.61+(fine.gr-.5)*.28
 +wake(uStep,p,t,fine.r-.5)+wake(uWake,p,t,fine.g-.5)`
  };
vec2 chop=vec2(dot(liquidRipple,vec2(-dir.y,dir.x)),dot(liquidRipple,dir));
float shore=rim+curl+.027*sin(3.*p.x+2.*p.y)+(texture2D(map,p*.31).b-.5)*.082;
float depth=smoothstep(.045,.24,shore);
float line=smoothstep(.036,.122,shore);
float wet=smoothstep(.0,.04,shore+.006)*smoothstep(0.,.038,rim);
vec2 ray=dir+liquidRipple*.55;
vec2 hit=(mix(vRoom.xy,vRoom.zw,step(vec2(0.),ray))-p)/(ray+vec2(.00001));
float dist=min(hit.x,hit.y);
vec2 wallHit=p+ray*dist;
float height=dist*max(.01,uHand.z/max(.03,range)+chop.y*.68);
vec2 wallUv=vec2(hit.x<hit.y?wallHit.y:wallHit.x,height);
vec3 wall=texture2D(uWall,wallUv*vec2(.16,.19)).rgb;
float fresnel=.09+.64*smoothstep(.3,6.,range+chop.y*3.);
float lit=uHand.w/(1.+.26*range*range)+uLamp.w/(1.+dot(p-uLamp.xy,p-uLamp.xy));
vec3 warmth=uFlame;
vec3 light=vec3(.053,.072,.091)+warmth*lit*1.45;
vec3 slab=texture2D(uFloor,address+liquidRipple*.048*line+dir*.032*depth).rgb;
vec3 bottom=slab*light*mix(vec3(.44),uTint,line)*(1.-depth);
vec3 mirror=(wall+.012)*light*fresnel*(1.-.84*smoothstep(2.85,3.8,height));
float flash=smoothstep(.16,.35,chop.y+.055*smoothstep(2.,7.,range));
vec3 surface=mirror+vec3(.022,.033,.041)*flash;
surface+=warmth*(streak(uHand,p,chop,${ice ? ".12" : "1.14"})+streak(uLamp,p,chop,${ice ? ".09" : ".52"}))*2.45;
surface+=uKeyTint*streak(uKey,p,chop,.28)+vec3(1.,.19,.048)*streak(uEyes,p,chop,.19);
${
  ice
    ? `
float vein=texture2D(map,flow+dir*.028).b;
surface+=vec3(.38,.67,.84)*light*(.052+vein*.49+bed.a*.85);
`
    : `
float film=smoothstep(.51,.72,bed.b*.67+fine.b*.33);
surface+=uTint*light*uSlime*(.069+film*(1.-depth*.92)*.39);
`
}
vec3 waterColor=bottom+surface*mix(.19,1.,line);
diffuseColor.a=wet*mix(.63,1.,line);
`;
}

// Reflect the visible shaft through the floor. Find the closest point
// between the reflected sightline and the inclined shaft, then resolve
// the same slots as RoomAir at that height. Ripples break up each slot.
const mirror = /* glsl */ `
  float peak = max(max(light.r,light.g),light.b);
  float glint = smoothstep(0.035,0.32,peak)*facet;
  vec3 base = light*mix(1.0,0.39+glint*1.37,polish);
  vec4 grate = ports[0];
  if(grate.z<=0.0 || polish<=0.0){return base;}
  vec2 incline = vec2(0.166,0.048);
  vec2 path = (p-eye.xz)/max(0.1,eye.y)+incline;
  vec2 offset = p-grate.xy-incline*4.4;
  float h = clamp(-dot(offset,path)/max(0.001,dot(path,path)),0.0,4.4);
  vec2 point = (offset+path*h)/(grate.z*(1.0+0.183*(4.4-h)))+ripple*0.73;
  vec2 axis = vec2(cos(grate.w),-sin(grate.w));
  float across = dot(point,axis);
  float envelope = 1.0-smoothstep(0.56,0.98,length(point));
  float bars = smoothstep(0.16,0.36,abs(fract(across*2.18+0.5)-0.5));
  float sheen = polish*polish*envelope*(0.11+0.89*facet)*smoothstep(0.0,0.45,h);
  return base*(1.0-0.71*sheen)+ports[1].rgb*(0.23*bars*sheen);
`;

export const shaftGLSL = `
vec3 shaftReflection(vec3 light,vec2 p,vec3 eye,mat4 ports,vec2 ripple,float polish,float facet){
  ${mirror}
}`;
export const shaftWGSL = `
fn shaftReflection(light:vec3f,p:vec2f,eye:vec3f,ports:mat4x4f,ripple:vec2f,polish:f32,facet:f32)->vec3f{
  ${mirror.replace(/\b(?:float|vec[234]) (\w+) =/g, "let $1 =").replaceAll("vec2(", "vec2f(")}
}`;
