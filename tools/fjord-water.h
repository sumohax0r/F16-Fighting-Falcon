// Western estuary. Adapted from public-domain Natural Earth 1:10m
// https://github.com/nvkelso/natural-earth-vector/blob/master/geojson/ne_10m_rivers_lake_centerlines.geojson
// Mississippi (33.814 to 33.119 N), Suez Canal (30.424 to 31.273 N)
// and Panama Canal (9.104 to 9.267 N). Reprojected, rotated and scaled
// independently to fit the fictional coastline. All elevations in metres.
void waterways(){
  const vector<Pt> river={
    {-22.970f,-40.158f},{-23.342f,-39.398f},{-23.634f,-39.265f},{-24.414f,-39.227f},
    {-24.747f,-39.152f},{-25.029f,-38.934f},{-25.640f,-38.301f},{-25.836f,-38.169f},
    {-26.092f,-37.913f},{-27.231f,-36.326f},{-27.760f,-35.928f},{-28.206f,-35.673f},
    {-28.286f,-35.345f},{-27.717f,-34.730f},{-26.514f,-34.116f},{-26.051f,-33.640f},
    {-25.936f,-32.740f},{-26.190f,-31.987f},{-26.691f,-31.629f},{-27.333f,-31.516f},
    {-28.022f,-31.513f},{-28.480f,-31.243f},{-28.351f,-30.652f},{-27.911f,-30.060f},
    {-27.438f,-29.792f},{-26.896f,-29.585f},{-26.320f,-29.096f},{-25.342f,-28.050f},
    {-25.312f,-27.401f},{-25.285f,-26.354f},{-25.384f,-25.293f},{-25.539f,-24.606f},
    {-26.622f,-23.130f},{-26.935f,-22.358f},{-26.528f,-21.657f},{-26.214f,-21.596f},
    {-25.314f,-21.249f},{-24.925f,-20.922f},{-24.772f,-20.480f},{-24.747f,-18.684f},
    {-24.422f,-17.487f},{-24.352f,-16.864f},{-24.531f,-16.229f},{-24.907f,-15.991f},
    {-25.513f,-15.808f},{-26.082f,-15.553f},{-26.332f,-15.110f},
  };
  const vector<Pt> suez={
    {-25.300f,-27.400f},{-26.230f,-27.165f},{-26.634f,-27.029f},{-26.927f,-26.768f},
    {-27.232f,-26.836f},{-27.823f,-27.142f},{-28.685f,-27.245f},{-28.960f,-27.217f},
    {-29.736f,-26.979f},{-34.654f,-26.836f},{-34.795f,-26.828f},{-34.922f,-26.890f},
    {-34.980f,-26.940f},
  };
  const vector<Pt> panama={
    {-26.930f,-22.360f},{-27.324f,-22.281f},{-28.606f,-22.611f},{-28.921f,-22.613f},
    {-28.953f,-22.613f},{-29.187f,-22.615f},{-29.541f,-22.386f},{-30.208f,-21.704f},
    {-30.528f,-21.520f},{-30.834f,-21.454f},{-31.571f,-21.469f},{-32.440f,-21.291f},
    {-32.945f,-20.965f},{-33.626f,-19.820f},{-33.733f,-19.661f},
  };
  constexpr int left=1608-35*40,right=1608-16*40,top=2448-40*40,bottom=2448-14*40;
  // Rasterize local spline segments separately so the narrower canal
  // towpaths do not constrain the width of the natural river at junctions.
  vector<float> stream((right-left)*(bottom-top),4.f),canal(stream);
  auto trace=[&](const Path& path,vector<float>& field){
    for(size_t k=1;k<path.p.size();k++){
      auto [x,z]=path.p[k-1];
      auto [u,v]=path.p[k];
      float dx=u-x,dz=v-z,len2=sq(dx)+sq(dz);
      if(len2<1.e-10f)continue;
      int i0=max(left,1608+int(40*min(x,u))-81),i1=min(right,1608+int(40*max(x,u))+81);
      int j0=max(top,2448+int(40*min(z,v))-81),j1=min(bottom,2448+int(40*max(z,v))+81);
      for(int j=j0;j<j1;j++)for(int i=i0;i<i1;i++){
        float a=.025f*(i-1608)-x,b=.025f*(j-2448)-z;
        float t=sat((a*dx+b*dz)/len2);
        float& d=field[(j-top)*(right-left)+i-left];
        d=min(d,sq(a-t*dx)+sq(b-t*dz));
      }
    }
  };
  trace(river,stream);
  trace(suez,canal);
  trace(panama,canal);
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
    float mouth=max(ss(-34,-38,z),ss(-21,-16,z));
    float width=max(.135f,.185f+.053f*warp+.026f*grain)+mouth*.43f;
    float bank=smin(sqrtf(stream[k])-width,sqrtf(canal[k])-.088f,.043f);
    float grade=ss(0,1.69f,bank);
    float bed=lerp(-14,12,ss(-.126f,.113f,bank));
    bed+=grade*(174+88*foothills+34*grain);
    ground=lerp(smin(ground,bed,8),ground,ss(1.21f,1.72f,bank));
    newdem[j][i]=roundf(lerp(old,ground,ss(0,1.64f,edge)));
  }
}
