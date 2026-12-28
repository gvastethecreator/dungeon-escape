// The renderer supplies the same low-resolution colour and noise textures
// to GLSL and WGSL. Keep the liquid and cut glass on the dungeon pixel grid.
export const mirrorSurface = /* glsl */ `
  if(afflictions[2].w>=0.0){
    float age=afflictions[2].w;
    vec2 aspect=vec2(eye.w,Y_SIGN*0.5);
    vec3 beneath=c;
    vec2 q=glass;
    vec3 silver=vec3(.71,.83,.96);
    float rim=lid;
    float weight=smoothstep(0.0,.28,age)*(1.0-step(12.0,age));
    vec4 tarnish=vec4(.5);
    vec2 grainUV=vec2(q.x*.43+q.y*.19+.32,q.y*.73-q.x*.08+.59);
    if(age<.66 || rim>.32){tarnish=readTile(grain,grainUV);}
    float pits=tarnish.r;
    if(rim>.36){pits=readTile(grain,grainUV*3.74+q*vec2(.59,-.41)).r;}
    float eaten=rim+.031*sin(7.6*q.x-4.3*q.y+.79)+.018*cos(15.8*q.y+3.71*q.x)+.114*(tarnish.r-.5)+.069*(pits-.5)+.029*(tarnish.w-.5);
    vec3 side=mix(c,silver*dot(c,vec3(.37,.87,.18)),.79);
    side+=silver*(.002+.006*smoothstep(.35,.52,rim));
    if(eaten>.44){
      side=mix(side,vec3(.001,.001,.003),smoothstep(.472,.571,eaten)*.79);
      side+=silver*step(.454,eaten)*(1.0-step(.475,eaten))*(.009+.075*tarnish.w*tarnish.w);
    }
    c=mix(c,side,weight);
    if(motion<.5){
      float fade=max(1.0-abs(age-.1)*10.0,1.0-abs(age-12.0)*8.0);
      c=mix(c,silver*.075,.94*max(0.0,fade));
    }else if(age<.66){
      float gather=smoothstep(.0,.11,age);
      float touch=smoothstep(.08,.29,age);
      float through=smoothstep(.24,.66,age);
      float push=gather*(1.0-through);
      vec2 v=q+vec2(.019,.032);
      float ripple=floor(140.0*(.013*sin(32.0*v.y+age*16.0)+.046*sin(8.0*v.y+age*8.0)))/140.0;
      float curve=abs(v.x+ripple*.6)+v.y*v.y*(.49+1.41*step(v.y,.0))+(tarnish.r-.5)*.032;
      float horizon=step(v.y,-.16);
      curve+=horizon*.016*sin(v.y*237.0+age*23.0);
      float edge=curve-(.17+.284*touch+through*.92);
      float u=(v.x+.17*v.y*v.y+ripple*.46+.048*sin(11.0*v.x-4.0*v.y+age*6.7))/(1.0+1.13*touch+through);
      float folds=sin(47.0*u+.56*sin(22.0*u+age*9.0))+sin(98.0*u+.29*v.y)*.37;
      float ridge=exp(-abs(edge)*65.0);
      float metal=floor(7.0*(.54+.39*folds))/7.0;
      float line=step(.84,metal)*step(.52,tarnish.w)*(.23+.55*tarnish.r);
      float bend=(metal-.5)*.15+sign(v.x)*ridge*.073;
      vec2 uv=p*(1.0-.31*touch)+vec2(.5)+vec2(bend,ripple*.36+folds*.016)/aspect;
      uv.x=.5+(uv.x-.5)*(2.0*step(.28,age)-1.0);
      vec3 image=readScene(beauty,clamp(uv,vec2(.0),vec2(.999)));
      float crest=floor(5.0*ridge)/5.0;
      float flare=step(.38,metal)*step(.34,tarnish.r);
      float crestLight=crest*(.066+.76*flare)*(.47+.53*step(.4,tarnish.w));
      float reflected=dot(image,vec3(.61,1.29,.19));
      vec3 sheet=silver*(reflected*(.48+metal)+.001+.013*metal+.149*line+.61*crestLight);
      sheet*=.53+.47*step(.17,tarnish.w);
      c=mix(c,sheet,push*smoothstep(-.064,.012,edge));
      c=mix(c,silver*reflected,push*.13*(1.0-smoothstep(.0,.05,edge)));
      c+=silver*push*crestLight*.25;
    }else if(age>=10.0){
      if(age<12.0){q.x=-q.x;}
      float fall=max(.0,age-12.0);
      vec2 impact=vec2(.19*eye.w,.246);
      vec2 radial=q-impact;
      float distanceToHit=length(radial);
      float first=smoothstep(10.0,10.10,age);
      float second=smoothstep(10.8,10.87,age);
      float last=smoothstep(11.5,11.59,age);
      float stress=first*.22+second*.37+last*1.29;
      float pulse=exp(-abs(age-10.055)*25.0)+exp(-abs(age-10.84)*25.0)+exp(-abs(age-11.54)*25.0);
      float shardNoise=readTile(grain,q*.77+vec2(.17,.39)).w;
      // One impact. Each sector rotates about its own centre, carrying a
      // different part of the reflected scene on the front of the glass.
      for(int idx=0;idx<7;idx++){
        float i=float(idx);
        float start=i*.897598+.308*sin(i*2.692794)+.13;
        float endAngle=(i+1.0)*.897598+.308*sin((i+1.0)*2.692794)+.13;
        float a=(start+endAngle)*.5;
        vec2 dir=vec2(cos(a),sin(a));
        float tilt=sin(i*7.4+1.0);
        float t=fall*(1.0+.29*tilt);
        vec2 travel=dir*t*1.29-vec2(.86*t,t*t*3.97);
        vec2 local=radial-travel-dir*.47;
        float turn=t*tilt*1.32;
        local.x*=1.0+1.22*t*abs(tilt);
        vec2 pane=dir*.47+vec2(local.x*cos(turn)+local.y*sin(turn),local.y*cos(turn)-local.x*sin(turn));
        float along=dot(pane,dir);
        float across=dot(pane,vec2(-dir.y,dir.x));
        vec2 point=pane+impact;
        float chip=.014*(abs(fract(along*9.0)-.5)-.25)+.008*(shardNoise-.5);
        float cut=tan((endAngle-start)*.5)*along-abs(across)+chip;
        float edge=min(cut,min(.519-abs(point.y),eye.w*.519-abs(point.x)));
        if(age>=12.0){edge=min(edge,along-.115-.056*tilt+.26*across*tilt);}
        if(age<12.0){
          float lengthLimit=stress*(.9+.23*tilt);
          if(radial.y<-.14 && radial.x<-.095 && radial.x>radial.y*4.8){lengthLimit=min(.238,lengthLimit);}
          float fork=abs(cut-abs(along-.16-.07*tilt)*.44);
          float crack=abs(cut);
          if(along>.16+.07*tilt && along<.32+.14*tilt){crack=min(crack,fork+.004);}
          if(distanceToHit<lengthLimit && rim>.165 && along>.0){
            float near=1.0-smoothstep(.018,.107,crack);
            vec2 uv=coord+dir*sign(cut)*near*(.009+.014*pulse)/aspect;
            if(near>.02){c=mix(c,silver*dot(readScene(beauty,uv),vec3(.36,.85,.18)),near*.79);}
            if(crack<.012){c=silver*(.018+.036*shardNoise);}
            if(crack<.006){c=silver*(.23+.32*shardNoise+.55*pulse);}
            if(crack<.002){c=vec3(.001);}
          }
        }else if(edge>-.026){
          vec2 uv=vec2(.5)+point*vec2(-.89,.89)/aspect+dir*vec2(.12,-.16)+vec2(.0,-.036+tilt*t*.33);
          vec3 image=readScene(beauty,clamp(uv,vec2(.0),vec2(.999)));
          vec4 oxide=readTile(grain,point*.83+vec2(.19*i,.47));
          float glint=step(.6,sin(8.0*along+1.9*i-4.0*t))*step(.34,oxide.r);
          vec3 face=silver*(dot(image,vec3(.68,1.52,.29))+.008+.017*glint+.003*tilt);
          face*=1.0-.94*step(.54,oxide.w)*step(edge,.085*oxide.r);
          if(edge<.0){face=silver*(.014+.062*oxide.w+.074*glint);}
          if(edge<.008 && edge>-.01){face=silver*(.156+.68*glint+.23*oxide.w+.09*tilt);}
          if(edge>.006 && edge<.012){face=silver*.009;}
          c=mix(c,face,1.0-smoothstep(.61,.86,fall));
          if(idx==3 && across>.0){
            vec2 star=abs(vec2(along-.225,tan((endAngle-start)*.5)*.225-across));
            float beam=min(star.x*7.0+star.y,star.y*8.0+star.x);
            c+=vec3(1.0,.96,.87)*step(beam,.069)*max(.0,1.0-beam*11.0)*2.4*(1.0-smoothstep(.18,.34,fall));
          }
        }
      }
      vec2 star=abs(q-impact-vec2(.56*fall,-.51*fall-3.6*fall*fall));
      float beam=min(star.x*10.0+star.y,star.y*9.0+star.x);
      c+=vec3(1.0,.96,.87)*step(beam,.084)*max(0.0,1.0-beam*9.0)*pulse*2.3;
    }
    c=mix(beneath,c,smoothstep(.136,.379,rim));
  }
`;
