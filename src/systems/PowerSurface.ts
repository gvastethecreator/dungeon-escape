import { MOBILITY_BOOST_DURATION_SECONDS } from "../game/MobilityBoost";
import { FIRE_GRAIN, fireGLSL, fireWGSL } from "./OrganicFire";
import { mirrorSurface } from "./MirrorSurface";
import { GRAIN_SCALE, INK_SIZE } from "./MapInk";

// The entry shader covers ice, the torch, chest flashes and the egg.
// Specialize WebGL only. WGSL uses the same unabridged surface.
const worldSurface = (glsl: boolean) => /* glsl */ `
  float depth = readDepth(zMap, coord);
  vec4 projected = inverseVP * vec4(p * vec2(2.0,Y_SIGN), depth * Z_SCALE + Z_BIAS, 1.0);
  vec3 world = projected.xyz / max(projected.w,0.0001);
  vec3 ray = world - eye.xyz;
  float dist = length(ray);
  float l = dot(source,vec3(0.3,0.59,0.11));
  float relief = min(1.0,0.18 + 4.8 * l);
  vec2 stone = world.xz + vec2(0.65,-0.82)*world.y;
  vec4 n = readTile(grain,stone * ${GRAIN_SCALE});
  vec4 small = readTile(grain,stone * 0.57 + vec2(0.17,0.34));
  float fiber = n.x * 0.65 + small.x * 0.35;
  float d = distance(world,relic.xyz);
  if(relic.w > 0.0) {
    float light = relic.w / (0.24 + d*d*2.3);
    vec3 tint = vec3(0.13,0.78,1.0);
    c += light*tint*(0.1+relief+n.y*0.8);
  }
  if(ice >= 0.0){
    // A second, refracted silhouette behind the rind. Frost grows in from the bevel.
    float wake = smoothstep(0.0,0.12,ice);
    float thaw = smoothstep(10.0,10.48,ice);
    float warning = smoothstep(7.9,9.96,ice);
    float beat = pow(0.5+0.5*cos(ice*9.42),4.0)*warning*(0.2+0.8*motion);
    float hit = wake*(1.0-smoothstep(0.12,0.54,ice));
    float snap = smoothstep(9.96,10.04,ice)*(1.0-smoothstep(10.04,10.35,ice));
    float impulse = (hit+snap)*(0.22+0.78*motion);
    float flood = ice*19.0 - min(d,16.0) + (fiber-0.5)*6.0;
    float drift = readTile(grain,stone*0.078).r;
    float coat = smoothstep(-0.3,0.9,flood)*(1.0-smoothstep(0.0,0.64,thaw+(fiber-0.55)*2.0));
    float front = exp(-abs(flood)*1.6)*wake;
    float glint = pow(max(0.0,cos(d*1.7+world.y*2.8-ice*2.55+n.z*1.3)),7.0)*(0.25+0.75*motion);
    float vein = n.y*(0.4+small.x)+small.y*0.26;
    float rim = abs(n.y-readTile(grain,stone*0.21+vec2(0.004)).y);
    float dust = smoothstep(0.49,0.71,fiber+small.w*0.07);
    vec3 bend = readScene(beauty,coord+(n.zw-vec2(0.5))*0.012*motion*smoothstep(.19,.44,lid));
    vec3 shell = mix(c,bend,0.29)*vec3(0.52,1.38,1.87);
    shell += vec3(0.032,0.115,0.2)*(dust+n.z*0.21+glint*0.68)*relief;
    shell += vec3(0.38,0.83,1.0)*(rim*0.24+vein*(0.065+glint*0.49+beat*0.32+snap*0.47))*relief;
    shell += vec3(0.012,0.043,0.073)*smoothstep(2.5,13.0,dist)*(0.7+glint*0.3);
    coat *= 0.48+0.52*smoothstep(0.04,0.3,abs(world.y));
    c = mix(c,shell,coat*(0.26+0.74*smoothstep(0.32,0.57,drift+0.1*(n.z-0.5))));
    vec4 fern=readTile(grain,floor(glass*pixels.y)/256.0);
    float rime=smoothstep(.418,.552,lid+.102*(fern.r-.48)+.049*fern.y+.027*beat)*wake*(1.0-thaw);
    float crystal=step(.57,fern.w+.39*fern.y);
    c+=vec3(.29,.72,.97)*rime*(.041+.24*crystal+.49*fern.y);
    c+=vec3(.27,.71,.9)*coat*(1.0-smoothstep(.39,.93,dist))*(.043+.25*vein+.12*crystal);
    c += vec3(0.25,0.8,1.0)*(front*0.52+impulse*0.1)*relief;

  }
  ${glsl ? "#if !defined(PICKUPS) || defined(WAVE)" : ""}
  if(clock.y >= 0.0){
    vec3 offset=world-pyre;
    float reach=length(offset.xz);
    float sphere=length(offset-vec3(.0,1.03,.0));
    float floorMask=1.0-smoothstep(.012,.044,abs(world.y));
    float grainHeat=mist(grain,world.xz*.34);
    float grade=${FIRE_GRAIN};
    float strata=12.0-11.0*grade;
    vec2 cell=fract(floor(world.xz*47.0)*.5);
    float order=fract(cell.x+1.5*cell.y)-.375;
    grainHeat=mix(grainHeat,floor(grainHeat*strata+.5+.44*order)/strata,grade);
    // Detect dark mortar between brighter neighbours on the visible paving.
    // Vary the sampling width with depth. Raised objects occlude the entire effect.
    float seamHeat=.0;
    if(fire>=.0 && floorMask>.0 && reach<11.5){
      vec2 stride=vec2(.0038,.0061)*clamp(3.1/dist,.46,2.3);
      vec3 du=readScene(beauty,coord+vec2(stride.x,.0))+readScene(beauty,coord-vec2(stride.x,.0));
      vec3 dv=readScene(beauty,coord+vec2(.0,stride.y))+readScene(beauty,coord-vec2(.0,stride.y));
      float shoulder=dot(max(du,dv),vec3(.15,.295,.055));
      float valley=dot(readScene(beauty,coord),vec3(.3,.59,.11));
      float joint=smoothstep(.052,.38,(shoulder-valley)/(.0005+shoulder));
      seamHeat=joint*floorMask*smoothstep(.23,.61,grainHeat+.31*(mist(grain,world.xz*.86)-.5));
    }
    if(fire<.34){
      float age=clock.y;
      float red=smoothstep(.0,.36,age)*(1.0-smoothstep(1.0,1.34,age));
      float flood=smoothstep(-.81,.91,age*17.0-sphere-1.43*abs(world.y)+grainHeat);
      flood=max(flood,smoothstep(.21,.79,age));
      float under=exp(-1.43*abs(offset.y))+.67*exp(-.47*sphere);
      float body=pow(max(.0,l),.76);
      vec3 coal=vec3(.018,.001,.002)+vec3(1.41,.063,.02)*body*(.44+.46*under);
      // Preserve the shape of reflected light in the paving until the wave arrives.
      coal+=source*vec3(.64,.112,.062);
      c=mix(c,coal,red*(.33+.67*flood));
    }
    // During the rescue the first pulse reheats the same mortar.
    if(impacts[2].w>=.0){
      float beat=impacts[2].w;
      float distanceToPulse=length(world.xz-impacts[2].xz);
      float heat=smoothstep(.0,.17,beat-.041*distanceToPulse)*(1.0-smoothstep(.24,.95,beat));
      c+=vec3(.46,.057,.009)*heat*(seamHeat+.083*floorMask*grainHeat)*(1.0-smoothstep(4.2,8.0,distanceToPulse));
    }
    if(fire>=.0 && fire<3.38){
      float radius=11.5*fire;
      float waveDist=sphere-radius;
      float front=exp(-waveDist*waveDist*1.48)*(1.0-smoothstep(.84,1.24,fire));
      float tail=smoothstep(.0,.26,fire)*(1.0-smoothstep(.48,3.38,fire));
      float edge=smoothstep(.052,.43,length(p));
      vec2 flow=coord*vec2(1.9,.71)-vec2(.0,Y_SIGN*fire*.31);
      vec2 churn=vec2(mist(grain,flow),mist(grain,flow.yx*1.62)) - vec2(.49);
      vec2 refractUV=p*front*.13+tail*(vec2(.11,.056)*churn+vec2(.005,.004)*sin(27.0*p.yx+fire*5.1))*(.2+edge);
      c=mix(c,readScene(beauty,coord+motion*refractUV),motion*max(.91*front,tail*(.18+.57*edge)));
      float swept=smoothstep(-.73,.38,-waveDist+.6*churn.x);
      float fuel=tail*swept*(1.0-smoothstep(.39,2.03+1.76*grainHeat,fire));
      float afterglow=smoothstep(.39,.86,fire)*(1.0-smoothstep(1.16,2.94,fire));
      c*=1.0-.36*floorMask*fuel;
      c+=vec3(.21,.049,.013)*afterglow*(.12+relief+.28*grainHeat)*exp(-.135*sphere);
      c+=vec3(.87,.099,.012)*seamHeat*fuel*(.4+1.19*grainHeat);
      c+=vec3(.81,.25,.058)*relief*(.048*front+.12*exp(-abs(fire-.15)*9.0));
      // Pass through torn sheets of fire trailing the pressure wave.
      float path=max(.001,length(ray.xz));
      vec2 dir=ray.xz/path;
      vec2 origin=eye.xz-pyre.xz;
      float along=dot(origin,dir);
      // The initial updraft unfurls into two wings, then tears apart.
      if(fire<.32){
        float span=abs(p.x);
        float up=p.y*Y_SIGN+.45-1.87*fire;
        float arc=up-.39*sin(7.2*span)-1.92*span*span;
        float spread=smoothstep(.035,.124,fire)*(1.0-smoothstep(.17,.32,fire));
        vec2 plumeUV=vec2(3.71*span-.48*arc,.23+arc+.14*churn.y);
        float feather=1.0-smoothstep(.014,.29,abs(arc+.32*churn.x));
        vec4 flare=organicFire(plumeUV,vec2(3.71*span,up),vec2(.016,.012),vec2(.96,.53),vec3(1.41,.22,.012),vec2(1.34,.0),.78,fire,motion);
        c+=(flare.rgb+vec3(.17,.031,.009))*feather*spread*(.31+.69*motion)*(1.0-smoothstep(.24,.49,span));
      }
      float energy=(.41+.59*motion)*smoothstep(.06,.17,fire)*(1.0-smoothstep(.71,1.62,fire));
      if(energy>.0){
        for(int idx=0;idx<2;idx++){
          float layer=.0;
          if(idx>0){layer=1.0;}
          float azimuth=ANGLE(dir.x,dir.y);
          float gust=mist(grain,dir*.52+vec2(layer,.08*fire));
          float r=radius*(.81+.27*(gust-.46)-.26*layer)+.26*sin(azimuth*11.0+3.7*fire);
          float disc=along*along-dot(origin,origin)+r*r;
          float crossing=sqrt(max(.0,disc))-along;
          float visible=energy*smoothstep(.0,.54,disc)*smoothstep(.06,.64,crossing)*smoothstep(-.29,1.16,path-crossing);
          if(visible>.0){
            vec3 q=eye.xyz+ray*(crossing/path)-pyre;
            float swell=mist(grain,q.xz*.32+vec2(.0,-.13*fire));
            vec2 point=vec2(azimuth*(3.74+1.61*layer)+4.1*layer,q.y);
            vec2 skin=point;
            point.x+=.22*sin(3.5*q.y-5.6*fire+azimuth*7.0)+.54*churn.x;
            vec4 plume=organicFire(point,skin,vec2(.029,.027),vec2(1.73,2.09),vec3(1.76,.205,.011),vec2(.58,.0),.5+.59*swell,fire,motion);
            float cover=visible*(.27+.73*smoothstep(.07,.41,length(p)))*smoothstep(.64,2.26,crossing)*smoothstep(.22,.62,gust+.52*(swell-.48));
            c=mix(c,vec3(.046,.026,.018),plume.w*cover);
            c+=plume.rgb*cover*(.63+.61*gust);
            c+=vec3(.66,.138,.022)*exp(-abs(path-crossing)*.92)*energy*floorMask*swell*(.28+.72*relief);
          }
        }
      }
    }
  }
  ${glsl ? "#endif" : ""}
  if(clock.z > 0.0){
    float h = world.y;
    float low = 1.0-smoothstep(0.12,1.55,abs(h));
    float rock = (0.38+0.62*relief)*(0.45+1.03*fiber);
    float rangeMask = smoothstep(0.19,0.55,dist)*(1.0-smoothstep(5.0,17.0,dist));
    float drift = 0.18+0.82*motion;
    float chips = small.y+n.y*0.6;
    float seam = smoothstep(0.31,0.68,n.y);
    vec3 gold = vec3(1.0,0.47,0.065);
    vec3 white = vec3(1.0,0.84,0.48);
    vec3 ember = vec3(1.0,0.115,0.012);
    vec3 frost = vec3(0.26,0.79,0.93);
    vec3 lit = c;
    // Wall faces lie on tile boundaries. Keep vertical sprites out of the stone pass.
    float paving = 1.0-smoothstep(0.012,0.052,abs(h));
    vec2 joint = abs(fract(world.xz/2.4)-vec2(0.5))*2.4;
    float wall = (1.0-smoothstep(0.006,0.022,min(joint.x,joint.y)))*smoothstep(0.08,0.2,h);
    float masonry = max(paving,wall);
    ${glsl ? "#ifndef ENTRY" : ""}
    if(blessings[0].w>=0.0){
      float age=blessings[0].w;
      vec3 delta=world-blessings[0].xyz;
      float strike=smoothstep(.0,.16,age)*(1.0-smoothstep(.18,.83,age));
      float hit=exp(-abs(age-.17)*22.0);
      float glow=(strike*.49+hit*.39)*drift/(1.0+dot(delta,delta)*.32);
      float gleam=step(.52,fiber)*.35;
      lit+=gold*(glow*rock*(.4+gleam)+.047*hit*relief*drift*exp(-dot(delta,delta)*.12));
    }
    // Magma fills the joints before a discharge tears through them.
    if(blessings[1].w>=0.0 && fire<0.0){
      float t = blessings[1].w;
      float charge = fract(t/2.8);
      float fuel = smoothstep(0.0,0.25,t)*(1.0-smoothstep(11.2,13.0,t));
      float glow = exp(-max(t-0.23,0.0)*3.0-0.3*distance(world,blessings[1].xyz));
      lit += masonry*ember*rangeMask*fuel*rock*(glow+paving*exp(-abs(length(ray.xz)-1.73)*2.5)*(0.06+0.43*charge*charge))*(seam+chips*0.4+0.05);
    }
    if(impacts[3].w>=0.0){
      vec2 slash=world.xz-impacts[3].xz;
      float age=impacts[3].w;
      float direction=impacts[3].y;
      float scar=abs(dot(slash,vec2(sin(direction),cos(direction)))+.16*(n.x-.5)+.058*(small.r-.5));
      float mark=(1.0-smoothstep(.46,1.04,length(slash)))*paving*(1.0-smoothstep(2.6,4.2,age));
      lit*=1.0-.92*mark*(1.0-smoothstep(.044,.19,scar));
      lit+=mark*(1.0-step(.012+.023*small.x,scar))*ember*(.18+small.w*small.w*1.9)*exp(-1.58*age);
    }
    if(impacts[2].w>=0.0 && clock.y<.0){
      float t = impacts[2].w;
      float range = length(world.xz-impacts[2].xz);
      float rent = t*18.0-range+5.7*(fiber-0.45)+0.84*sin(world.x*4.2+world.z);
      float flash = (1.0-smoothstep(0.43,0.95,t))*smoothstep(0.0,0.065,t)*smoothstep(-0.34,0.16,rent)*(1.0-smoothstep(5.2,8.2,range+fiber*1.2));
      float lava = exp(-abs(rent)*1.11);
      float slab=step(.031,h)*step(h,.45)*step(range,4.21)*step(t,.71)*step(l,.28);
      vec4 grit=readTile(grain,world.xz*.163);
      float shale=step(.31,grit.x)*.31+step(.53,grit.x)*.26+step(.5,grit.w)*.13;
      lit*=1.0+slab*(shale-.72+.11*small.x);
      lit+=slab*step(.46,grit.y)*vec3(.42,.085,.011)*flash;
      float gap = pow(n.y,1.8)+0.37*small.y;
      lit *= 1.0-0.52*flash*paving;
      lit += (ember*(gap*2.45+0.19*lava)+white*(1.51+lava)*gap*gap)*rock*flash*masonry*(0.48+0.52*motion);
    }
    if(blessings[2].w>=0.0){
      float t=blessings[2].w;
      float edge=abs(length(ray.xz)-1.31-0.14*n.r);
      float heat=(1.0-smoothstep(11.5,12.0,t))*(0.34+exp(-t*4.1)+exp(-abs(t-10.1)*5.0));
      lit+=paving*heat*exp(-edge*54.0)*(ember+white*small.y)*rock;
    }
    if(blessings[3].w>=0.0 && motion>0.0 && dist>.42){
      float t=blessings[3].w;
      float travel=omens[1].x;
      float speed=omens[1].y;
      float puff=omens[1].w;
      float strength=smoothstep(.0,.29,t)*smoothstep(.0,1.0,${MOBILITY_BOOST_DURATION_SECONDS.toFixed(1)}-t)*smoothstep(.42,1.04,dist);
      vec2 dir=blessings[3].xz;
      float along=dot(ray.xz,dir);
      float side=dot(ray.xz,vec2(-dir.y,dir.x));
      float flank=smoothstep(.06,.42,abs(p.x));
      float kick=max(.0,omens[1].z*sign(side));
      // Follow a low sheet of lifted dust. The ray bends it upwards at the sides.
      float down=-p.y*Y_SIGN;
      float reach=2.88/max(dist,.01);
      float fan=length(vec2(p.x*1.62,down*.52));
      vec2 flow=vec2(.36*along*reach+travel*.69-1.73*fan,down*(1.18-.58*flank)+.22*side*reach+.36*abs(p.x));
      float roll=fireNoise(flow*vec2(1.22,1.71)+vec2(.0,travel*.39));
      flow.y+=.34*(roll-.5)+.17*sin(flow.x*2.71+side*reach*.61);
      vec2 billow=vec2(fireNoise(flow*vec2(2.1,4.1)),fireNoise(flow.yx*vec2(5.2,1.34)))-vec2(.5);
      vec2 curl=flow*vec2(6.43,10.87)+billow*1.71;
      float fluff=fireNoise(curl);
      float grit=fireNoise(curl*3.5+vec2(fluff))+ .58*(fireNoise(curl*7.3)-.5);
      float dust=smoothstep(.1,.87,.42*roll+.43*fluff+.54*billow.x+.19*billow.y+.26*grit);
      float veil=exp(-2.76*abs(down-.65+.42*flank+.58*billow.y));
      float rim=flank*veil*smoothstep(-.34,.19,down+.13);
      float settling=smoothstep(.02,.21,abs(p.x))*(.69+.31*flank);
      float tread=abs(abs(side)+.42*billow.y-.68-.17*max(.0,along));
      float lowWake=paving*exp(-tread*2.45)*(1.0-smoothstep(2.3,5.2,dist));
      float lift=.092+speed*.85+puff*.51+kick*.32;
      float fog=clamp((rim*1.1+lowWake*.62)*dust*lift*strength*settling,.0,.74);
      float bend=strength*flank*speed;
      vec2 uv=coord+bend*(billow*.013-p*(.022+.026*puff));
      vec3 bent=readScene(beauty,uv);
      float glare=smoothstep(.16,.64,max(bent.r,source.r));
      lit=mix(lit,bent,bend*.51*(1.0-glare));
      vec3 sand=vec3(.21,.116,.066)*(.22+.56*fluff+.54*grit+.84*relief);
      lit=mix(lit,sand,fog*(1.0-.87*glare));
    }
    ${glsl ? "#ifndef PICKUPS" : ""}
    if(afflictions[1].w>=0.0 && dist>1.0){
      vec2 toward=ray.xz/max(.001,length(ray.xz));
      float t=afflictions[1].w;
      for(int idx=0;idx<4;idx++){
        vec2 snout=paws[idx].xy-eye.xz;
        float depthToSnout=dot(snout,toward);
        float lateral=dot(snout,vec2(toward.y,-toward.x));
        if(abs(lateral)<.68 && depthToSnout>1.0 && depthToSnout<8.0 && depthToSnout<length(ray.xz)+.51){
          float breath=fract(t*(.21+motion*1.09)+paws[idx].z*.031);
          float lift=eye.y+ray.y*(depthToSnout-.28)/max(.01,length(ray.xz))-.67-.31*breath;
          vec2 vapour=floor(vec2(lateral,lift)*43.0)/43.0;
          float swirl=readTile(grain,vapour*.63+vec2(.0,-.11*t)).r;
          float fog=smoothstep(.07,.26,breath)*(1.0-smoothstep(.38,.86,breath))*(1.0-smoothstep(.03,.19+.31*breath,length(vapour)+.27*(swirl-.49)));
          lit+=fog*vec3(.27,.049,.016)*(.23+.66*step(.49,swirl))*motion;
        }
      }
    }
    float gapToPaw=20.0;
    float stepPhase=0.0;
    if(afflictions[3].w>=0.0 || omens[0].w>=0.0){
      for(int idx=0;idx<4;idx++){
        float sep=distance(world.xz,paws[idx].xy);
        if(sep<gapToPaw){gapToPaw=sep;stepPhase=paws[idx].w;}
      }
    }
    if(afflictions[0].w>=0.0 && paving>0.0 && dot(ray.xz,ray.xz)<18.49){
      float age=afflictions[0].w;
      float life=smoothstep(.05,.51,age)*(1.0-smoothstep(13.0,14.0,age));
      float t=age*drift;
      // The bed stays on the stone. The moving pressure front drags it into folds.
      vec2 bed=world.xz;
      float reach=length(ray.xz);
      vec2 flow=vec2(mist(grain,bed*.23+vec2(.016*t,.0)),mist(grain,bed.yx*.31-vec2(.0,.024*t)))-vec2(.49);
      vec2 fold=bed+.47*flow;
      float roll=mist(grain,fold*.67+flow*.14+vec2(-.021*t,.016*t));
      float grit=mist(grain,fold*2.31+flow*.3);
      float angle=ANGLE(ray.z,ray.x+.0001);
      float lobe=sin(angle*5.0+.41*t+flow.x*3.4)+.7*sin(angle*11.0-.23*t+flow.y*3.2);
      float lip=2.57-reach+.36*lobe+.18*sin(19.0*angle+2.4*roll)+.74*flow.y+.39*(grit-.5);
      // Stretched windows expose the underlying pavement, even inside the pool.
      float channel=sin(5.2*fold.x+.6*roll+t*.27)+cos(6.3*fold.y+.8*flow.y)+.5*sin(dot(fold,vec2(9.7,-4.3)));
      float windowGap=(1.65-channel)*.24+.18*(grit-.5);
      float edge=min(lip,windowGap)-.29*(1.0-life);
      float volume=smoothstep(-.018,.038,edge);
      if(edge>-.12){
        float crest=exp(-64.0*(edge-.113)*(edge-.113));
        float crimp=mist(grain,fold*4.61+flow*.54+vec2(.04*t,.0));
        float buckle=10.0*edge+4.6*fold.y+3.1*fold.x+roll*6.1+crimp*1.17-.36*t;
        float wrinkle=sin(buckle)+.46*sin(2.38*buckle+grit*3.5);
        float ridge=smoothstep(-.41,1.33,wrinkle);
        float slope=mist(grain,fold*2.31+flow*.3+vec2(.016,-.009))-grit;
        float reliefTar=.09+.39*ridge+.33*crest+.78*(crimp-.5)+1.43*slope;
        reliefTar*=smoothstep(-.02,.064,edge);
        // Offset each vent independently. The skin balloons, caves in, then relaxes.
        vec2 vents=bed*1.26+flow*.15;
        vec2 seed=floor(vents);
        vec2 jitter=fract(sin(vec2(dot(seed,vec2(17.1,31.7)),dot(seed,vec2(71.4,13.1))))*4137.31);
        vec2 delta=fract(vents)-vec2(.5)-.38*(jitter-vec2(.5));
        float gas=fract(jitter.y+t*(.23+.24*jitter.x));
        float swell=smoothstep(.03,.61,gas)*(1.0-smoothstep(.75,1.0,gas));
        float pop=smoothstep(.57,.68,gas);
        delta.x+=delta.y*(jitter.x-.5)+.082*(roll-.5);
        delta.y*=.86+.36*jitter.y;
        float r=length(delta)/(.087+.118*jitter.x);
        float span=.76+.39*swell+.19*pop;
        float dome=1.0-smoothstep(.13,span,r);
        float ring=exp(-9.0*(r-span)*(r-span));
        float lightSide=.5+.5*dot(delta/max(.04,length(delta)),vec2(.76,-.65));
        reliefTar=mix(reliefTar,.16+1.33*lightSide+.26*grit,dome*swell);
        reliefTar+=swell*(ring*(.04+.90*lightSide*pop)*(.32+1.27*grit)-pop*dome*1.33);
        float flame=smoothstep(.0,.24,omens[3].w)*(1.0-smoothstep(14.2,15.0,omens[3].w));
        float grazing=flame*exp(-18.0*(p.x-.32)*(p.x-.32))*smoothstep(1.2,2.54,reach);
        float damp=(.29+.71*ridge)*(.25+.44*crest+.36*dome*swell);
        vec3 pitch=vec3(.0021,.0018,.002)+vec3(.029,.023,.021)*max(.0,reliefTar);
        pitch+=damp*(vec3(.108,.059,.026)*grazing+lit*.23);
        lit*=1.0-.63*life*paving*smoothstep(-.12,.0,edge);
        lit=mix(lit,pitch,life*paving*volume);
      }
    }
    if(afflictions[3].w>=0.0){
      float t = afflictions[3].w;

      // A curling stream of suspended dust. Only its shadow and lowest grains
      // touch the paving. No projection onto walls or upright billboards.
      vec2 a = world.xz-afflictions[3].xz;
      float r = length(a);
      float spin = t*(2.45-0.075*t)*drift;
      float phase = ANGLE(a.y,a.x+0.0001)+spin+9.8*log(1.0+r*0.86)+0.54*(fiber-0.5);
      float trail = abs(fract(phase*0.159155+0.5)-0.5)*6.283185;
      float wisp = abs(trail-0.21-0.25*n.r);
      float gust = readTile(grain,a*0.093+vec2(0.024*t*drift,0.0)).x;
      float density = smoothstep(0.37,0.71,n.x+0.28*small.w)*(0.11+0.89*smoothstep(0.32,0.58,gust));
      float dust = (1.0-smoothstep(0.003,0.017,abs(h)))*smoothstep(0.06,0.43,t)*(1.0-smoothstep(8.0,10.0,t));
      dust *= (1.0+0.4*exp(-abs(t-8.4)*6.0))*smoothstep(0.38,0.96,gapToPaw+0.17*(n.w-0.5))*(1.0-smoothstep(2.7,5.1,r))*smoothstep(0.04,0.29,r);
      float veil = exp(-trail*4.8)*density;
      float streak = exp(-trail*19.0)+0.51*exp(-wisp*31.0)*smoothstep(0.43,0.72,fiber);
      float sand = (0.31+1.36*small.w+1.27*chips)*mix(density,0.77,1.0-smoothstep(0.28,0.91,r));
      lit += vec3(0.71,0.38,0.16)*dust*(streak*sand+veil*(0.24+0.71*step(0.73,n.w)));
    }
    if(omens[0].w>=0.0){
      float age=omens[0].w;
      float life=smoothstep(.04,.57,age)*(1.0-smoothstep(18.1,20.0,age));
      float t=age*drift;
      vec3 look=ray/max(.01,dist);
      float torch=smoothstep(.0,.2,omens[3].w);
      // Roll two banks down from the ceiling. Integrate along the visible ray,
      // stopping each bank at the scene depth, including heads and raised paws.
      float fall=smoothstep(.03,1.61,age);
      float breathe=.5+.5*sin(t*2.4+sin(t*.87));
      float shade=0.0;
      for(int idx=0;idx<2;idx++){
        float band=0.0;
        if(idx>0){band=1.0;}
        float bankDepth=5.35-band*2.55;
        vec3 q=eye.xyz+look*min(dist,bankDepth);
        float range=smoothstep(bankDepth-2.1,bankDepth+.41,dist);
        vec2 axis=mix(vec2(.27,.96),vec2(.96,-.27),band);
        vec2 uv=vec2(dot(q.xz,axis),q.y)+vec2(3.73,-1.72)*band;
        float crossFlow=dot(q.xz,vec2(-axis.y,axis.x));
        float bank=mist(grain,q.xz*.17+vec2(.018*t,-.013*t));
        float pool=1.0-smoothstep(.18,1.24,q.y);
        uv.y+=.31*t-.36*pool*sin(t*.71+bank*3.6)+1.7*(fall-1.0);
        uv.x+=.34*sin(1.5*q.y+.84*t+4.0*bank)+.61*sin(t*.69+q.z)*pool;
        vec2 eddy=vec2(mist(grain,uv*.24),mist(grain,vec2(uv.y*.32+.037*t,.31*crossFlow)))-vec2(.5);
        vec2 curl=uv*.57+.51*eddy+.39*(bank-.5)*vec2(.78,1.0);
        float body=mist(grain,curl);
        float lace=mist(grain,1.83*curl+eddy*.37+vec2(-.023*t,.48*crossFlow));
        float billow=body+.37*(lace-.48)+.46*eddy.x;
        float ceiling=smoothstep(.85,2.68,q.y+.81*bank);
        float around=smoothstep(.18,1.13,gapToPaw+.39*(billow-.52)+.09*sin(stepPhase));
        float wake=1.0-(.22+.78*pool)*(1.0-around);
        float fill=.32*pool+.34*ceiling+.43*(bank-.5)+.36*(fall-1.0);
        float density=smoothstep(.38,.99,billow+fill);
        float cover=life*range*wake*(.94-.37*band);
        float thin=4.0*density*(1.0-density);
        float scatter=.21+.79*smoothstep(.36,.71,lace+.35*eddy.y);
        vec3 soot=vec3(.0023,.002,.0032)+vec3(.044,.039,.052)*thin*scatter*(.68+.88*pool);
        soot+=vec3(.025,.013,.005)*torch*pool*thin*scatter;
        float absorb=cover*(.13+.87*density)*(1.0-.32*smoothstep(.016,.12,l));
        lit=mix(lit,soot,absorb);
        shade+=absorb;
      }
      float swallow=life*(.36+.36*breathe)*(1.0-smoothstep(.65,1.76,dist));
      lit*=1.0-swallow;
      // A distant pair of eyes. Pin the glance to the room and lose it in light.
      float blink=fract(age/4.1)*4.1-.41*abs(sin(floor(age/4.1)*2.31));
      float iris=smoothstep(.77,1.52,blink)*(1.0-smoothstep(2.06,2.51,blink));
      vec3 offset=omens[0].xyz-eye.xyz;
      float sight=max(.01,length(offset));
      vec3 gaze=offset/sight;
      if(iris>.001 && dot(gaze,look)>.98 && dist>sight-.46){
        vec2 lid=vec2(dot(look.xz,vec2(-gaze.z,gaze.x)),look.y-gaze.y);
        lid*=sight/5.2;
        lid.y+=.037*lid.x;
        lid.x-=.024*sign(lid.x);
        float openEye=1.0-smoothstep(.006,.014,length(lid*vec2(1.0,1.34/max(.08,iris))));
        float dark=1.0-smoothstep(.018,.095,l);
        float reveal=iris*life*smoothstep(2.5,4.2,sight)*smoothstep(-.46,.12,dist-sight)*dark*(1.0-.64*smoothstep(.89,1.53,shade));
        float wet=exp(-dot(lid,lid)*30700.0);
        vec2 glint=lid-vec2(.0018,.0012);
        vec3 irisColor=vec3(.28,.137,.053)*wet+vec3(.36,.28,.21)*exp(-dot(glint,glint)*207000.0);
        lit*=1.0-.79*reveal*exp(-dot(lid,lid)*615.0);
        lit=mix(lit,irisColor,reveal*openEye);
      }
    }
    ${glsl ? "#endif" : ""}
    if(omens[2].w>=0.0){
      float t = omens[2].w;
      float local=t-0.039*distance(world,omens[2].xyz);
      float lastDrop=exp(-abs(t-18.45)*6.0-abs(length(ray.xz)-1.72)*8.0);
      lit+=lastDrop*paving*rock*frost*0.07;
      float rinse=smoothstep(0.0,0.14,local)*(1.0-smoothstep(0.18,0.55,local))*(1.0-smoothstep(0.78,1.0,t));
      vec4 water = readTile(grain,stone*0.11+vec2(t*0.06,-t*0.08)*drift);
      float focus = abs(water.r+0.4*n.r-0.68);
      float caustic = exp(-focus*39.0)+water.y*0.43;
      float clarity=smoothstep(.17,.54,local)*(1.0-smoothstep(16.0,19.0,t))*smoothstep(1.35,8.3,dist);
      vec3 soft=(readScene(beauty,coord+vec2(.002,.003))+readScene(beauty,coord-vec2(.002,.003)))*.5;
      lit+=clarity*(.44*(c-soft)+vec3(.1,.21,.28)*c+frost*(.014+.062*caustic));
      lit += frost*rock*rinse*(0.053+caustic*0.26)*(0.51+0.63*low);
      lit = mix(lit,readScene(beauty,coord+(water.zw-vec2(0.5))*0.009*motion*smoothstep(.19,.45,lid)),0.23*rinse);
    }
    ${glsl ? "#endif" : ""}
    if(omens[3].w>=0.0 && ice<0.0 && fire<0.0){
      float t = omens[3].w;
      vec3 a = world-omens[3].xyz;
      // Restoring a lit torch can put the wick at the eye. Fade the smoke
      // before its vertical slice fills the view or loses its facing axis.
      vec2 toWick=omens[3].xz-eye.xz;
      float rangeToWick=length(toWick);
      if(t<2.64 && rangeToWick>.22 && rangeToWick<6.0){
        vec2 axis=toWick/rangeToWick;
        float forward=dot(ray.xz,axis);
        float fraction=rangeToWick/max(rangeToWick,forward);
        vec3 wick=eye.xyz+fraction*ray-omens[3].xyz;
        float height=floor(wick.y*90.0)/90.0;
        float local=t-height*.89;
        float bend=height*(.074*sin(local*5.3+height*7.0)+.083*cos(local*6.7));
        float x=dot(wick.xz,vec2(axis.y,-axis.x))-bend;
        float plumeWidth=.018+.097*max(.0,height);
        float cloud=readTile(grain,vec2(x*1.8,height*.57-t*.54)).x;
        float smoke=(1.0-smoothstep(.11,.84,abs(x)/plumeWidth+.64*(cloud-.47)))*smoothstep(.01,.12,local);
        smoke*=smoothstep(.0,.055,wick.y)*(1.0-smoothstep(1.0,1.56,height))*(1.0-smoothstep(.7,1.27,local));
        // Fade at the scene intersection in metres, including backward rays.
        smoke*=smoothstep(.0,.12,forward-rangeToWick);
        smoke*=smoothstep(.22,.76,rangeToWick)*(1.0-smoothstep(5.4,6.0,rangeToWick));
        lit=mix(lit,vec3(.081,.063,.051)+vec3(.24,.19,.16)*step(.54,cloud),smoke*.57);
        lit+=vec3(1.62,.43,.014)*smoke*.87*(1.0-smoothstep(.0,.32,t));
      }
      float emberHold = smoothstep(0.0,0.1,t)*(1.0-smoothstep(13.0,15.0,t));
      float flake = readTile(grain,vec2(a.x+a.z,a.y-t*1.3*drift)*0.22).r;
      float spot = exp(-dot(a.xz,a.xz)*3.6-abs(a.y-0.26)*2.3);
      float heat = exp(-t*3.3);
      lit *= 1.0-emberHold*spot*(0.34+0.62*flake)*(1.0-heat);
      lit += emberHold*spot*heat*(ember+gold*flake)*rock*0.86;
    }
    ${glsl ? "#ifndef ENTRY" : ""}
    if(objects[0].w>=0.0){
      float t = objects[0].w;
      vec3 a = world-objects[0].xyz;
      float joint = abs(a.x+0.51*a.z+0.48*(fiber-0.5));
      float sap = exp(-abs(joint-max(0.0,0.79-t*4.7))*11.0);
      float heal = smoothstep(0.0,0.055,t)*(1.0-smoothstep(0.16,0.38,t))*exp(-length(a)*0.57);
      float beat=exp(-11.0*abs(t-.13))+.64*exp(-10.0*abs(t-.43));
      lit+=vec3(.58,.053,.018)*beat*(.024+dot(p,p)*.37+.092*rock)*(.52+.48*motion);
      lit += (vec3(0.91,0.06,0.12)*(0.19+sap)+white*sap*small.w)*heal*rock*(0.12+0.88*paving);
    }
    if(objects[1].w>=0.0){
      float t = objects[1].w;
      float stain = smoothstep(0.0,0.21,t)*(1.0-.81*smoothstep(1.1,1.93,t))*(1.0-smoothstep(3.85,5.0,t))*paving;
      vec2 origin = objects[1].xz;
      float spread = t*6.2-distance(world.xz,origin)-2.46*fiber;
      float branch = exp(-abs(spread)*1.1)*stain*seam;
      lit *= 1.0-stain*(1.0-smoothstep(0.02,0.12,l))*smoothstep(0.0,0.27,spread)*seam*.49;
      lit += vec3(.105,.065,.036)*branch;
      vec2 cell = floor(stone * ${GRAIN_SCALE} * 256.0) - floor(origin * ${GRAIN_SCALE} * 256.0);
      if (paving > 0.0 && max(abs(cell.x),abs(cell.y)) < ${INK_SIZE / 2}.0) {
        float mark = floor(readInk(inkTrail,cell+vec2(${INK_SIZE / 2}.0))*255.0+0.5);
        float lip = step(128.0,mark);
        mark = (mark-lip*128.0)/127.0;
        float elapsed = t-0.11-mark*0.91;
        if (mark > 0.0 && elapsed >= 0.0) {
          float wet = (1.0-smoothstep(0.003,0.033,elapsed))*(1.0-step(1.02,t));
          vec3 paperWhite=vec3(.84,.82,.75)*(.43+.53*n.w);
          float coverage = stain*(1.0-0.58*lip)*(1.0-smoothstep(6.2,10.5,dist));
          lit = mix(lit,mix(paperWhite,vec3(.006,.005,.004),lip)+vec3(.89)*wet,coverage);
        }
      }
    }
    ${glsl ? "#endif" : ""}
    if(objects[2].w>=0.0){
      float t = objects[2].w;
      vec3 a = world-objects[2].xyz;
      // Ember fragments live in mortar. The bowl itself is lit in 3D.
      float nest=exp(-dot(a.xz,a.xz)*0.45)*(1.0-smoothstep(.32,1.38,t));
      float breath=exp(-abs(length(ray.xz)-1.25)*2.31)*(.024+.019*sin(3.7*t)*motion);
      float coal=smoothstep(.39,.70,fiber+.27*small.w);
      lit+=paving*rock*(seam+.23*chips)*coal*(nest+breath)*(ember*2.2+gold*small.y);
    }
    if(objects[3].w>=0.0){
      float t = objects[3].w;
      vec3 a = world-objects[3].xyz;
      float flash=exp(-abs(t-.16)*41.0)*motion;
      float leak=smoothstep(.0,.091,t)*(1.0-smoothstep(.47,.96,t));
      vec3 dye=mix(gold,vec3(1.0,.038,.29),step(objects[3].y,0.0));
      lit+=dye*leak*(.18+flash*.39)*rock*exp(-length(a.xz)*1.18)*(paving+wall);
    }
    ${glsl ? "#ifndef ENTRY" : ""}
    if(impacts[0].w>=0.0){
      float t = impacts[0].w;
      vec2 a = world.xz-impacts[0].xz;
      float k = impacts[0].y;
      // The key and its moving parts supply the silhouette. Catch their light
      // on the nearest visible surfaces, including the torch and creatures.
      float beat = 0.24;
      vec3 tint = gold;
      float radius = 0.64;
      if(k<0.5){
        beat = 0.36;
        tint = vec3(0.94,0.78,0.56);
      }else if(k<1.5){
        beat = 0.454;
        tint = vec3(1.0,0.32,0.08);
      }else if(k<2.5){
        float hush=smoothstep(0.0,0.062,t)*(1.0-smoothstep(0.16,0.24,t));
        lit *= 1.0-(0.09+0.32*motion)*hush;
        tint = vec3(0.98,0.31,0.04);
      }else{
        radius = 0.31;
      }
      float kick = motion*smoothstep(beat-0.045,beat,t)*(1.0-smoothstep(beat,beat+0.096,t));
      if(kick>0.0){
        vec2 shift = vec2(0.0,Y_SIGN*0.0024*kick);
        lit += readScene(beauty,coord+shift)-source;
      }
      float touch = length(vec3(a.x,h-1.33,a.y));
      float strike = smoothstep(beat-0.09,beat,t)*(1.0-smoothstep(beat+0.06,beat+0.59,t));
      float falloff = exp(-radius*touch)*smoothstep(0.32,1.4,touch);
      float light = (0.23+motion*0.77)*strike*falloff;
      if(k>2.5){
        // The five shafts per side stand between the low point light and
        // the receiver. Project their angular widths onto the depth buffer.
        vec2 front=normalize(eye.xz-impacts[0].xz+vec2(0.0001));
        vec2 local=vec2(abs(dot(a,vec2(front.y,-front.x))),dot(a,front));
        float reach=length(local);
        vec2 dir=local/max(0.001,reach);
        float shadow=0.0;
        for(float j=0.0;j<5.0;j+=1.0){
          vec2 post=vec2(0.205+j*0.1,-0.456+j*0.114);
          float along=dot(post,dir);
          float crossing=abs(post.x*dir.y-post.y*dir.x);
          float plane=0.84+(h-0.84)*along/max(0.01,reach);
          float tip=1.52+0.038*j;
          float head=smoothstep(tip-0.12,tip,plane);
          float occlusion=1.0-smoothstep(0.032+0.019*head,0.055+0.028*head,crossing);
          shadow=max(shadow,occlusion*step(0.0,along)*smoothstep(along,along+0.24,reach)*(1.0-smoothstep(tip,tip+0.04,plane)));
        }
        float rake=0.22+0.78*max(0.0,-dir.y+0.46*dir.x);
        lit*=1.0-0.51*shadow*strike*motion;
        light*=rake*(1.0-shadow)*smoothstep(0.55,1.32,reach);
        tint=vec3(1.0,0.48,0.12);
      }
      lit += tint*light*(0.015+0.38*relief+0.04*floor(fiber*4.0));
    }
    if(impacts[1].w>=0.0){
      float t = impacts[1].w;
      vec3 a = world-vec3(impacts[1].x,0.0,impacts[1].z);
      float reach = length(a.xz);
      // Trace the opening between the two leaves back to the light behind them.
      float yaw = impacts[1].y;
      float along = dot(a.xz,vec2(sin(yaw),cos(yaw)));
      float across = abs(dot(a.xz,vec2(cos(yaw),-sin(yaw))));
      float aperture = 1.2*smoothstep(1.56,2.77,t);
      float lane = across/(1.0+max(0.0,along)*0.42);
      float edge = 0.024+max(0.0,along)*0.016;
      float shaft = 1.0-smoothstep(aperture-edge,aperture+edge,lane);
      float spill = smoothstep(1.55,1.81,t-0.023*reach)*(1.0-smoothstep(2.72,3.52,t));
      float grit = readTile(grain,vec2(a.x+a.z,a.y+t*t*0.46*drift)*0.32).x;
      lit += masonry*rock*spill*exp(-reach*0.28)*smoothstep(0.0,0.28,along)*
        (gold*(0.09+shaft*(0.24+0.86*paving)*(0.44+0.56*n.z))+white*smoothstep(0.58,0.77,grit)*chips);
    }
    ${glsl ? "#endif" : ""}
    // Compress only the new light. Keep the approved ice and fire curves intact.
    vec3 gain = max(vec3(0.0),lit-c);
    c = min(c,lit)+gain/(vec3(1.0)+gain*1.43);
  }
`;

