import { GRAIN_SCALE, INK_SIZE } from "./MapInk";

// Both backends shade the same visible surface, including the view model.
// Use explicit texel reads so branches can skip all work between events.
const surface = /* glsl */ `
  float ice = clock.x;
  float fire = clock.y;
  float motion = clock.w;
  if (ice < 0.0 && fire < 0.0 && relic.w <= 0.0 && clock.z == 0.0) {return source;}
  vec3 c = source;
  vec2 p = coord - vec2(0.5);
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
    vec3 bend = readScene(beauty,coord+(n.zw-vec2(0.5))*0.012*motion);
    vec3 shell = mix(c,bend,0.29)*vec3(0.52,1.38,1.87);
    shell += vec3(0.032,0.115,0.2)*(dust+n.z*0.21+glint*0.68)*relief;
    shell += vec3(0.38,0.83,1.0)*(rim*0.24+vein*(0.065+glint*0.49+beat*0.32+snap*0.47))*relief;
    shell += vec3(0.012,0.043,0.073)*smoothstep(2.5,13.0,dist)*(0.7+glint*0.3);
    coat *= 0.48+0.52*smoothstep(0.04,0.3,abs(world.y));
    c = mix(c,shell,coat*(0.26+0.74*smoothstep(0.32,0.57,drift+0.1*(n.z-0.5))));
    c += vec3(0.25,0.8,1.0)*(front*0.52+impulse*0.1)*relief;

  }
  if(fire >= 0.0){
    float flare = smoothstep(0.08,0.18,fire)*(1.0-smoothstep(0.17,0.47,fire));
    float fade = 1.0-smoothstep(0.34,1.14,fire);
    float dark = 1.0-smoothstep(0.08,0.16,fire);
    float energy = 0.35+0.65*motion;
    c *= 1.0-0.14*dark*energy;
    vec3 offset = world-pyre;
    float reach = length(offset.xz);
    float r = max(0.0,fire-0.1)*7.6;
    float tail = 1.0-smoothstep(1.1,2.6,fire);
    float burn = smoothstep(-0.3,0.55,r-reach+fiber*1.6-0.8)*tail*smoothstep(0.1,0.19,fire);
    float wave = exp(-abs(r-reach+2.2*fiber-1.0)*0.9)*fade;
    float heat = (flare*0.14+wave*0.61)*energy*smoothstep(0.09,0.18,fire);
    float charred = burn*(1.0-smoothstep(0.06,0.52,abs(offset.y)))*(1.0-0.84*smoothstep(0.53,1.0,fire)*smoothstep(1.0,3.6,reach));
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
    float fireline = fuel*4.25-1.64-max(0.0,plume.y);
    float visible = step(0.0,disc)*step(0.0,crossing)*smoothstep(-0.15,0.42,path-crossing)*fade*smoothstep(0.12,0.24,fire);
    visible *= energy*(0.065+0.71*(1.0-smoothstep(0.18,1.01,plume.y)));
    float flame = smoothstep(-0.17,0.49,fireline)*visible;
    float vapor = smoothstep(-1.68,0.32,fireline)*visible;
    c = mix(c,readScene(beauty,coord+0.035*(lick.xy-vec2(0.5,0.1))*motion),vapor*0.29);
    c += vec3(0.105,0.019,0.008)*vapor+vec3(1.7,0.16,0.008)*flame;
    c += vec3(1.65,0.77,0.13)*smoothstep(0.26,0.91,fireline)*visible;
    float ash = smoothstep(0.59,0.71,smoke.x)*(1.0-flame)*visible*smoothstep(0.0,1.2,plume.y);
    c = mix(c,vec3(0.13,0.074,0.056)*smoke.w,ash*0.49);
    c += vec3(1.8,0.5,0.035)*ash*step(0.79,lick.w);

  }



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
    vec3 soot = vec3(0.009,0.004,0.013);
    vec3 lit = c;
    // Wall faces lie on tile boundaries. Keep vertical sprites out of the stone pass.
    float paving = 1.0-smoothstep(0.012,0.052,abs(h));
    vec2 joint = abs(fract(world.xz/2.4)-vec2(0.5))*2.4;
    float wall = (1.0-smoothstep(0.006,0.022,min(joint.x,joint.y)))*smoothstep(0.08,0.2,h);
    float masonry = max(paving,wall);
    if(blessings[0].w>=0.0){
      float t = blessings[0].w;
      float r = length(ray.xz);
      float up = smoothstep(0.0,0.29,t)*(1.0-smoothstep(14.2,15.0,t))*(0.19+0.81*(1.0-smoothstep(0.31,0.9,t))+0.36*exp(-abs(t-13.35)*5.0));
      float rimRadius=mix(2.92,7.68,smoothstep(.32,.86,t));
      float fault = abs(r-rimRadius+0.56*(fiber-0.48));
      float facet = floor(0.5+ANGLE(ray.x+0.0001,ray.z)*2.70563);
      facet = facet+17.0*(1.0-step(0.0,facet));
      float phi = facet*0.369599+0.038*sin(facet*7.714);
      vec2 seat = ray.xz-vec2(sin(phi),cos(phi))*(rimRadius-.29);
      float shadow = exp(-dot(seat,seat)*3.2);
      float grit = exp(-abs(t-0.4)*3.6)*exp(-fault*1.42);
      lit *= 1.0-0.94*up*shadow*paving;
      lit += paving*rock*up*(gold*(0.28*exp(-fault*1.36)+1.5*seam*exp(-fault*1.93))+white*grit*small.w);
      lit += wall*rock*up*gold*0.14*exp(-abs(r-3.0)*0.64);
    }
    // Magma fills the joints before a discharge tears through them.
    if(blessings[1].w>=0.0 && fire<0.0){
      float t = blessings[1].w;
      float charge = fract(t/2.8);
      float fuel = smoothstep(0.0,0.25,t)*(1.0-smoothstep(11.2,13.0,t));
      float glow = exp(-max(t-0.23,0.0)*3.0-0.3*distance(world,blessings[1].xyz));
      lit += masonry*ember*rangeMask*fuel*rock*(glow+paving*exp(-abs(length(ray.xz)-1.73)*2.5)*(0.06+0.43*charge*charge))*(seam+chips*0.4+0.05);
    }
    if(impacts[2].w>=0.0){
      float t = impacts[2].w;
      float range = length(world.xz-impacts[2].xz);
      float rent = t*18.0-range+5.7*(fiber-0.45)+0.84*sin(world.x*4.2+world.z);
      float flash = (1.0-smoothstep(0.43,0.95,t))*smoothstep(0.0,0.065,t)*smoothstep(-0.34,0.16,rent)*(1.0-smoothstep(5.2,8.2,range+fiber*1.2));
      float lava = exp(-abs(rent)*1.11);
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
    if(blessings[3].w>=0.0){
      float t = blessings[3].w;
      float speed=clamp(blessings[3].y/10.0,0.0,1.0);
      vec2 drift=blessings[3].xz;
      float along=dot(ray.xz,drift);
      float lateral=dot(ray.xz,vec2(-drift.y,drift.x));
      vec2 track=vec2(along*.15-t*motion*.89,lateral*.38);
      vec4 grit=readTile(grain,track+vec2(.08*fiber,.09*sin(along*4.1+t*motion*7.0)));
      float crosswind=lateral+.14*sin(3.5*along-5.7*motion*t)+.36*(grit.r-.5);
      float sand=exp(-abs(abs(crosswind)-.66-.32*along)*2.62);
      float wake=smoothstep(-.7,.78,along)*(1.0-smoothstep(1.9,3.7+speed,along));
      float kick=exp(-t*3.0)+exp(-abs(t-12.1)*6.0);
      float grains=smoothstep(.35,.7,.52*grit.x+.32*grit.w+.16*small.w);
      lit+=vec3(.185,.108,.044)*paving*(.5+rock)*grains*(kick*exp(-dist*.42)+sand*wake*speed*(.31+.76*motion));
    }
    float gapToPaw=20.0;
    float stepPhase=0.0;
    vec2 pawDelta=vec2(0.0);
    if(afflictions[3].w>=0.0 || omens[0].w>=0.0){
      for(int idx=0;idx<4;idx++){
        float sep=distance(world.xz,paws[idx].xy);
        if(sep<gapToPaw){gapToPaw=sep;stepPhase=paws[idx].w;pawDelta=world.xz-paws[idx].xy;}
      }
    }
    if(afflictions[0].w>=0.0){
      float t = afflictions[0].w;
      float reach = length(ray.xz);
      float ooze = readTile(grain,stone*0.19+vec2(0.0,t*0.028*drift)).r;
      float level = ooze+0.46*fiber-0.42*h-0.39*smoothstep(12.0,14.0,t);
      float tar = smoothstep(0.0,0.32,t-reach*0.085)*paving*(1.0-smoothstep(1.7,3.58,reach))*(1.0-smoothstep(13.1,14.0,t));
      float pool = smoothstep(0.52,0.67,level);
      lit = mix(lit,soot*0.4+vec3(0.009,0.007,0.006)*n.z,tar*pool*0.88);
      lit += vec3(0.18,0.15,0.14)*rock*tar*(1.0+exp(-abs(t-12.3)*5.0))*(exp(-abs(level-0.63)*37.0)*0.38+pow(ooze,7.0)*pool);
    }
    if(afflictions[2].w>=0.0 && paving>0.0 && dist<5.6){
      // Sample the current scene through chipped, independently canted facets.
      // The image comes from the same colour buffer as the stone and live eyes.
      float age=afflictions[2].w;
      float best=2.0;
      vec2 shard=vec2(2.0);
      vec2 owner=vec2(0.0);
      vec2 across=vec2(0.0);
      for(int idx=0;idx<4;idx++){
        vec2 spoke=paws[idx].xy-eye.xz;
        float span=max(0.1,length(spoke));
        vec2 radial=spoke/span;
        vec2 side=vec2(-radial.y,radial.x);
        float anchor=2.05+0.83*fract(paws[idx].x*0.024+paws[idx].y*0.017)-0.10*(span-4.0);
        vec2 cell=vec2(dot(ray.xz,side)*1.31,dot(ray.xz,radial)-anchor);
        float score=dot(cell,cell);
        if(score<best && span<10.0){best=score;shard=cell;owner=paws[idx].xy;across=side;}
      }
      if(best<1.44){
        vec2 cut=floor(shard*88.0)/88.0;
        float slope=.68*sin(dot(across,vec2(6.25,8.81)));
        float bevel=min(.66-abs(cut.x+cut.y*slope),.75-abs(cut.y-cut.x*slope));
        float rim=min(bevel,0.72-abs(cut.y*.84+cut.x*.73))-.19*max(0.0,small.w-.47)-.13*max(0.0,n.r-.5);
        float split=cut.x+.18+.19*slope-(.46+.53*slope)*cut.y;
        float slash=cut.y+.12-.23*slope+(.69-.52*slope)*cut.x;
        float thin=min(abs(split),min(abs(slash),abs(cut.x+cut.y*.26-.46)));
        float edge=min(rim,thin-.012)-.009*(n.w-.41);
        float faceId=step(0.0,split)+2.0*step(0.0,slash)+4.0*step(.46,cut.x+cut.y*.26);
        float tilt=sin(faceId*4.31+1.23);
        float rate=smoothstep(0.0,.37,age)*(1.0-smoothstep(11.17,12.0,age));
        if(edge>-.024){
          vec2 glassPoint=owner-across*(cut.x*.94+tilt*.068);
          vec4 reflected=glassVP*vec4(glassPoint.x,0.76-cut.y*1.26+.08*tilt,glassPoint.y,1.0);
          vec2 imageUV=vec2(.5)+reflected.xy/max(.01,reflected.w)/vec2(2.0,Y_SIGN);
          vec3 image=readScene(beauty,imageUV);
          float polish=exp(-abs(cut.x+.41*cut.y-.29*tilt)*16.0);
          float scratch=step(.958,fract((cut.x+cut.y*.68)*9.2))*step(.57,fiber);
          vec3 silver=vec3(.62,.76,.84);
          vec3 pane=image*vec3(1.68,1.92,2.04)*(1.07+.31*tilt)+silver*(.004+.029*polish+.002*n.w+.036*scratch);
          float chip=step(.0,edge)*(1.0-smoothstep(.0,.022,edge));
          float glint=chip*(.033+.15*small.w+.46*polish+exp(-abs(age-10.4)*7.0));
          pane=pane*smoothstep(-.009,.027,edge)+silver*glint;
          lit=mix(lit,pane,rate*paving);
        }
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
      float t = omens[0].w;
      // Resolve each trail on a single wall axis and keep its coordinate
      // unchanged past the corner, across the foot of the wall.
      float edgeDist = min(joint.x,joint.y);
      float s = mix(world.z,world.x,step(joint.y,joint.x));
      float cell = s*1.72+0.22*sin(s*3.6)+0.08*sin(s*9.25);
      float id = floor(cell);
      float seed = fract(sin(id*19.1)*173.21);
      float width = 0.056+0.27*fract(sin(id*72.54)*61.7);
      float height = max(0.0,h);
      float bend = 0.051*sin(height*3.61+id)+0.017*sin(height*10.4+id*8.7);
      float lateral = abs(fract(cell)-0.5+bend);
      float age = max(0.0,t-0.04-1.03*fract(seed*13.341));
      float fall = 4.55-age*age*(4.56+8.5*seed);
      float tip = max(-0.32,fall);
      float bead = exp(-abs(height-tip-0.12)*6.4);
      float radius = width*(0.79+0.76*bead+0.16*sin(height*3.1+id)+0.17*(fiber-0.5));
      float lip = length(vec2(lateral,max(0.0,tip+0.11-height)*2.4*radius))-radius;
      float run = (1.0-smoothstep(-0.018,0.018,lip))*smoothstep(0.0,0.14,age);
      float face = (1.0-smoothstep(0.016,0.052,edgeDist))*(1.0-smoothstep(3.54,4.58,height+0.65*(fiber-0.5)));
      float pool = smoothstep(-0.34,0.1,-fall)*exp(-edgeDist*4.5)*run;
      float ink = smoothstep(0.0,0.16,t)*(1.0-smoothstep(18.0,20.0,t));
      float spread = smoothstep(0.0,0.53,t-0.068*dist-0.18);
      float stain = smoothstep(0.46,0.62,n.x+small.w*0.13+0.09*spread);
      float foot = 1.0-smoothstep(0.0,0.45+0.62*seed,height);
      float root = 1.0-smoothstep(0.01,0.24+seed*0.22,lateral-radius);
      float wash = max(run,root*foot*smoothstep(-0.16,0.3,-fall));
      float join = smoothstep(0.24,0.56,n.x+0.14*small.w+0.11*wash);
      float soak = smoothstep(0.26,0.69,fiber+0.09*small.w);
      float floorInk = max(stain*spread, pool*join*0.43+0.4*spread*soak);
      // Split the running ink into ragged fingers. A print floods back from
      // the broken edges as its owner lifts the next paw.
      float gait=fract(stepPhase*.16);
      vec2 heel=pawDelta+vec2(.19*sin(stepPhase*.39),.11*cos(stepPhase*.77));
      vec4 tear=readTile(grain,heel*vec2(.31,.083)+vec2(.17*stepPhase,.034*t));
      float flow=heel.x+.33*heel.y+.13*sin(heel.y*7.1+stepPhase*.37)+.49*(tear.x-.5);
      float tongue=abs(flow+.19*sin(flow*13.5-stepPhase*.27));
      float reach=smoothstep(.05,.83,abs(heel.y)+.29*(tear.z-.45));
      float rag=tongue+.53*(tear.w-.46)+.29*(fiber-.49)+reach*.66;
      float tide=.08+.21*sin(gait*3.14);
      float washback=smoothstep(tide-.11,tide+.13,rag);
      float black=max((1.0-paving)*face*wash,paving*floorInk*washback);
      float fringe=exp(-abs(rag-tide)*19.0)*smoothstep(.43,.71,tear.z+small.w*.19)*(1.0-reach);
      lit+=vec3(.195,.17,.205)*ink*fringe*paving*rock*(1.0+exp(-abs(t-18.1)*6.0));
      lit *= 1.0-ink*black*(0.43+0.48*(1.0-smoothstep(0.47,1.42,t)));
      float wet = exp(-abs(lip+0.018)*52.0)*(0.25+bead*0.85+0.25*sin(2.36*height+id));
      lit += vec3(0.12,0.105,0.16)*ink*face*run*wet*(1.0-paving);
    }
    if(omens[2].w>=0.0){
      float t = omens[2].w;
      float local=t-0.039*distance(world,omens[2].xyz);
      float lastDrop=exp(-abs(t-18.45)*6.0-abs(length(ray.xz)-1.72)*8.0);
      lit+=lastDrop*paving*rock*frost*0.07;
      float rinse=smoothstep(0.0,0.14,local)*(1.0-smoothstep(0.18,0.55,local))*(1.0-smoothstep(0.78,1.0,t));
      vec4 water = readTile(grain,stone*0.11+vec2(t*0.06,-t*0.08)*drift);
      float focus = abs(water.r+0.4*n.r-0.68);
      float caustic = exp(-focus*39.0)+water.y*0.43;
      lit += frost*rock*rinse*(0.053+caustic*0.26)*(0.51+0.63*low);
      lit = mix(lit,readScene(beauty,coord+(water.zw-vec2(0.5))*0.009*motion),0.23*rinse);
    }
    if(omens[3].w>=0.0 && ice<0.0 && fire<0.0){
      float t = omens[3].w;
      vec3 a = world-omens[3].xyz;
      float emberHold = smoothstep(0.0,0.1,t)*(1.0-smoothstep(13.0,15.0,t));
      float flake = readTile(grain,vec2(a.x+a.z,a.y-t*1.3*drift)*0.22).r;
      float spot = exp(-dot(a.xz,a.xz)*3.6-abs(a.y-0.26)*2.3);
      float heat = exp(-t*3.3);
      lit *= 1.0-emberHold*spot*(0.34+0.62*flake)*(1.0-heat);
      lit += emberHold*spot*heat*(ember+gold*flake)*rock*0.86;
    }
    if(objects[0].w>=0.0){
      float t = objects[0].w;
      vec3 a = world-objects[0].xyz;
      float joint = abs(a.x+0.51*a.z+0.48*(fiber-0.5));
      float sap = exp(-abs(joint-max(0.0,0.79-t*4.7))*11.0);
      float heal = smoothstep(0.0,0.055,t)*(1.0-smoothstep(0.16,0.38,t))*exp(-length(a)*0.57);
      lit += (vec3(0.91,0.06,0.12)*(0.19+sap)+white*sap*small.w)*heal*rock*(0.12+0.88*paving);
    }
    if(objects[1].w>=0.0){
      float t = objects[1].w;
      float stain = smoothstep(0.0,0.21,t)*(1.0-smoothstep(0.96,1.75,t))*paving;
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
          vec3 sepia = vec3(0.121,0.073,0.039)*(0.45+0.71*n.y+0.46*n.w);
          float coverage = stain*(1.0-0.58*lip)*(1.0-smoothstep(6.2,10.5,dist));
          lit = mix(lit,sepia+c*0.32+vec3(0.85,0.64,0.28)*wet,coverage);
        }
      }
    }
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
      float release = smoothstep(0.0,0.085,t)*(1.0-smoothstep(0.23,0.96,t));
      float lip = exp(-abs(a.y-0.061)*12.0-dot(a.xz,a.xz)*5.7);
      lit += release*gold*(lip*0.61+paving*exp(-length(a.xz)*1.8)*rock*0.34+min(0.062,l*3.0)*exp(-length(a)*1.3));
      // Intersect the view ray with dust rising across the width of the lid.
      vec3 toChest = objects[3].xyz-eye.xyz;
      vec3 view = ray/max(0.001,dist);
      float along = dot(toChest,view);
      vec3 plume = view*along-toChest;
      float width = length(plume.xz);
      float up = max(0.0,plume.y);
      float cover = smoothstep(-0.04,0.14,dist-along)*step(0.0,along)*smoothstep(-0.018,0.098,plume.y);
      float fan = cover*exp(-width*width/(0.064+0.132*up))*exp(-up*1.38);
      vec4 dust = readTile(grain,vec2((plume.x+plume.z)/(0.64+up),up-t*2.6*drift)*0.28);
      float torchlight = pow(max(0.0,dust.r*1.33),4.0);
      lit += (gold*(0.096+torchlight*.55+0.58*exp(-up*7.2))+white*dust.g*step(0.59,dust.w))*fan*release*(0.4+0.6*motion);
    }
    if(impacts[0].w>=0.0){
      float t = impacts[0].w;
      vec2 a = world.xz-impacts[0].xz;
      float k = impacts[0].y;
      float angle = ANGLE(a.x+0.001,a.y);
      float x = abs(a.x+0.77*a.y);
      float radial = length(a);
      float y = h-1.05;
      float rise = smoothstep(0.04,0.41,t);
      float sigil = 0.0;
      vec3 alloy = white;
      if(k<0.5){
        float ribs = abs(fract(0.955*angle+0.36*radial-0.51*rise+0.46*fiber)-0.5);
        sigil = exp(-ribs*5.8)*smoothstep(-0.9,0.06,1.53*rise-h+0.34*x);
      }else if(k<1.5){
        alloy = vec3(0.15,0.069,0.023);
        sigil = seam*paving*exp(-abs(radial-0.66)*4.4);
        float hit = exp(-abs(t-0.46)*26.0);
        lit += vec3(1.0,0.26,0.04)*hit*exp(-4.6*radial-3.7*abs(h-1.26));
        float dust = exp(-abs(t-0.57)*8.0-abs(radial-0.85)*3.1-abs(h)*3.4);
        lit += vec3(0.25,0.14,0.064)*dust*(0.28+small.w);
    }else if(k<2.5){
        float lens = abs(y+0.37*a.y)-(1.42-x*x*0.66)*sin(3.14*rise*0.89);
        sigil = exp(-abs(lens)*8.0)+exp(-x*8.0)+0.42*exp(-abs(radial-0.64)*11.0);
        alloy=vec3(0.96,0.23,0.05);
      }else{
        float crest = min(x,abs(x-0.76));
        sigil = exp(-abs(h-2.4*rise+crest*2.9+0.42*x)*7.0)+exp(-crest*9.0);
        alloy=gold;
      }
      float gleam = smoothstep(0.0,0.11,t)*(1.0-smoothstep(0.44,1.1,t));
      // Sample the plume behind the metal, clipped by the actual key and walls.
      vec2 dir = normalize(ray.xz+vec2(0.00001));
      vec2 pedestal = impacts[0].xz-eye.xz;
      float along = dot(pedestal,dir);
      float across = abs(dot(pedestal,vec2(dir.y,-dir.x)));
      float height = eye.y+along*ray.y/max(0.001,length(ray.xz));
      float behind = smoothstep(0.01,0.26,length(ray.xz)-along)*step(0.0,along);
      float veil = behind*exp(-across*across*1.3)*smoothstep(0.05,0.51,height)*(1.0-smoothstep(0.6,2.4,height));
      vec4 sparks = readTile(grain,vec2(across*0.76,height*0.21-t*0.61*drift));
      float grainLight = smoothstep(0.31,0.72,sparks.r+0.13*sparks.w);
      float shape = 0.0;
      if(k<0.5){
        float arc = across/(0.55+height*height*0.53);
        shape = pow(0.5+0.5*cos(arc*22.0-rise*3.1),6.0);
      }else if(k<1.5){
        shape = 0.0;
    }else if(k<2.5){
        float focus = abs(height-1.33+across*0.06);
        shape = exp(-focus*17.0)*(1.0-smoothstep(0.39,0.84,t))*1.85;
      }else{
        float spire = abs(across-0.39-0.23*height);
        shape = exp(-spire*13.0)*(0.35+sparks.r)+0.65*exp(-abs(across-0.34+0.072*sparks.w)*18.0)*smoothstep(0.12,0.31,t);
      }
      float loft = smoothstep(0.0,0.19,t)*(1.0-smoothstep(0.34,0.96,t));
      lit += (1.0-step(0.5,k)*step(k,1.5))*veil*loft*(0.5+0.5*motion)*(alloy*shape*(0.24+0.93*grainLight)+white*sparks.g*step(0.72,sparks.w));
      float stamp = exp(-length(a)*0.74)*gleam;
      lit += rock*stamp*(alloy*(0.21+sigil+chips*0.39)+white*sigil*0.43);
    }
    if(impacts[1].w>=0.0){
      float t = impacts[1].w;
      vec3 a = world-vec3(impacts[1].x,0.0,impacts[1].z);
      float reach = length(a.xz);
      // Project the seven moving bars (GateKit, 37 cm pitch) into the room.
      float yaw = impacts[1].y;
      float along = abs(dot(a.xz,vec2(sin(yaw),cos(yaw))));
      float across = dot(a.xz,vec2(cos(yaw),-sin(yaw)));
      float aperture = smoothstep(0.01,0.68,t);
      float lane = across/(1.0+along*0.42);
      float gap = abs(fract(lane/0.37+0.5)-0.5);
      float penumbra = min(0.23,along*0.042);
      float bars = smoothstep(0.14-penumbra,0.15+penumbra,gap)*(1.0-smoothstep(1.04,1.23,abs(lane)));
      bars *= smoothstep(0.2,1.42,along)*smoothstep(0.0,0.34,aperture)*(0.31+0.69*n.z);
      float spill = smoothstep(0.0,0.31,t-0.086*reach)*(1.0-smoothstep(0.64,2.1,t));
      float grit = readTile(grain,vec2(a.x+a.z,a.y+t*t*3.4*drift)*0.32).x;
      lit += masonry*rock*spill*exp(-reach*0.25)*(gold*(0.12+bars*paving)*smoothstep(0.92,1.32,reach)+white*smoothstep(0.54,0.71,grit)*chips);
    }
    // Compress only the new light. Keep the approved ice and fire curves intact.
    vec3 gain = max(vec3(0.0),lit-c);
    c = min(c,lit)+gain/(vec3(1.0)+gain*1.43);
  }
  return c;
`;

