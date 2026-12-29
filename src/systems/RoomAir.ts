// Integrate the projected aperture along each camera ray, clipped at the
// opaque receiver. The same coordinates give a sharper pool on the floor.
const trace = /* glsl */ `
  vec3 eyePos = rays[3].xyz;
  vec3 ray = (rays * vec4(uv*2.0-1.0,1.0,0.0)).xyz;
  vec3 endPoint = eyePos + depth * ray;
  vec4 grate = ports[0];
  vec4 sky = ports[1];
  vec4 door = ports[2];
  vec4 glow = ports[3];
  float heat = smoothstep(0.018,0.42,air.r-air.b);
  vec3 light = air*(0.115+0.121*heat)*visibility;
  if(lamp.w>0.0){
    // Reconstruct the actual emitter in the same world space as the
    // receiver. Avoid marching depth towards a point on the screen:
    // each tap would project a sharp copy of the holder onto the wall.
    vec3 fire = eyePos + (rays * vec4(lamp.xy*2.0-1.0,1.0,0.0)).xyz * lamp.z;
    vec3 rel = endPoint-fire;
    float ripple = sin(rel.x*3.2+rel.z*4.1+sin(rel.y*5.1+sky.w*1.4));
    float decay = dot(rel,rel)*(1.0+0.13*ripple);
    float pool = (1.0-smoothstep(0.45,3.7,decay))/(1.0+1.35*decay);
    float shade = 0.0;
    if(mount.w>0.0){
      vec2 arm = fire.xz-mount.xz;
      vec2 face = arm/max(length(arm),0.001);
      vec2 offset = endPoint.xz-mount.xz;
      float wall = 1.0-smoothstep(0.04,0.16,abs(dot(offset,face)));
      float side = dot(offset,vec2(face.y,-face.x));
      float drop = mount.y-endPoint.y;
      float width = 0.14+0.18*max(drop,0.0);
      float shadow = side*side/(width*width)+drop*drop*2.1;
      shade = wall*(1.0-smoothstep(0.02,1.6,shadow))*smoothstep(0.06,0.32,-rel.y);
    }
    light *= 1.0-0.58*lamp.w*shade;
    light += air*(lamp.w*pool*(0.07+0.13*heat)*(1.0-0.9*shade));
  }
  if(glow.w>0.0 && heat>0.0 && lamp.z>0.0){
    // Low openings in Molten have no ceiling grate. Anchor the updraft
    // to the illuminated air above the lava instead.
    vec3 hot = eyePos + ray*lamp.z;
    float plume = sin(6.1*hot.x+4.5*hot.z+sin(hot.y*5.0-sky.w));
    float smoke = sin(9.0*hot.y-1.72*sky.w+plume*2.4);
    // RoomLife emits the individual cinders in world space. Projecting a
    // second layer at lamp depth made them line up and slide with the camera.
    float haze = smoothstep(-0.2,0.5,depth-lamp.z);
    light+=heat*air*(0.022+0.02*smoke)*haze;
  }
  float contact = 0.0;
  vec3 handGlow = vec3(0.0);
  if(flame.w>0.0){
    vec2 d=vec2(length(rays[0].xyz),length(rays[1].xyz))*(uv*2.0-1.0)-flame.xy/flame.z;
    // Trace the short segment from the receiver towards the actual hand
    // light. Reject the viewmodel and soften both ends of a depth crossing.
    if(depth>0.65 && depth<7.0){
      vec2 toLight = -0.5*d/vec2(length(rays[0].xyz),length(rays[1].xyz));
      for(int i=0;i<6;i++){
        float t = (float(i)+0.5)*0.105/max(1.0,depth-flame.z);
        float sampleZ = mix(depth,flame.z,t);
        vec2 tap = uv+toLight*(t*flame.z/sampleZ);
        float hit = textureLod(zMap,tap,0.0).x;
        float gap = sampleZ-clip.x*clip.y/mix(clip.y,clip.x,hit);
        float block = smoothstep(0.022,0.10,gap)*(1.0-smoothstep(0.38,0.85,gap));
        contact += block*(0.42-0.05*float(i));
      }
      contact = smoothstep(0.0,1.0,contact)*smoothstep(0.65,1.1,depth)*(1.0-smoothstep(4.0,7.0,depth));
    }
    float r=dot(d,d);
    handGlow=tint*(0.058*flame.w*(1.0-smoothstep(0.0,0.125,r))/(1.0+48.0*r));
  }
  float stone = 0.16+0.84*smoothstep(0.0,0.045,value);
  float floorMask = 1.0-smoothstep(0.025,0.085,abs(endPoint.y));
  if(grate.z<0.0){
    // Condensation above a hot floor vent. Intersect the closest part of
    // the column, softening the depth boundary as the player crosses it.
    vec2 vent = grate.xy-eyePos.xz;
    float along = dot(vent,ray.xz)/max(dot(ray.xz,ray.xz),0.001);
    float rise = eyePos.y+along*ray.y;
    if(along>0.0 && along<depth+0.4 && rise>0.0 && rise<2.4){
      vec2 side = vec2(cos(grate.w),-sin(grate.w));
      float offset = dot(ray.xz*along-vent,side);
      float curl = 0.15*rise*sin(4.1*rise-1.68*sky.w+offset*3.0);
      vec2 drift = ray.xz*along-vent+side*curl;
      float vapor = 1.0-smoothstep(0.0,0.61+rise*0.27,length(drift));
      float roll = sin(7.0*rise-2.6*sky.w+offset*4.0+curl*8.0);
      float jet = 0.5+0.5*sin(1.32*sky.w+grate.y);
      float mask = smoothstep(0.0,0.15,rise)*(1.0-smoothstep(0.38,2.4,rise));
      mask *= smoothstep(0.0,1.1,along)*smoothstep(-0.4,0.38,depth-along);
      light+=vec3(1.0,0.73,0.55)*sky.r*(0.006+0.034*jet)*(0.7+0.3*roll)*mask*vapor;
    }
  }
  if(grate.z>0.0){
    vec2 incline = vec2(0.166,0.048);
    vec2 root = eyePos.xz-grate.xy-incline*(4.4-eyePos.y);
    vec2 travel = ray.xz+incline*ray.y;
    float speed = max(dot(travel,travel),0.001);
    float mid = -dot(root,travel)/speed;
    float width = grate.z*2.15;
    float farT = min(depth,mid+width*inversesqrt(speed));
    float nearT = max(0.0,mid-width*inversesqrt(speed));
    vec2 center = root+mid*travel;
    if(farT>nearT && dot(center,center)<width*width){
      vec2 axis = vec2(cos(grate.w),-sin(grate.w));
      float stepT = (farT-nearT)/7.0;
      float haze = 0.0;
      float patchLight = 0.0;
      for(int i=0;i<8;i++){
        float k = float(i);
        float t = mix(nearT+(k+0.5)*stepT,depth,step(6.5,k));
        float drop = 4.4-eyePos.y-ray.y*t;
        vec2 point = (root+t*travel)/(grate.z*(1.0+0.183*drop));
        vec2 plane = vec2(dot(point,axis),dot(point,vec2(-axis.y,axis.x)));
        // Keep the shadow sharp on the receiver. Scattering widens the
        // penumbra between adjacent slats as light leaves the opening.
        float edge = 1.0-smoothstep(0.42,1.0,max(abs(plane.x),abs(plane.y)));
        float bars = smoothstep(0.11,0.29,abs(fract(plane.x*2.18+0.5)-0.5))*smoothstep(0.035,0.16,abs(plane.y));
        if(i==7){
          patchLight = edge*(0.07+bars)*floorMask;
        }else{
          float drift = sin(5.7*plane.x+3.4*plane.y+sky.w*0.44+drop*2.3);
          float scatter = mix(bars,0.38,smoothstep(0.1,5.2,drop)*0.78);
          float feather = smoothstep(0.0,0.34,depth-t)*smoothstep(0.56,1.8,t);
          haze += edge*scatter*feather*(1.0+0.19*drift)*smoothstep(0.0,0.18,drop)
            *(1.0-smoothstep(3.2,4.48,drop))/(1.0+0.42*max(drop,0.0));
        }
      }
      float view = smoothstep(0.12,0.82,sqrt(speed)/length(ray));
      float range = 1.0-smoothstep(6.0,16.0,mid*length(ray));
      // A wide opening admits more rays, but should still reveal
      // objects inside it. Limit the integrated thickness smoothly.
      float thickness = haze*stepT*length(ray);
      light += sky.rgb*(0.197*stone*patchLight+0.115*view*range*thickness/(1.0+0.82*thickness))*visibility;
    }
  }
  if(glow.x>0.0){
    vec2 side = vec2(-door.w,door.z);
    vec2 rel = eyePos.xz-door.xy;
    float along = dot(rel,door.zw);
    float slope = dot(ray.xz,door.zw);
    float middle = dot(door.zw*1.4-rel,ray.xz)/max(dot(ray.xz,ray.xz),0.001);
    float span = 2.4/max(length(ray),0.1);
    float startT = max(0.0,middle-span);
    float stride = (min(depth,middle+span)-startT)/6.0;
    if(stride>0.0){
      float beam = 0.0;
      for(int i=0;i<7;i++){
        float k = float(i);
        float t = mix(startT+(k+0.5)*stride,depth,step(5.5,k));
        float z = along+t*slope;
        float x = abs(dot(rel+t*ray.xz,side));
        float h = eyePos.y+ray.y*t;
        float aperture = smoothstep(-0.34,0.22,z)*(1.0-smoothstep(0.24,3.6,z))*(1.0-smoothstep(0.49+0.09*z,0.84+0.25*z,x));
        if(i==6){light+=glow.rgb*(0.135*stone*floorMask*aperture);}
        else{beam+=aperture*(1.0-smoothstep(0.15,2.5,h+z*0.45));}
      }
      light+=glow.rgb*(0.015*beam*stride*length(ray));
    }
  }
  // The two cells between the grille and the approach are always clear.
  // Integrate the fan only there, stopping at the nearest opaque receiver.
  if(gate.w>0.0){
    vec2 forwardGate = vec2(sin(gate.z),cos(gate.z));
    vec2 sideGate = vec2(forwardGate.y,-forwardGate.x);
    vec2 rel = eyePos.xz-gate.xy;
    float along = dot(rel,forwardGate);
    float slope = dot(ray.xz,forwardGate);
    float mid = dot(forwardGate*1.5-rel,ray.xz)/max(dot(ray.xz,ray.xz),0.001);
    float span = 1.95/max(length(ray.xz),0.01);
    float startT = max(0.0,mid-span);
    float stride = (min(depth,mid+span)-startT)*0.2;
    if(stride>0.0){
      float beam = 0.0;
      for(int i=0;i<6;i++){
        float k = float(i);
        float t = mix(startT+(k+0.5)*stride,depth,step(4.5,k));
        float z = along+t*slope;
        float x = abs(dot(rel+t*ray.xz,sideGate));
        float h = eyePos.y+ray.y*t;
        float band = 1.0-smoothstep(0.38,1.19,x);
        float fan = smoothstep(0.0,0.28,z)*(1.0-smoothstep(0.36,0.4+3.14*gate.w,z))*band;
        if(i==5){light+=gateTint*(0.18*gate.w*stone*floorMask*fan);}
        else{
          float crown = h+0.43*z+0.52*x*x-3.14*gate.w;
          beam+=fan*(1.0-smoothstep(-0.92,0.0,crown))*smoothstep(-0.03,0.34,h);
        }
      }
      light+=gateTint*(0.048*gate.w*beam*stride*length(ray));
    }
  } else if(gate.w<0.0){
    // Stop at the receiver. Nearby posts and creatures cut into the bank.
    vec3 delta = vec3(gate.x,1.1,gate.y)-eyePos;
    float along = dot(delta,ray)/dot(ray,ray);
    vec3 offset = delta - ray*clamp(along,0.0,depth);
    float radius = dot(offset.xz,offset.xz)*0.13 + offset.y*offset.y*0.31;
    float behind = smoothstep(-1.3,0.7,(depth-along)*length(ray));
    // Let moving ash pick up the firelight on the approach. Anchor
    // the noise to the gate plane so it stays put when the player turns.
    float veil = 0.018;
    if(glow.w>0.5){
      vec2 face = vec2(dot(offset.xz,vec2(cos(gate.z),-sin(gate.z))),offset.y);
      float smoke = mist(grain,face*vec2(0.125,0.21)+flow.x*vec2(0.012,0.034));
      veil += 0.065*smoothstep(0.24,0.76,smoke);
    }
    light += gateTint*(-gate.w*(veil+0.11*behind)*exp(-radius*0.74)*smoothstep(0.0,0.08,fog.w));
  }
  // Integrate only the air between the eye and the nearest opaque surface.
  // Depth is axial, so take the ray length into account at wide fields of view.
  // The last samples lie closer together to resolve the shallow layer at the feet.
  float reach = max(length(ray),0.001);
  float clearRadius = 0.78 + 0.68 * flow.y;
  float path = max(0.0,min(depth * reach,16.5) - clearRadius);
  vec2 wind = vec2(0.043,-0.028)*flow.x;
  float column = 0.0;
  float wisps = 0.0;
  for(int i=0;i<4;i++){
    float f = (float(i)+0.5)*0.25;
    float along = clearRadius + path*f*(1.6-0.6*f);
    vec3 p = eyePos + ray*(along/reach);
    vec2 curl = vec2(0.47,-0.31)*sin(dot(p.xz,vec2(0.82,1.13))+p.y*2.1+flow.x*0.16);
    // Tilt each layer through the noise field so wisps shear at different
    // heights. Leave clear pockets between banks even on long sight lines.
    float cloud = mist(grain,(p.xz+wind*(0.74+0.39*p.y)+curl+vec2(0.6,-0.8)*p.y)*0.079);
    float strand = smoothstep(0.34,0.69,cloud);
    float bank = 1.0-smoothstep(0.05,1.07,p.y+1.65*(0.5-cloud));
    float airDensity = (0.045+0.46*strand)*exp(-0.62*max(p.y,0.0));
    float lowDensity = bank*(0.08+2.95*strand);
    // Only low banks in the gap between the near and far jambs can
    // catch the local light. The integral stops at the opaque receiver.
    float layer = 1.0-smoothstep(0.1,3.45,p.y);
    wisps += layer*(0.25+strand)*smoothstep(3.5,8.0,along)*(1.0-smoothstep(10.0,15.0,along));
    column += (airDensity+lowDensity)*(1.6-1.2*f);
  }
  float extinction = 1.0-exp(-fog.w*path*column*0.25);
  float opacity = 0.28*extinction;
  // Fade the room by radial distance, including the corners of wide views.
  // Each flame marks its coverage in target alpha. Its background depth
  // belongs to the wall, so keep the hand glow outside the extinction term.
  float range = depth*reach;
  // Attenuate from the first metre. Mist hugging the floor takes out
  // contrast sooner than air at eye height, where the next arch remains.
  float travel = max(0.0,range-0.75);
  float haze = 0.032+0.012*column;
  float horizon = exp(-travel*haze)*(1.0-smoothstep(5.0,16.5,range));
  float flameMask = smoothstep(0.0,0.52,-coverage);
  float visible = smoothstep(.42,1.1,depth)*(1.0-smoothstep(.38,1.34,peak));
  float fire = clamp(flame.w,0.0,1.0)*(1.0-smoothstep(3.5,8.9,range));
  // Reserve the full response for the burning torch and small emitters.
  float source = smoothstep(0.16,0.82,value);
  float sight = mix(0.36,1.0,max(fire,source));
  sight = mix(1.0,sight,smoothstep(0.32,0.82,range));
  // Catch only the near side of a depth break. A flat wall, regardless of
  // its distance, receives no extra light. The footprint shrinks with depth.
  float rim = 0.0;
  if(range>0.55 && range<13.0 && fire<1.0){
    vec2 span = vec2(0.013)/vec2(length(rays[0].xyz),length(rays[1].xyz))/max(1.0,depth);
    for(int i=0;i<4;i++){
      float side = float(i)-2.0*step(1.5,float(i));
      vec2 axis = vec2(1.0-side,side);
      vec2 tap = clamp(uv+span*axis*(1.0-2.0*step(1.5,float(i))),vec2(0.0),vec2(0.99999));
      float hit = textureLod(zMap,tap,0.0).x;
      float gap = clip.x*clip.y/mix(clip.y,clip.x,hit)-depth;
      rim = max(rim,smoothstep(0.12,0.66,gap));
    }
    rim *= smoothstep(0.55,1.1,range)*(1.0-smoothstep(6.0,13.0,range));
  }
  // Compress the falloff of weak pools in the middle distance. Scale
  // existing radiance so unlit surfaces still converge to true black.
  float middle = smoothstep(3.8,8.8,range);
  sight += middle*0.013/(0.006+value);
  // Inferno's dark albedo loses the approaching silhouette before the fog wall.
  // Recover existing light only on the approach, leaving the hands and horizon alone.
  if(glow.w<0.0){
    float approach = smoothstep(1.8,4.9,range)*(1.0-smoothstep(8.5,12.5,range));
    sight += approach*(1.0-fire)*0.064/(0.007+value);
  }
  float occlusion = 1.0-0.79*contact*fire;
  // Roll off the combined key light and torch before the display curve.
  // Keep one gain across RGB so the metal retains its colour.
  float shoulder = fire*smoothstep(0.12,0.52,range)*smoothstep(0.0,0.9,coverage);
  float gain = 1.0/(1.0+1.48*shoulder*max(0.0,value-0.09));
  float transmission = mix(horizon*sight*occlusion*gain,1.0,flameMask);
  light += air*(0.34*visibility)*opacity;
  light *= mix(0.39,1.0,max(fire,middle));
  // A pool can catch the mist at ankle height, even when the far wall is
  // dark. Keep it on the lit patch and let it die with the floor beneath.
  float low = 1.0-smoothstep(0.08,1.65,endPoint.y);
  float incident = smoothstep(0.0,0.0025,value+dot(air,vec3(0.16)));
  float bankLight = low*middle*incident*(0.34+0.66*extinction);
  vec3 bounce = fog.rgb/max(0.09,max(fog.r,max(fog.g,fog.b)));
  light += mix(vec3(1.0),bounce,0.48)*(0.026*bankLight);
  light += vec3(0.82,0.9,1.0)*(0.009*rim*(1.0-fire));
  // The integrated light in front of an opening belongs to the air.
  // A wall behind the black horizon must neither erase nor brighten it.
  float energy = max(air.r,max(air.g,air.b));
  vec3 scattered = mix(air,vec3(energy),0.32)/(0.08+energy);
  scattered *= 0.03*min(wisps,1.0)*smoothstep(0.0,0.09,fog.w);
  return vec4((light*horizon*occlusion+handGlow)*visible+scattered,1.0-transmission*(1.0-opacity*visible));
`;

