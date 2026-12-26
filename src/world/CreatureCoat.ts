import { fireGLSL, fireWGSL } from "../systems/OrganicFire";
// Work in atlas pixels. Alpha stays on the original sprite, including the
// holes between legs. A negative heat value is the charred stage of a pulse.
const body = `
  vec3 light = emission;
  if (coat.x>0.0 || abs(coat.z)>0.0) {
    vec2 p = floor(pixel);
    float grit = fract(sin(dot(p,vec2(41.3,67.1)))*1543.23);
    float ridge = abs(fract((p.x+0.39*p.y+3.0*sin(p.y*0.32)+grit*1.7)*0.071)-.5);
    float vein = 1.0-smoothstep(0.014,0.083,ridge);
    float luma = dot(rgb,vec3(0.299,0.587,0.114));
    if(coat.x>0.0){
      float cover = smoothstep(-.03,0.05,coat.x*1.25-1.08+p.y/160.0-.13*grit);
      float facets = 0.008+0.022*grit+1.13*min(0.71,luma)+0.042*vein;
      vec2 cell=floor(p*.2);
      float chip=fract(sin(dot(cell,vec2(13.24,39.18)))*174.7);
      float fault=p.x-71.0+.34*(p.y-88.0)+6.7*sin(p.y*.093)+2.7*chip+3.1*luma;
      float spur=p.y-92.0-.52*(p.x-74.0)+5.7*sin(.17*p.x)+3.0*chip;
      float fissure=1.0-smoothstep(.21,1.58,min(abs(fault),abs(spur)+3.0*step(p.x,74.0)));
      float split=1.0-smoothstep(.27,1.38,abs(p.x-103.0-.5*(p.y-94.0)+4.0*sin(p.y*.21)+2.4*chip));
      vec3 shell=vec3(.17,.62,1.0)*facets+vec3(.46,.85,.95)*coat.y*(fissure*.63+split*.43*step(91.0,p.y));
      vec2 bubble=fract(p/19.0)-vec2(.5);
      float bead=length(bubble)*19.0;
      float pocket=step(.57,fract(sin(dot(floor(p/19.0),vec2(8.63,12.32)))*86.2));
      shell*=1.0-.79*pocket*step(bead,1.83);
      shell+=vec3(.29,.73,.9)*pocket*step(bead,2.66)*step(1.67,bead)*step(.0,bubble.y);
      shell*=1.0-step(abs(fault+2.1),1.32)*.99*coat.y;
      light = mix(light,shell+0.075*emission,cover);
    }
    if(coat.y>=2.0){
      float t=coat.y-2.0;
      vec2 at=vec2(pixel.x,160.0-pixel.y);
      vec4 burn=organicFire(at,at,vec2(1.0),vec2(45.0,172.0),vec3(1.48,.21,.017),vec2(.42,.0),1.02+.19*luma,t,1.0);
      light*=1.0-.66*burn.w;
      light+=burn.rgb*max(.0,coat.z)*(1.32+.91*luma);
      light+=vec3(.72,.116,.014)*max(.0,coat.z)*luma;
    }else if(coat.z>0.0){
      float rim = smoothstep(0.11,0.58,luma)+.4*vein+.54*grit;
      light += vec3(1.24,0.235,0.018)*coat.z*rim*(0.12+1.65*pow(p.y/160.0,2.0));
    }
    if(coat.z<0.0 && coat.y<2.0){
      light = mix(light,vec3(1.0,0.12,0.009)*vein*step(0.63,grit)*0.56,-coat.z);
    }
  }
  if(coat.w>0.0){
    float hot=step(.065,rgb.r+.32*rgb.g);
    light+=vec3(.43,.041,.003)*hot*coat.w*coat.w*coat.w*(.044+.28*rgb.r);
  }
  return light;
`;
export const coatGLSL = `${fireGLSL}
vec3 crust(vec2 pixel,vec4 coat,vec3 rgb,vec3 emission){${body}}`;
export const coatWGSL = `fn crust(pixel:vec2f,coat:vec4f,rgb:vec3f,emission:vec3f)->vec3f{
${body.replace(/\b(?:float|vec[234]) (\w+)\s*=/g, "var $1 =").replace(/\b(vec[234])\(/g, "$1f(")}
}
${fireWGSL}`;