export const powerGLSL = /* glsl */ `
  uniform sampler2D uDepth;
  uniform sampler2D uTile, uInk;
  uniform vec4 uClock, uRelic, uEye;
  uniform vec3 uPyre;
  uniform mat4 uInverseVP,ublessings,uafflictions,uomens,uobjects,uimpacts,upaws,uGlassVP;
  vec4 readTile(sampler2D tex,vec2 p){return texture2D(tex,fract(p));}
  float readInk(sampler2D tex,vec2 p){return texelFetch(tex,ivec2(p),0).r;}
  float readDepth(sampler2D tex,vec2 p){return texture2D(tex,p).r;}
  vec3 readScene(sampler2D tex,vec2 p){return texture2D(tex,p).rgb;}
  vec3 powers(vec3 source, vec2 coord, sampler2D beauty, sampler2D zMap, sampler2D grain, sampler2D inkTrail,
    vec4 clock, vec4 relic, vec4 eye, vec3 pyre, mat4 inverseVP,mat4 blessings,mat4 afflictions,mat4 omens,mat4 objects,mat4 impacts,mat4 paws,mat4 glassVP) {
    ${surface.replaceAll("ANGLE", "atan").replaceAll("Y_SIGN", "2.0").replace("Z_SCALE", "2.0").replace("Z_BIAS", "-1.0")}
  }
`;