// Both backends shade the same visible surface, including the view model.
// Use explicit texel reads so branches can skip all work between events.
const surface = (glsl: boolean) => /* glsl */ `
  float ice = clock.x;
  float fire = clock.y-1.0;
  float motion = clock.w;
  if (ice < 0.0 && clock.y < 0.0 && relic.w <= 0.0 && clock.z == 0.0) {return source;}
  vec3 c = source;
  vec2 p = coord - vec2(0.5);
  // Measure the lid in fractions of the field of view, but sample its
  // grain in square scene pixels. The corners tuck into a rounded arc.
  vec2 pixels=SCENE_SIZE;
  vec2 field=(floor(coord*pixels)+vec2(.5))/pixels-vec2(.5);
  vec2 square=field*field;
  float lid=sqrt(max(.0,square.x+square.y-2.48*square.x*square.y));
  vec2 glass=field*vec2(eye.w,.5*Y_SIGN)*(1.0+.29*lid*lid);
  // Mode 2 is the mirror alone. Only other powers need a surface in world space.
  if(clock.z != 2.0){
    ${worldSurface(glsl)}
  }
  ${glsl ? "#ifndef PICKUPS" : ""}
  ${mirrorSurface}
  ${glsl ? "#endif" : ""}
  return c;
`;

export const powerGLSL = /* glsl */ `
${fireGLSL}
  uniform sampler2D uDepth;
  uniform sampler2D uTile, uInk;
  uniform vec4 uClock, uRelic, uEye;
  uniform vec3 uPyre;
  uniform mat4 uInverseVP,ublessings,uafflictions,uomens,uobjects,uimpacts,upaws,uGlassVP;
  vec4 readTile(sampler2D tex,vec2 p){return textureLod(tex,fract(p),0.0);}
  float mist(sampler2D tex,vec2 p){
    vec2 u=p*256.0;
    vec2 a=(floor(u)+.5)/256.0;
    vec2 b=fract(u);
    vec2 dx=vec2(1.0/256.0,.0);
    return mix(mix(readTile(tex,a).r,readTile(tex,a+dx).r,b.x),
               mix(readTile(tex,a+dx.yx).r,readTile(tex,a+dx+dx.yx).r,b.x),b.y);
  }
  float readInk(sampler2D tex,vec2 p){return texelFetch(tex,ivec2(p),0).r;}
  float readDepth(sampler2D tex,vec2 p){return texture2D(tex,p).r;}
  vec3 readScene(sampler2D tex,vec2 p){return textureLod(tex,p,0.0).rgb;}
  vec3 powers(vec3 source, vec2 coord, sampler2D beauty, sampler2D zMap, sampler2D grain, sampler2D inkTrail,
    vec4 clock, vec4 relic, vec4 eye, vec3 pyre, mat4 inverseVP,mat4 blessings,mat4 afflictions,mat4 omens,mat4 objects,mat4 impacts,mat4 paws,mat4 glassVP) {
    ${surface(true).replaceAll("SCENE_SIZE", "vec2(textureSize(beauty,0))").replaceAll("ANGLE", "atan").replaceAll("Y_SIGN", "2.0").replaceAll("Z_SCALE", "2.0").replaceAll("Z_BIAS", "-1.0")}
  }
`;