export const roomAirGLSL = `
vec4 apertures(vec2 uv,float depth,float visibility,mat4 rays,mat4 ports,vec4 flame,vec3 tint,vec3 air,vec4 lamp,vec4 mount,float value,float peak,float coverage,vec4 gate,vec3 gateTint,vec4 fog,vec2 flow,sampler2D grain,sampler2D zMap,vec2 clip){
  ${trace}
}`;
export const roomAirWGSL = `
fn apertures(uv:vec2f,depth:f32,visibility:f32,rays:mat4x4f,ports:mat4x4f,flame:vec4f,tint:vec3f,air:vec3f,lamp:vec4f,mount:vec4f,value:f32,peak:f32,coverage:f32,gate:vec4f,gateTint:vec3f,fog:vec4f,flow:vec2f,grain:texture_2d<f32>,zMap:texture_depth_2d,clip:vec2f)->vec4f{
  ${trace
    .replaceAll("int i=0", "var i=0")
    .replaceAll("float(i)", "f32(i)")
    .replaceAll(
      "textureLod(zMap,tap,0.0).x",
      "textureLoad(zMap,vec2i(vec2f(tap.x,1.0-tap.y)*vec2f(textureDimensions(zMap))),0)",
    )
    .replaceAll("inversesqrt", "inverseSqrt")
    .replace(/\b(?:float|vec[234]) (\w+)\s*=/g, "var $1 =")
    .replace(/\b(vec[234])\(/g, "$1f(")}
}`;
