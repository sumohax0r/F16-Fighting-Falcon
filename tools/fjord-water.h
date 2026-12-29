// Tidal reaches west of the mountains. Retain the broad bends of the
// Mississippi sample from Natural Earth and the navigation/bridge fixes,
// but give the two western arms their own floodplains. The shapes are
// authored for this coast. Reference morphology:
// https://pubs.usgs.gov/pp/1798e/pdf/pp1798e.pdf#page=15 (Landsat)
// https://science.nasa.gov/earth/earth-observatory/the-braided-parana-149225/
// https://science.nasa.gov/earth/earth-observatory/the-bolivian-lowlands-151450/
void waterways(){
  constexpr int left=1608-35*40,right=1608-16*40,top=2448-40*40,bottom=2448-14*40;
  struct Bank { float edge=2.f, radius=0.f, inside=0.f, bar=-2.f; };
  vector<Bank> flood((right-left)*(bottom-top));

  // Plan coordinates in km, half-width in m. Evaluate a continuous radius
  // along each spline. Tangent change across a bend locates the shallow
  // depositional side, opposite the undercut outside bank.
  struct Station {float x,z,r;};
  auto reach=[&](const vector<Station>& knots,bool deposit=false){
    vector<Pt> route;
    for(auto p:knots)route.push_back({p.x,p.z});
    const Path path(route);
    int n=int(path.p.size())-1;
    vector<float> bend(n+1),radius(n+1);
    for(int k=0;k<=n;k++){
      int a=k/8,b=min(int(knots.size())-1,a+1);
      radius[k]=.001f*lerp(knots[a].r,knots[b].r,smooth((k%8)*.125f));
      Pt m=path.p[max(0,k-4)],p=path.p[k],q=path.p[min(n,k+4)];
      float x=p[0]-m[0],z=p[1]-m[1],u=q[0]-p[0],v=q[1]-p[1];
      bend[k]=(x*v-z*u)/max(.00001f,hypotf(x,z)*hypotf(u,v));
    }
    for(int k=1;k<=n;k++){
      auto [x,z]=path.p[k-1];
      auto [u,v]=path.p[k];
      float dx=u-x,dz=v-z,len2=sq(dx)+sq(dz);
      if(len2<1.e-10f)continue;
      float inv=1.f/len2;
      int span=deposit?12:90;
      int i0=max(left,1608+int(40*min(x,u))-span),i1=min(right,1608+int(40*max(x,u))+span);
      int j0=max(top,2448+int(40*min(z,v))-span),j1=min(bottom,2448+int(40*max(z,v))+span);
      for(int j=j0;j<j1;j++)for(int i=i0;i<i1;i++){
        float a=.025f*(i-1608)-x,b=.025f*(j-2448)-z;
        float t=sat((a*dx+b*dz)*inv);
        float d=hypotf(a-t*dx,b-t*dz);
        float r=lerp(radius[k-1],radius[k],t);
        Bank& bank=flood[(j-top)*(right-left)+i-left];
        if(deposit){ bank.bar=max(bank.bar,r-d); continue; }
        if(d-r>=bank.edge)continue;
        float inside=copysignf(1.f,dx*b-dz*a)*lerp(bend[k-1],bend[k],t);
        bank.edge=d-r;bank.radius=r;bank.inside=inside;
      }
    }
  };
  auto gravel=[&](const vector<Station>& knots){reach(knots,true);};

  // Sable River, north to south. Keep both mouths open, narrow under
  // the highway and bend west around the convoy road by the landing.
  reach({
    {-22.97,-40.16,710},{-23.73,-38.72,540},{-24.84,-38.50,393},
    {-25.42,-38.05,256},{-25.68,-37.19,328},{-26.25,-36.54,421},
    {-27.35,-36.12,234},{-28.05,-35.66,198},{-28.01,-35.10,128},
    {-27.45,-34.74,250},{-26.49,-34.73,156},{-25.99,-34.31,109},
    {-26.07,-33.61,157},{-25.88,-32.84,293},{-26.13,-32.13,110},
    {-26.78,-31.80,282},{-27.52,-31.86,151},{-28.11,-31.64,114},
    {-28.32,-31.03,184},{-27.91,-30.28,234},{-27.52,-30.11,129},
    {-26.87,-29.88,129},{-26.47,-29.56,161},{-26.31,-29.12,153},
    {-25.98,-28.73,160},{-25.49,-28.46,114},{-25.44,-28.01,173},
    {-25.36,-27.40,229},{-25.57,-26.94,129},{-26.32,-26.53,247},
    {-26.48,-26.15,150},{-26.29,-25.84,105},{-25.72,-25.78,146},
    {-25.37,-25.37,221},{-25.58,-24.65,106},{-26.15,-24.28,223},
    {-26.76,-24.37,132},{-27.13,-24.08,149},{-27.06,-23.57,262},
    {-26.72,-23.10,135},{-26.93,-22.36,241},{-26.53,-21.79,138},
    {-26.12,-21.70,143},{-25.54,-21.48,124},{-25.16,-21.27,142},
    {-24.85,-20.62,165},{-25.19,-19.97,212},{-25.82,-19.66,276},
    {-25.95,-19.07,252},{-25.34,-18.52,381},{-24.46,-18.08,506},
    {-24.01,-17.40,623},{-24.05,-15.43,764}
  });
  // Around the upper shoals the channel splits twice. Leave a small
  // secondary bar downstream where the threads rejoin.
  reach({{-24.84,-38.50,253},{-25.69,-37.99,188},{-26.44,-37.58,134},
    {-26.98,-36.77,110},{-26.97,-36.30,122}});
  reach({{-25.56,-37.51,104},{-25.96,-37.29,64},{-26.29,-36.79,98},{-26.65,-36.62,73}});
  reach({{-26.03,-33.93,63},{-26.32,-33.42,84},{-26.29,-32.82,55},{-26.19,-32.03,87}});
  reach({{-25.12,-20.02,94},{-24.94,-19.54,109},{-25.03,-19.10,94},
    {-24.86,-18.71,145},{-24.12,-18.43,189},{-23.60,-17.84,224},{-23.23,-17.10,285}});
  gravel({{-27.07,-31.88,4},{-26.77,-31.87,83},{-26.45,-31.92,50},{-26.26,-32.06,7}});
  gravel({{-25.48,-26.99,6},{-25.94,-26.62,40},{-26.24,-26.50,80},{-26.45,-26.27,3}});
  gravel({{-27.15,-23.90,4},{-27.11,-23.57,97},{-26.97,-23.36,35},{-26.84,-23.23,6}});

  // Over the fields south of Port Alder, one tight meander has been
  // breached. A second, older bend survives as an oxbow with a tapered
  // silt plug. Both are visible from the countryside approach.
  reach({
    {-25.31,-27.40,178},{-25.86,-27.33,197},{-26.46,-27.61,129},
    {-26.84,-27.57,74},{-27.26,-27.23,121},{-27.59,-27.13,210},
    {-27.98,-27.34,108},{-28.41,-27.89,81},{-28.93,-28.04,175},
    {-29.29,-27.76,145},{-29.36,-27.16,70},{-29.06,-26.60,208},
    {-29.27,-26.28,135},{-29.81,-26.20,91},{-30.34,-26.47,185},
    {-30.76,-27.24,254},{-30.62,-27.80,87},{-30.92,-28.08,98},
    {-31.44,-28.02,168},{-31.82,-27.53,127},{-31.74,-27.05,84},
    {-31.23,-26.55,128},{-31.26,-26.02,188},{-31.70,-25.71,131},
    {-32.34,-25.91,92},{-32.81,-26.51,210},{-33.33,-26.56,241},
    {-33.81,-26.35,180},{-34.60,-26.70,326},{-35.25,-26.60,420}
  });
  // Long wooded braid and the narrower chute that flooded its upstream tip.
  reach({{-27.17,-27.29,82},{-27.75,-26.91,102},{-28.14,-26.89,56},
    {-28.61,-27.08,87},{-28.99,-27.02,59},{-29.27,-26.82,97}});
  reach({{-27.44,-27.10,126},{-27.88,-27.11,68},{-28.16,-27.24,39},
    {-28.64,-27.24,43},{-28.88,-27.10,55}});
  reach({{-30.52,-26.71,122},{-30.91,-26.58,78},{-31.21,-26.37,96}});
  gravel({{-25.51,-27.32,4},{-25.82,-27.38,78},{-26.07,-27.45,49},{-26.35,-27.58,7}});
  gravel({{-29.11,-26.94,3},{-29.15,-26.65,69},{-29.25,-26.42,19}});
  gravel({{-30.21,-26.31,7},{-30.48,-26.72,45},{-30.73,-27.11,94},
    {-30.76,-27.34,72},{-30.69,-27.58,4}});
  gravel({{-31.63,-25.80,7},{-31.31,-26.05,75},{-31.22,-26.28,15}});
  gravel({{-32.55,-26.25,2},{-32.80,-26.48,80},{-33.24,-26.59,107},{-33.55,-26.52,18}});
  reach({{-32.99,-26.57,90},{-33.38,-26.24,63},{-33.76,-25.85,88},
    {-34.28,-25.75,152},{-34.94,-25.82,204}});
  reach({{-32.69,-26.88,6},{-32.78,-27.19,47},{-32.68,-27.58,79},
    {-32.52,-27.65,53},{-32.29,-27.61,32},{-32.13,-27.75,8}});
  reach({{-29.89,-26.21,46},{-30.14,-25.88,44},{-30.54,-25.91,59},
    {-30.74,-25.68,42},{-30.67,-25.21,38},{-30.36,-24.93,23},{-30.43,-24.66,5}});

  // Lower saltmarsh. A broad abandoned meander is separated from the
  // live stream by a low berm. Tidal branches fan out seawards.
  reach({
    {-26.93,-22.36,203},{-27.47,-22.12,85},{-28.06,-22.34,172},
    {-28.30,-22.70,126},{-28.29,-23.23,92},{-28.85,-23.55,155},
    {-29.23,-23.28,105},{-29.41,-22.80,77},{-29.28,-22.11,157},
    {-29.67,-21.55,106},{-30.25,-21.43,73},{-30.72,-21.86,148},
    {-31.34,-21.94,93},{-31.99,-21.40,208},{-32.08,-20.89,124},
    {-32.33,-20.51,210},{-32.96,-20.39,125},{-33.90,-20.70,302}
  });
  reach({{-29.40,-22.83,45},{-29.85,-22.57,47},{-30.12,-22.64,30},
    {-30.37,-22.49,52},{-30.51,-22.09,46},{-30.85,-21.91,57}});
  reach({{-31.56,-21.81,49},{-31.99,-21.95,56},{-32.54,-21.87,104},
    {-32.86,-21.56,92},{-33.14,-21.50,128},{-33.59,-21.69,198}});
  reach({{-30.48,-21.22,7},{-30.10,-20.87,35},{-30.05,-20.63,73},
    {-30.21,-20.36,112},{-30.49,-20.31,86},{-30.96,-20.45,54},
    {-31.40,-20.39,35},{-31.60,-20.18,7}});
  gravel({{-31.66,-21.75,5},{-31.97,-21.46,67},{-32.06,-21.19,10}});

  // The eastern side of the upper floodplain has narrow backwaters,
  // where channels leave the meander belt at oblique angles.
  reach({{-25.91,-32.73,111},{-25.33,-32.29,68},{-24.69,-32.47,84},
    {-24.42,-32.87,54},{-24.44,-33.39,65},{-24.16,-33.80,74},
    {-23.69,-33.75,41},{-23.54,-33.39,44},{-23.28,-33.22,11}});
  reach({{-26.49,-34.72,61},{-26.31,-35.02,53},{-26.47,-35.42,66},
    {-26.33,-35.71,47},{-25.85,-35.79,50},{-25.51,-35.55,16}});
  reach({{-26.77,-31.17,4},{-26.47,-31.26,33},{-26.11,-31.23,52},
    {-25.71,-31.42,82},{-25.48,-31.41,117},{-25.30,-31.21,75},
    {-25.37,-30.86,49},{-25.59,-30.57,22},{-25.54,-30.28,3}});

  for(int j=top;j<bottom;j++)for(int i=left;i<right;i++){
    float x=.025f*(i-1608),z=.025f*(j-2448);
    float edge=min(min(x+35,-16-x),min(z+40,-14-z));
    float warp=brown(.31f*x,.35f*z,6,.58f);
    float X=x+1.19f*warp,Z=z+1.43f*brown(.29f*z,.32f*x,6,.56f);
    float coast=island(X,Z,-25.5,-27.6,7.6,10.55,-.18);
    coast=smax(coast,island(X,Z,-21,-29,5.2,6.8,.47),1.6f);
    coast=smax(coast,island(X,Z,-29,-23,4.6,4.8,.18),1.2f);
    coast=smin(coast,edge-1.72f,.94f);
    float grain=brown(1.35f*x,1.17f*z,4);
    float shoal=coast+.21f*grain;
    float old=newdem[j][i];
    float foothills=multi(.64f*X+.19f*Z,.31f*Z,5);
    float plain=22+13*warp+7*grain+ss(.2f,3.5f,shoal)*(48+82*foothills);
    float ground=smax(old,smin(54*shoal,plain,24),12);
    int k=(j-top)*(right-left)+i-left;
    const auto& b=flood[k];
    if(b.edge<1.72f){
      // Soften changes of slope and depth where two channels meet.
      // Leave the signed shoreline distance intact through the filter.
      float width=b.radius,bend=b.inside;
      if(i>left+2&&i<right-3&&j>top+2&&j<bottom-3){
        for(int offset:{1,2,3,right-left,2*(right-left),3*(right-left)}){
          width+=flood[k+offset].radius+flood[k-offset].radius;
          bend+=flood[k+offset].inside+flood[k-offset].inside;
        }
        width*=1.f/13; bend*=1.f/13;
      }
      // At 25 m per sample, vary both banks separately from reach scale
      // down to individual coves. Keep at least two wet texels in a creek.
      float riffle=brown(3.51f*x-13.f,3.88f*z+41.f,3,.55f);
      float ragged=.65f*grain+.61f*riffle+.24f*n2(10.4f*x,9.7f*z);
      float margin=min(.108f,max(0.f,(min(width,b.radius)-.027f)*.64f));
      float bar=ss(.08f,.59f,bend)*ss(-.14f,.31f,grain);
      float d=b.edge+margin*clamp(.77f*ragged+.42f*bar,-.79f,.80f);
      float inner=ss(-.37f,.60f,bend+.11f*grain)*ss(.30f,.05f,d);
      float depth=clamp(width*83.f,2.4f,31.f);
      float toe=clamp(.75f*width,.036f,.24f);
      float bed=-depth*ss(0.f,-toe,d)*(1.f-.39f*inner);
      // Shallow point bars inside bends, truncated cliffs on the outside.
      float lip=lerp(17.f,4.f,inner)+1.8f*riffle;
      float bench=lerp(.105f,.217f,inner)+.026f*grain;
      bed+=ss(-.004f,bench,d)*lip;
      float grade=ss(.002f,1.5f,d);
      bed+=grade*(182+79*foothills+39*grain);
      ground=lerp(smin(ground,bed,6),ground,ss(1.18f,1.70f,d));
      // Accretion rises from the riverbed to long shallow gravel shelves
      // with low, increasingly vegetated cores on the largest bars.
      if(b.bar>-.16f){
        float shelf=b.bar+.016f*riffle+.012f*grain;
        float ridge=5.5f*ss(0,.086f,shelf)+3.f*ss(.052f,.117f,shelf);
        ground=max(ground,ridge-26.f*ss(.018f,-.144f,shelf));
      }
    }
    // South Bluff and the smaller spur below it were eroded by an old
    // outflow. Keep the dry saddle under the Listening Posts departure,
    // independently of the present tidal arms. The cut stops above water.
    if(x>-20.4f&&z>-19.f&&ground>40.f){
      float fan=ss(-20.4f,-19.3f,x)*ss(-19.f,-18.3f,z);
      float spread=max(.135f,.185f+.053f*warp+.026f*grain)+.43f*ss(-21,-16,z);
      float bank=2.f-spread;
      float bench=12+ss(0,1.69f,bank)*(174+88*foothills+34*grain);
      ground=lerp(ground,smin(ground,bench,8),fan*ss(1.72f,1.21f,bank));
    }
    newdem[j][i]=roundf(lerp(old,ground,ss(0,1.64f,edge)));
  }
}