// Only local declarations and vector constructors differ in the arithmetic above.
// WebGPU's texture origin is at the top and NDC depth already runs from 0 to 1.
export const powerWGSL = /* wgsl */ `
  fn powers(source: vec3f, coord: vec2f, beauty: texture_2d<f32>, zMap: texture_depth_2d,
    grain: texture_2d<f32>, inkTrail: texture_2d<f32>, clock: vec4f, relic: vec4f, eye: vec4f, pyre: vec3f, inverseVP: mat4x4f,blessings: mat4x4f,afflictions: mat4x4f,omens: mat4x4f,objects: mat4x4f,impacts: mat4x4f,paws: mat4x4f,glassVP:mat4x4f) -> vec3f {
    ${surface
      .replaceAll("ANGLE", "atan2")
      .replaceAll("int idx=0", "var idx=0")
      .replaceAll("Y_SIGN", "-2.0")
      .replace("Z_SCALE", "1.0")
      .replace("Z_BIAS", "0.0")
      .replace(/\b(?:float|vec[234]) (\w+)\s*=/g, "var $1 =")
      .replace(/\b(vec[234])\(/g, "$1f(")}
  }
  fn readTile(tex: texture_2d<f32>, p:vec2f) -> vec4f {
    return textureLoad(tex,vec2i(fract(p)*256.0),0);
  }
  fn readInk(tex: texture_2d<f32>, p:vec2f) -> f32 {return textureLoad(tex,vec2i(p),0).r;}
  fn readDepth(tex: texture_depth_2d,p:vec2f) -> f32 {
    return textureLoad(tex,vec2i(clamp(p,vec2f(0.0),vec2f(0.99999))*vec2f(textureDimensions(tex))),0);
  }
  fn readScene(tex: texture_2d<f32>,p:vec2f) -> vec3f {
    return textureLoad(tex,vec2i(clamp(p,vec2f(0.0),vec2f(0.99999))*vec2f(textureDimensions(tex))),0).rgb;
  }
`;
