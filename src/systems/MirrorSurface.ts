// The renderer supplies the same low-resolution colour and noise textures
// to GLSL and WGSL. Keep the liquid and cut glass on the dungeon pixel grid.
export const mirrorSurface = /* glsl */ `
  if(afflictions[2].w>=0.0){
    float age=afflictions[2].w;
    vec2 aspect=vec2(eye.w,Y_SIGN*0.5);
    vec2 q=floor(p*aspect*284.0+vec2(.5))/284.0;
    vec3 silver=vec3(.71,.83,.96);
    float rim=max(abs(q.x)/eye.w,abs(q.y));
    float weight=smoothstep(0.0,.28,age)*(1.0-step(12.0,age));
    vec4 tarnish=vec4(.5);
    if(age<.66 || rim>.32){tarnish=readTile(grain,q*1.09);}
    float pits=tarnish.r;
    if(rim>.36){pits=readTile(grain,q*3.3).r;}
    float eaten=rim+.127*(tarnish.r-.5)+.069*(pits-.5)+.029*(tarnish.w-.5);
    vec3 side=mix(c,silver*dot(c,vec3(.37,.87,.18)),.79);
    side+=silver*(.002+.006*smoothstep(.35,.52,rim));
    if(eaten>.44){
      side=mix(side,vec3(.001,.001,.003),smoothstep(.462,.478,eaten));
      side+=silver*step(.454,eaten)*(1.0-step(.475,eaten))*(.009+.075*tarnish.w*tarnish.w);
    }
    c=mix(c,side,weight);
    if(motion<.5){
      float fade=max(1.0-abs(age-.1)*10.0,1.0-abs(age-12.0)*8.0);
      c=mix(c,silver*.075,.94*max(0.0,fade));
    }else if(age<.66){
      float gather=smoothstep(0.0,.16,age);
      float touch=smoothstep(.14,.32,age);
      float through=smoothstep(.23,.66,age);
      float push=gather*(1.0-through);
      vec2 v=q+vec2(.03,.058);
      float ripple=sin(q.y*94.0+age*32.0)*.005*(.3+tarnish.w);
      float d=length(v*vec2(.76,1.0))+.048*(tarnish.r-.5)+ripple;
      float wave=d-(.19+.15*touch+.79*through);
      float ridge=exp(-abs(wave)*79.0);
      float bend=sin(wave*47.0)*exp(-abs(wave)*8.0);
      vec2 uv=p*(1.0-.34*touch)+vec2(.5)+v*(.23*bend-.23*ridge)/aspect;
      uv.x=.5+(uv.x-.5)*(2.0*step(.28,age)-1.0)+ripple;
      vec3 image=readScene(beauty,clamp(uv,vec2(.0),vec2(.999)));
      float spec=floor(6.0*ridge*(.36+.64*sin(9.0*q.x+age*12.0-q.y*6.0)))/6.0;
      vec3 sheet=silver*(dot(image,vec3(.55,1.11,.21))+.006+.033*bend+1.55*max(.0,spec));
      float pool=gather*smoothstep(-.11,.0,wave)*(1.0-through);
      sheet+=silver*.12*step(.63,tarnish.w)*exp(-abs(wave+.031)*73.0);
      c=mix(c,sheet,clamp(pool+ridge*push,0.0,1.0));
      c+=silver*push*(.05*ridge+.15*exp(-abs(age-.28)*35.0));
    }else if(age>=10.0){
      // Keep fractures in screen space across the flip.
      if(age<12.0){q.x=-q.x;}
      float fall=max(0.0,age-12.0);
      float flash=exp(-abs(age-12.0)*32.0);
      // Separate fracture planes rotate about their own centres and accelerate
      // downwards. The cut edge has a silver front and a dark backing.
      for(int idx=0;idx<7;idx++){
        float i=float(idx);
        float start=i*.8976+.16*sin(i*2.6928);
        float endAngle=(i+1.0)*.8976+.16*sin((i+1.0)*2.6928);
        float a=(start+endAngle)*.5;
        vec2 dir=vec2(cos(a),sin(a));
        float tilt=sin(i*7.4+1.0);
        float t=fall*(1.0+.24*tilt);
        vec2 travel=dir*t*1.19-vec2(.0,t*t*3.85);
        vec2 local=q-travel-dir*.39;
        float turn=t*tilt*2.93;
        local.x*=1.0+1.92*t*abs(tilt);
        vec2 pane=dir*.39+vec2(local.x*cos(turn)+local.y*sin(turn),local.y*cos(turn)-local.x*sin(turn));
        float along=dot(pane,dir);
        float across=dot(pane,vec2(-dir.y,dir.x));
        float edge=min(tan((endAngle-start)*.5)*along-abs(across),min(.51-abs(pane.y),eye.w*.51-abs(pane.x)));
        edge=min(edge,along-.135-.12*tilt+.51*across*tilt);
        if(age<12.0){
          float growth=smoothstep(10.0,10.13,age-i*.24)*.17+smoothstep(11.85,12.0,age)*.45;
          float line=abs(edge+.017*(abs(fract(along*12.0)-.5)-.25));
          float fork=abs(edge-abs(along-.41-.07*tilt)*.38);
          if(along>.41+.07*tilt && along<.53){line=min(line,fork+.001);}
          if(line<.004 && rim>.51-growth){
            c=silver*(.05+.33*exp(-abs(age-10.07-i*.24)*17.0)+.48*flash);
          }
        }else if(edge>-.021){
          vec2 uv=vec2(.5)+pane*vec2(-.83,.83)/aspect+dir*vec2(.21,-.22)+vec2(.0,-.096+tilt*t*.33);
          vec3 image=readScene(beauty,clamp(uv,vec2(.0),vec2(.999)));
          vec4 oxide=readTile(grain,pane*1.8);
          float glint=floor(7.0*exp(-abs(across+.34*along-.1-tilt*t)*29.0))/7.0;
          vec3 face=silver*(dot(image,vec3(.48,1.1,.24))+.009+.047*glint+.004*tilt);
          face*=1.0-.86*step(.68,oxide.w)*smoothstep(.29,.51,abs(pane.y));
          if(edge<.0){face=silver*(.009+.062*oxide.w+.085*glint);}
          if(abs(edge)<.004){face=silver*(.096+.93*glint+.28*oxide.w+.13*tilt);}
          c=mix(c,face,1.0-smoothstep(.61,.86,fall));
        }
      }
      c+=silver*flash*.14;
    }
  }
`;
