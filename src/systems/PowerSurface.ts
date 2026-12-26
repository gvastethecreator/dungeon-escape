import { GRAIN_SCALE, INK_SIZE } from "./MapInk";

// Both backends shade the same visible surface, including the view model.
// Use explicit texel reads so branches can skip all work between events.
const surface = /* glsl */ `
  float ice = clock.x;
  float fire = clock.y-1.0;
  float motion = clock.w;
  if (ice < 0.0 && clock.y < 0.0 && relic.w <= 0.0 && clock.z == 0.0) {return source;}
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
    // A second, refracted silhouette behind the rind. Frost grows in from the bevel.
    vec2 bevel = floor(abs(p)*vec2(416.0,240.0))/vec2(416.0,240.0);
    float edgeIce = max(bevel.x,bevel.y);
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
    vec4 fern=readTile(grain,floor(p*vec2(452.0,262.0))/256.0);
    float rime=smoothstep(.435,.519,edgeIce+.086*(fern.r-.48)+.048*fern.y)*wake*(1.0-thaw);
    float crystal=step(.57,fern.w+.39*fern.y);
    c+=vec3(.29,.72,.97)*rime*(.033+.25*crystal+.56*fern.y);
    c+=vec3(.27,.71,.9)*coat*(1.0-smoothstep(.39,.93,dist))*(.043+.25*vein+.12*crystal);
    c += vec3(0.25,0.8,1.0)*(front*0.52+impulse*0.1)*relief;

  }
  if(clock.y >= 0.0){
    vec3 heart = pyre+vec3(.0,1.03,.0);
    float sphere = distance(world,heart);
    float pavingHeat = 1.0-smoothstep(.047,.19,abs(world.y-pyre.y));
    float grout = smoothstep(.31,.68,n.y)*(.35+.65*small.x)*pavingHeat;
    if(fire < .34){
      float age = clock.y;
      float red = smoothstep(.0,.33,age)*(1.0-smoothstep(1.0,1.34,age));
      float flood = smoothstep(-.81,.91,age*17.0-sphere-1.43*abs(world.y)+fiber);
      float ledge = readDepth(zMap,coord+vec2(.0019*sign(p.x),Y_SIGN*.0018));
      float edge = smoothstep(.0002,.0019,ledge-depth)*smoothstep(.57,1.33,dist);
      float carbon = smoothstep(.011,.27,l);
      vec3 printRed = vec3(.42,.006,.003)*(.062+.72*carbon+.13*step(.48,fiber))+vec3(.46,.115,.018)*smoothstep(.34,.78,l);
      printRed += vec3(.73,.033,.004)*(edge+grout*1.03)*(.54+.46*flood);
      printRed += vec3(.65,.18,.008)*edge*step(.39,fiber);
      c=mix(c,printRed,red*(.31+.69*flood));
      c+=red*vec3(.15,.002,.001)*p.y*p.y*(.29+fiber);
    }
    if(fire >= .0){
      float waveDist = sphere-11.5*fire;
      float front = (1.0-smoothstep(.0,.47,abs(waveDist)))*(1.0-smoothstep(.86,1.29,fire));
      float tailHeat = smoothstep(.0,.26,fire)*(1.0-smoothstep(.48,3.38,fire));
      float edgeHeat = smoothstep(.065,.44,length(p));
      vec2 convection = readTile(grain,coord*vec2(2.04,.71)-vec2(.0,Y_SIGN*fire*.29)).xy-vec2(.5);
      vec2 refractUV = p*front*.13+tailHeat*(vec2(.053,.021)*convection+vec2(.009,.004)*sin(27.0*p.yx+fire*5.1))*(.19+edgeHeat);
      c=mix(c,readScene(beauty,coord+motion*refractUV),motion*max(.87*front,tailHeat*(.21+.56*edgeHeat)));
      float hot = front*(.18+.36*step(.45,front)+.54*step(.87,front))*(.32+.74*fiber)*(.11+.89*max(pavingHeat,smoothstep(1.9,2.5,world.y)));
      c+=vec3(1.13,.216,.017)*hot+vec3(.67,.46,.14)*step(.91,front)*pavingHeat*small.y;
      c+=vec3(1.47,.141,.008)*tailHeat*grout*(1.0-smoothstep(.03,.12,abs(world.y-pyre.y)))*step(waveDist,.0);
    }
  }
  if(fire >= 0.0 && fire < 2.6){
    float flare = smoothstep(0.08,0.18,fire)*(1.0-smoothstep(0.17,0.47,fire));
    float fade = 1.0-smoothstep(0.41,1.17,fire);
    float dark = 1.0-smoothstep(0.08,0.16,fire);
    float energy = 0.35+0.65*motion;
    c *= 1.0-0.14*dark*energy;
    vec3 offset = world-pyre;
    float reach = length(offset.xz);
    float r = fire*11.5;
    float tail = 1.0-smoothstep(1.1,2.6,fire);
    float burn = smoothstep(-0.3,0.55,r-reach+fiber*1.6-0.8)*tail*smoothstep(0.1,0.19,fire);
    float wave = exp(-abs(r-reach+2.2*fiber-1.0)*0.9)*fade*(.22+.78*smoothstep(.74,1.2,abs(offset.y-1.06)));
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
    float flame = (.54*step(-.09,fireline)+.46*step(.32,fireline))*visible;
    vec2 quill=floor(p*vec2(390.0,227.0))/vec2(390.0,227.0);
    float span=abs(quill.x);
    float altitude=quill.y*Y_SIGN+.34-(fire-.134)*1.89;
    float flight=span+.03*(lick.x-.5);
    float arc=altitude-.34*sin(7.1*flight)-3.17*flight*flight*flight;
    float barbs=flight*23.0-arc*3.9;
    float tip=fract(barbs);
    float feather=1.0-abs(2.0*tip-1.0);
    float notch=sin(floor(barbs)*24.31)*.032;
    float fold=.112-.186*flight+notch;
    float torn=arc+.16*(lick.w-.5)+.14*(smoke.y-.5);
    float wing=step(flight,.388+.031*sin(arc*18.0))*step(torn,fold+.127*feather)*step(-fold*1.24-.091*feather,torn);
    float breast=step(span,.021+.008*lick.y-.088*abs(altitude+.021));
    float coal=step(abs(torn),fold*(.37+.74*feather))*step(.15,tip);
    float plumeLight=step(.086,fire)*step(fire,.222)*energy*step(.41,dist);
    c+=plumeLight*(wing*(vec3(.89,.077,.004)+coal*vec3(1.26,.43,.028)+vec3(.93,.61,.16)*step(abs(torn),.021))+vec3(1.8,.83,.17)*breast);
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
    if(impacts[3].w>=0.0){
      vec2 slash=world.xz-impacts[3].xz;
      float age=impacts[3].w;
      float direction=impacts[3].y;
      float scar=abs(dot(slash,vec2(sin(direction),cos(direction)))+.16*(n.x-.5)+.058*(small.r-.5));
      float mark=(1.0-smoothstep(.46,1.04,length(slash)))*paving*(1.0-smoothstep(2.6,4.2,age));
      lit*=1.0-.92*mark*(1.0-smoothstep(.044,.19,scar));
      lit+=mark*(1.0-step(.012+.023*small.x,scar))*ember*(.18+small.w*small.w*1.9)*exp(-1.58*age);
    }
    if(impacts[2].w>=0.0){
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
    if(blessings[3].w>=0.0 && paving>0.0 && motion>0.0 && dist<6.0){
      float t = blessings[3].w;
      float speed=clamp(blessings[3].y/10.0,0.0,1.0);
      vec2 drift=blessings[3].xz;
      float along=dot(ray.xz,drift);
      float lateral=dot(ray.xz,vec2(-drift.y,drift.x));
      vec2 tile=floor(vec2(along,lateral)*37.0)/37.0;
      float eddy=tile.x*.84+t*motion*3.84;
      vec4 grit=readTile(grain,vec2(eddy*.11,tile.y*.37));
      float kick=smoothstep(.66,1.0,speed);
      float wind=abs(tile.y)+.21*sin(eddy*2.6+tile.y*3.8)+.2*(grit.r-.5);
      float tear=abs(wind-.72-.16*tile.x)+.32*abs(grit.w-.49);
      float dust=fract(eddy*.66+grit.r*.45+.27*sin(tile.y*18.0)+.21*tile.y);
      float streak=(step(tear,.31)*.17+step(tear,.23)*.31+step(tear,.105)*.65)*smoothstep(.15,.83,dust);
      float gap=10.0;
      for(int idx=0;idx<4;idx++){gap=min(gap,length(world.xz-paws[idx].xy));}
      float wake=smoothstep(.24,.92,gap+.33*(small.r-.55))*smoothstep(-.5,.71,along)*(1.0-smoothstep(2.6,4.5,along));
      lit+=vec3(.71,.29,.045)*paving*wake*streak*speed*(.06+.145*kick)*motion;
    }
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
    if(afflictions[3].w>=0.0 || (omens[0].w>=0.0 && masonry>0.0)){
      for(int idx=0;idx<4;idx++){
        float sep=distance(world.xz,paws[idx].xy);
        if(sep<gapToPaw){gapToPaw=sep;stepPhase=paws[idx].w;}
      }
    }
    if(afflictions[0].w>=0.0 && paving>0.0 && dot(ray.xz,ray.xz)<11.56){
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
      float edge=2.61-reach+1.53*flow.x+.99*flow.y+.49*(roll-.5)+.12*(grit-.5)-.48*(1.0-life);
      float volume=smoothstep(-.042,.091,edge);
      if(edge>-.19){
        float crest=exp(-34.0*(edge-.16)*(edge-.16));
        float wrinkle=sin(11.0*(reach-1.15*flow.x)+roll*4.0+grit*.9-1.13*t);
        float ridge=.48+.32*wrinkle+.2*sin(8.0*roll+edge*32.0+flow.x*6.0);
        float grainSlope=mist(grain,fold*2.31+flow*.3+vec2(.021,-.014))-grit;
        float furrow=sin(33.0*edge+roll*9.0+grit*3.4);
        float reliefTar=.04+.54*ridge+.67*crest+.73*(grit-.46)+.097*furrow+1.08*grainSlope;
        reliefTar*=.66+.34*smoothstep(.01,.16,edge);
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
        float flame=smoothstep(-.001,.24,omens[3].w)*(1.0-smoothstep(.09,.54,abs(p.x-.31)));
        vec3 pitch=vec3(.003,.0018,.0014)+vec3(.041,.022,.014)*max(.0,reliefTar)*(.59+.51*relief+flame*.31);
        pitch+=vec3(.078,.029,.008)*flame*(crest+.23*swell*dome)*ridge;
        lit*=1.0-.52*life*paving*smoothstep(-.19,.0,edge);
        lit=mix(lit,pitch,life*paving*volume);
      }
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
      float life=smoothstep(.06,.41,t)*(1.0-smoothstep(18.1,20.0,t));
      float climb=smoothstep(.15,1.32,t);
      vec2 paper=floor(vec2(world.x+.83*world.z,h)*32.0)/32.0;
      float breath=t*drift;
      float varnish=.52+.48*smoothstep(.24,.69,fiber);
      float wet=step(.34,small.x);
      if(dist<1.21){
        float drink=(1.0-smoothstep(.55,1.21,dist))*life*step(.11,l);
        lit*=1.0-drink*(.28+.54*wet)*(.54+.46*sin(3.15*breath+ray.x*3.7+ray.y*7.0));
      }
      if(paving>0.0){
        float moat=smoothstep(.38,1.21,gapToPaw+.49*(fiber-.5)+.11*sin(stepPhase));
        float stain=step(.41,fiber+.085*sin(paper.x*2.6+breath));
        lit*=1.0-life*paving*moat*(.55+.37*stain);
      }
      float gutter=min(joint.x,joint.y);
      float footInk=.0;
      float rootLength=.0;
      if(paving>.0 && dist<17.0){
        // Find the visible wall above this floor texel, then fold the mural
        // around its base in world space. Open doorways break the ink.
        vec2 atWall=coord+vec2(.0,Y_SIGN*.039);
        float sampleDepth=readDepth(zMap,atWall);
        vec4 projectedWall=inverseVP*vec4((atWall-vec2(.5))*vec2(2.0,Y_SIGN),sampleDepth*Z_SCALE+Z_BIAS,1.0);
        vec3 point=projectedWall.xyz/max(.0001,projectedWall.w);
        vec2 lines=abs(fract(point.xz/2.4)-vec2(.5))*2.4;
        vec2 baseXZ=mix(vec2(point.x,world.z),vec2(world.x,point.z),step(lines.y,lines.x));
        rootLength=length(world.xz-baseXZ);
        footInk=paving*step(.026,point.y)*(1.0-smoothstep(.006,.032,min(lines.x,lines.y)))*(1.0-smoothstep(.99,3.12,rootLength));
        paper.x=mix(paper.x,floor((baseXZ.x+.83*baseXZ.y)*32.0)/32.0,step(.01,footInk));
      }
      if((footInk>0.0 || wall>0.0 || (gutter<.022 && h>.0)) && dist<17.0){
        paper.y+=rootLength*.91;
        paper.x+=rootLength*.11*sin(3.0*paper.x+breath);
        paper.y+=.31*sin(paper.x*1.68+breath*.49)*(1.0-smoothstep(.0,.89,paper.y));
        float stem=paper.x+.18*sin(paper.x*1.7+paper.y*2.1+breath)+.082*sin(paper.y*5.42+breath)+.18*sin(paper.x*2.6+paper.y);
        stem+=.095*(fiber-.46);
        float tooth=abs(fract(stem*.91)-.5);
        float shade=sin(floor(stem*.91)*19.95+sin(paper.x*1.53));
        float tip=(2.33+1.16*shade+.37*sin(1.9*breath+paper.x))*climb;
        float rag=tooth-.454+.39*paper.y/max(.22,tip)+.121*(fiber-.5);
        float spine=step(rag,0.0);
        float nib=step(abs(rag),.023+.037*paving)+.29*step(abs(rag+.082),.021);
        float stroke=step(rag,.0)*step(-.133,rag);
        float face=max(footInk,step(.004,h)*(1.0-smoothstep(.006,.022,gutter)))*(1.0-smoothstep(10.0,17.0,dist))*smoothstep(.51,1.0,gapToPaw);
        float tongues=step(.29,shade+.43*fiber)*smoothstep(.3,1.76,paper.y);
        face*=1.0-.61*tongues;

        float shroud=life*(.19+.78*spine)*face;
        lit*=1.0-shroud;
        lit+=paving*face*vec3(.069,.036,.201)*(.49+.51*wet)*life*spine;
        lit+=vec3(.114,.065,.34)*(nib+.37*stroke)*life*face*varnish*(.36+.64*wet);
      }
      lit*=1.0-life*(1.0-masonry)*.32*(1.0-smoothstep(.11,.46,l));
      float blink=fract(t/4.1)*4.1;
      float iris=smoothstep(.74,.92,blink)*(1.0-smoothstep(1.73,1.91,blink));
      vec3 gaze=omens[0].xyz;
      vec3 look=ray/max(.01,dist);
      if(iris>=.01 && dot(gaze,look)>=.88 && dist>=1.21){
        vec2 lid=floor(vec2(dot(look.xz,vec2(-gaze.z,gaze.x))*13.6,(look.y-gaze.y)*14.2)*23.0)/23.0;
        lid.y+=.43*lid.x+.07*sin(lid.x*2.7);
        float slit=abs(lid.y)+.49*pow(abs(lid.x),1.49);
        float blinkMask=life;
        float pupil=step(.12,abs(lid.x+.19*sign(dot(gaze,vec3(inverseVP[0].xyz))))+.17*abs(lid.y));
        float rim=step(slit,.65*iris);
        vec3 amber=mix(vec3(.007,.003,.012),vec3(1.7,.52,.014)*(.35+.47*step(-.06,lid.y))*step(slit,.39*iris),pupil);
        amber+=vec3(.09,.033,.156)*step(.53*iris,slit)*wet*varnish;
        amber+=vec3(1.2,.88,.46)*step(length(lid-vec2(.14,.13)),.092);
        float barb=abs(lid.y+.16*sin(4.1*lid.x))+.34*abs(lid.x)+.37*(fiber-.5);
        float hood=step(barb,.92*iris)*step(abs(lid.x),1.95);
        lit=mix(lit,vec3(.007,.004,.014)+vec3(.085,.052,.22)*step(.74*iris,barb)*wet,blinkMask*hood);
        lit=mix(lit,amber,blinkMask*rim);
      }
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
      float clarity=smoothstep(.17,.54,local)*(1.0-smoothstep(16.0,19.0,t))*smoothstep(1.35,8.3,dist);
      vec3 soft=(readScene(beauty,coord+vec2(.002,.003))+readScene(beauty,coord-vec2(.002,.003)))*.5;
      lit+=clarity*(.44*(c-soft)+vec3(.1,.21,.28)*c+frost*(.014+.062*caustic));
      lit += frost*rock*rinse*(0.053+caustic*0.26)*(0.51+0.63*low);
      lit = mix(lit,readScene(beauty,coord+(water.zw-vec2(0.5))*0.009*motion),0.23*rinse);
    }
    if(omens[3].w>=0.0 && ice<0.0 && fire<0.0){
      float t = omens[3].w;
      vec3 a = world-omens[3].xyz;
      // Intersect a vertical slice through the wick. Depth clips the plume
      // at the lantern roof and at anything crossing in front of it.
      if(t<2.64 && distance(eye.xz,omens[3].xz)<6.0){
        vec2 axis=normalize(omens[3].xz-eye.xz+vec2(.0001));
        float fraction=dot(omens[3].xz-eye.xz,axis)/max(.001,dot(ray.xz,axis));
        vec3 wick=eye.xyz+fraction*ray-omens[3].xyz;
        float height=floor(wick.y*90.0)/90.0;
        float local=t-height*.89;
        float bend=height*(.074*sin(local*5.3+height*7.0)+.083*cos(local*6.7));
        float x=dot(wick.xz,vec2(axis.y,-axis.x))-bend;
        float plumeWidth=.018+.097*max(.0,height);
        float cloud=readTile(grain,vec2(x*1.8,height*.57-t*.54)).x;
        float smoke=(1.0-smoothstep(.11,.84,abs(x)/plumeWidth+.64*(cloud-.47)))*smoothstep(.01,.12,local);
        smoke*=step(.0,height)*(1.0-smoothstep(1.0,1.56,height))*(1.0-smoothstep(.7,1.27,local))*step(fraction,1.015);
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
      float aperture = .21*smoothstep(.0,.22,t)+.38*smoothstep(.32,.72,t)+.41*smoothstep(.81,1.2,t);
      float lane = across/(1.0+along*0.42);
      float gap = abs(fract(lane/0.37+0.5)-0.5);
      float penumbra = min(0.23,along*0.042);
      float bars = smoothstep(0.14-penumbra,0.15+penumbra,gap)*(1.0-smoothstep(1.04,1.23,abs(lane)));
      bars *= smoothstep(0.2,1.42,along)*smoothstep(0.0,0.34,aperture)*(0.31+0.69*n.z);
      float spill = smoothstep(0.0,0.31,t-0.086*reach)*(1.0-smoothstep(1.23,2.1,t));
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
  vec3 readScene(sampler2D tex,vec2 p){return texture2D(tex,p).rgb;}
  vec3 powers(vec3 source, vec2 coord, sampler2D beauty, sampler2D zMap, sampler2D grain, sampler2D inkTrail,
    vec4 clock, vec4 relic, vec4 eye, vec3 pyre, mat4 inverseVP,mat4 blessings,mat4 afflictions,mat4 omens,mat4 objects,mat4 impacts,mat4 paws,mat4 glassVP) {
    ${surface.replaceAll("ANGLE", "atan").replaceAll("Y_SIGN", "2.0").replaceAll("Z_SCALE", "2.0").replaceAll("Z_BIAS", "-1.0")}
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
      .replaceAll("Z_SCALE", "1.0")
      .replaceAll("Z_BIAS", "0.0")
      .replace(/\b(?:float|vec[234]) (\w+)\s*=/g, "var $1 =")
      .replace(/\b(vec[234])\(/g, "$1f(")}
  }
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