// Only local declarations and vector constructors differ in the arithmetic above.
// WebGPU's texture origin is at the top and NDC depth already runs from 0 to 1.
export const powerWGSL = /* wgsl */ `
  fn powers(source: vec3f, coord: vec2f, beauty: texture_2d<f32>, zMap: texture_depth_2d,
    grain: texture_2d<f32>, inkTrail: texture_2d<f32>, clock: vec4f, relic: vec4f, eye: vec4f, pyre: vec3f, inverseVP: mat4x4f,blessings: mat4x4f,afflictions: mat4x4f,omens: mat4x4f,objects: mat4x4f,impacts: mat4x4f,paws: mat4x4f,glassVP:mat4x4f) -> vec3f {
    ${surface(false)
      .replaceAll("SCENE_SIZE", "vec2f(textureDimensions(beauty))")
      .replaceAll("ANGLE", "atan2")
      .replaceAll("float(idx)", "f32(idx)")
      .replaceAll("int idx=0", "var idx=0")
      .replaceAll("Y_SIGN", "-2.0")
      .replaceAll("Z_SCALE", "1.0")
      .replaceAll("Z_BIAS", "0.0")
      .replace(/\b(?:float|vec[234]) (\w+)\s*=/g, "var $1 =")
      .replace(/\b(vec[234])\(/g, "$1f(")}
  }
  ${fireWGSL}
  fn readTile(tex: texture_2d<f32>, p:vec2f) -> vec4f {
    return textureLoad(tex,vec2i(fract(p)*256.0),0);
  }
  fn mist(tex:texture_2d<f32>,p:vec2f) -> f32 {
    let u=p*256.0;
    let a=(floor(u)+vec2f(.5))/256.0;
    let b=fract(u);
    let dx=vec2f(1.0/256.0,.0);
    return mix(mix(readTile(tex,a).r,readTile(tex,a+dx).r,b.x),
               mix(readTile(tex,a+dx.yx).r,readTile(tex,a+dx+dx.yx).r,b.x),b.y);
  }
  fn readInk(tex: texture_2d<f32>, p:vec2f) -> f32 {return textureLoad(tex,vec2i(p),0).r;}
  fn readDepth(tex: texture_depth_2d,p:vec2f) -> f32 {
    return textureLoad(tex,vec2i(clamp(p,vec2f(0.0),vec2f(0.99999))*vec2f(textureDimensions(tex))),0);
  }
  fn readScene(tex: texture_2d<f32>,p:vec2f) -> vec3f {
    return textureLoad(tex,vec2i(clamp(p,vec2f(0.0),vec2f(0.99999))*vec2f(textureDimensions(tex))),0).rgb;
  }
`;
