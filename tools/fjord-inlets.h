// Secondary drainage, tidal bars and glacial inlets, cut in the height field
// before packing. The water, terrain, collision surface and map therefore
// share one shoreline. Coordinates and plan distances are in kilometres.
namespace inlets {

// Displace the whole valley cross-section, including the relief beside each
// bank. Independent perturbations of the two banks could pinch a thin river
// shut. The plateaus and the shore of the northern ice cap have no road
// approaches here. Keep the passes, city corridors and ferry channels fixed.
void displace(){
  for(int j=0;j<B;j++)for(int i=0;i<B;i++)scratch[j][i]=newdem[j][i];
  for(int j=0;j<B;j++)for(int i=0;i<B;i++){
    float x=.025f*(i-1608),z=.025f*(j-2448);
    float gain=0;
    if(x>21&&z>6)
      gain=.32f*ss(21,25,x)*ss(6,9,z)*ss(30,25,z)*ss(56,50,x);
    if(z<-25&&x>2)
      gain=.28f*ss(-25,-30,z)*ss(2,8,x)*ss(43,40,x)*ss(-54,-47,z);
    if(x>26&&x<43&&z<6&&z>-9)
      gain=.35f*ss(26,29,x)*ss(43,40,x)*ss(-9,-5,z)*ss(6,3,z);
    if(x>14&&x<=21&&z>7)
      gain=.39f*ss(14,16,x)*ss(21,19,x)*ss(7,9,z)*ss(20,17,z);
    // Keep the established Lume Strait headland and the low approach
    // over its banks. Shift the valley warp inland of the ferry channel.
    if(x<-11&&x>-22&&z>12)
      gain=.26f*ss(-11,-14,x)*ss(-22,-20,x)*ss(12,14,z)*ss(36,32,z);
    if(gain<=0)continue;
    // Limit resampling to low relief and use a broad falloff inland.
    gain*=ss(1450,350,scratch[j][i])*ss(-210,-65,scratch[j][i]);
    if(!gain)continue;
    float u=i+40*gain*brown(.39f*x+.18f*z,.44f*z-17,4,.40f);
    float v=j+40*gain*brown(.38f*z-.14f*x,.42f*x+53,4,.40f);
    int a=floor(u),b=floor(v);
    float h=lerp(lerp(scratch[b][a],scratch[b][a+1],u-a),
                 lerp(scratch[b+1][a],scratch[b+1][a+1],u-a),v-b);
    newdem[j][i]=roundf(h);
  }
}

// Follow the local drainage from head to outlet. Troughs have steep rock walls
// and deep sills. Lowland channels open into shallow, asymmetric floodplains.
void arm(vector<Pt> line,float head,float mouth,bool ice=false){
  Path stream(line);
  float left=B,right=0,top=B,bottom=0;
  for(auto [x,z]:stream.p){
    float i=1608+40*x,j=2448+40*z;
    left=min(left,i);right=max(right,i);top=min(top,j);bottom=max(bottom,j);
  }
  int pad=ceil(40*(1.65f*max(head,mouth)+(ice?2.5f:1.1f)));
  for(int j=max(0,int(top)-pad);j<=min(B-1,int(bottom)+pad);j++)
  for(int i=max(0,int(left)-pad);i<=min(B-1,int(right)+pad);i++){
    auto& h=newdem[j][i];
    if(h<-(ice?140:36))continue;
    float x=(i-1608)*.025f,z=(j-2448)*.025f;
    float drift=ice?.14f:.056f;
    auto [d,along]=stream.location(x+drift*brown(.84f*x,.92f*z,4,.43f),
                                  z+drift*brown(1.04f*z,.88f*x-21,4,.43f));
    float t=along/stream.total;
    float radius=lerp(head,mouth,.46f*t+.54f*smooth(t));
    float rough=brown(1.64f*x+10,1.32f*z,4,.50f);
    float width=radius*clamp(1+.34f*n2(along*.91f,line[0][0])+.32f*rough,.66f,1.58f);
    float edge=abs(d)-width;
    float shelf=ice?1.8f:.78f;
    if(edge>shelf)continue;
    float depth=ice?min(124.f,38.f+145*radius):min(33.f,7.f+83*radius);
    // A weathered toe follows the shoreline. The exposed rock or alluvium
    // above it steepens gradually and feathers into the original terrain.
    float wash=brown(.91f*x-6,.73f*z,4);
    float slope=clamp(1.f+.34f*wash+.29f*rough,.57f,1.63f);
    float y=edge<0 ? -depth*(1.f-sq(1.f+edge/width))
                   : edge*(ice?720.f+440*edge:92.f+515*edge)*slope;
    if(y<h){
      float toe=ice?.72f:.49f;
      float wear=ss(0,toe,edge)*(.14f+.17f*multi(2.4f*x,2.8f*z,3));
      h=roundf(lerp(h,y,ss(shelf,.4f*shelf,edge)*(1-wear)));
    }
  }
}

// Low tapering sediment bars near mouths, rock skerries off exposed ice cliffs.
void bar(float cx,float cz,float len,float halfWidth,float angle,float crest){
  int r=ceil((len+halfWidth+.65f)*40);
  int a=roundf(1608+cx*40),b=roundf(2448+cz*40);
  for(int j=b-r;j<=b+r;j++)for(int i=a-r;i<=a+r;i++){
    auto& h=newdem[j][i];
    if(h>=crest)continue;
    float x=(i-1608)*.025f,z=(j-2448)*.025f;
    float rough=brown(2.9f*x,2.1f*z,4);
    float d=island(x,z,cx,cz,len,halfWidth,angle)+halfWidth*.39f*rough;
    float y=d>0 ? crest*ss(0,halfWidth,d)*clamp(.80f+.30f*rough,.45f,1.f)
                : d*(crest>50?415.f:125.f);
    if(y>h)h=roundf(lerp(h,y,ss(-.42f,-.07f,d)));
  }
}

} // namespace inlets

void coastWaterways(){
  using namespace inlets;
  displace();

  // Solana. A short northern outflow drains the old inland slit. Opposite
  // slopes feed two independent estuaries through the exposed southern sill.
  arm({{-14.8,16.57},{-15.12,16.14},{-15.51,16.0},{-15.91,15.96},
       {-16.04,15.63},{-15.57,15.19},{-15.73,14.81},{-16.19,14.64},
       {-16.27,14.28},{-15.94,13.61}},.055f,.23f);
  arm({{-15.69,14.9},{-15.21,14.77},{-14.96,14.52},{-14.86,13.82}},.055f,.11f);
  arm({{-16.39,27.16},{-16.72,27.85},{-17.27,28.16},{-17.54,29.02},
       {-17.34,29.62},{-17.56,30.09},{-18.29,30.38},{-18.39,30.79},
       {-18.14,31.21},{-18.49,31.77},{-19.21,32.33}},.053f,.28f);
  arm({{-18.29,30.38},{-18.94,30.62},{-19.27,30.53},{-19.61,30.69},
       {-19.81,31.37},{-20.43,31.55},{-20.64,32.03}},.061f,.14f);
  arm({{-12.72,27.46},{-12.32,28.08},{-12.35,28.67},{-12.04,28.96},
       {-12.07,29.52},{-12.43,29.8},{-12.5,30.22},{-13.27,30.64},
       {-13.63,31.04},{-13.42,31.41},{-13.64,31.85},{-14.38,32.06},
       {-14.65,32.8},{-15.2,33.4}},.057f,.34f);
  arm({{-13.44,31.44},{-13.02,31.7},{-12.53,31.7},{-12.28,32.0},
       {-12.36,32.52},{-11.83,33.19}},.085f,.21f);
  arm({{-13.71,31.88},{-13.62,32.14},{-13.28,32.29},{-13.13,32.51},
       {-13.28,33.27}},.068f,.11f);
  bar(-14.78,32.96,.48f,.091f,2.21f,8);
  bar(-13.86,33.31,.48f,.121f,2.03f,7);
  bar(-13.68,33.03,.37f,.076f,1.7f,4);
  bar(-19.98,31.68,.24f,.054f,2.33f,5);

  // Plateau. The trunk already follows surveyed relief. Deepen side washes
  // at tributary junctions, then split around the lower canyon's sediment.
  arm({{25.36,7.68},{25.74,7.94},{25.84,8.3},{26.07,8.81}},.048f,.12f);
  arm({{28.49,11.25},{28.13,11.34},{27.98,11.72},{27.53,11.9}},.052f,.10f);
  arm({{38.23,19.14},{38.15,19.51},{37.85,19.97},{37.92,20.48},
       {38.25,20.8},{38.26,21.29}},.05f,.14f);
  arm({{45.78,20.99},{46.28,21.28},{46.5,21.7},{46.95,21.91},
       {47.14,22.34},{46.96,22.97},{47.31,23.5}},.084f,.25f);
  arm({{46.82,21.93},{47.14,21.99},{47.55,22.31},{48.33,22.27}},.06f,.14f);
  bar(47.15,23.17,.41f,.085f,1.34f,9);
  bar(48.15,21.79,.44f,.106f,.55f,12);

  // Two inland lakes straddle the edges of the relief surveys. Open up
  // coves in those edges where eroded gullies meet the water.
  arm({{16.24,8.42},{16.37,8.72},{16.86,9.04},{17.06,9.56}},.082f,.27f);
  arm({{19.67,12.08},{19.09,12.41},{18.81,13.08},{18.12,13.5}},.09f,.27f);
  bar(18.65,13.64,.36f,.15f,-.67f,38);
  arm({{27.54,-2.46},{28.17,-2.8},{28.68,-2.48},{29.67,-2.13}},.083f,.39f,true);
  arm({{28.39,-4.54},{28.75,-4.49},{29.01,-4.04},{29.73,-3.93}},.08f,.24f,true);
  bar(29.56,-3.18,.34f,.12f,.65f,84);
  bar(29.93,-3.07,.18f,.07f,.13f,38);

  // Glacial arms terminate in steep cirques. Their lateral branches follow
  // the fractures in the mountain lobes, with a broken rock sill at the sea.
  arm({{32.14,-42.03},{32.48,-42.74},{33.42,-43.12},{33.76,-43.58},
       {33.93,-44.62},{34.57,-45.2},{34.91,-46.1},{35.66,-47.57}},.19f,.72f,true);
  arm({{35.91,-42.47},{35.47,-43.01},{34.59,-43.13},{33.80,-43.89}},.125f,.34f,true);
  arm({{36.55,-33.03},{37.17,-33.88},{37.96,-34.72},{39.09,-34.94},
       {40.31,-35.69},{41.52,-35.87}},.17f,.6f,true);
  arm({{37.04,-36.38},{37.74,-35.97},{38.13,-35.15},{38.73,-34.91}},.12f,.27f,true);
  arm({{37.89,-32.12},{38.26,-32.84},{38.08,-33.55},{38.26,-34.08},
       {39.04,-34.93}},.14f,.18f,true);
  arm({{8.12,-27.51},{8.87,-27.98},{9.12,-28.67},{8.78,-29.37},
       {8.91,-29.94},{9.68,-30.68}},.1f,.36f,true);
  arm({{5.68,-29.62},{6.18,-29.79},{6.79,-29.72},{7.13,-29.31},
       {7.61,-29.12},{8.25,-29.58}},.087f,.20f);
  bar(33.27,-46.44,.93f,.23f,-1.2f,108);
  bar(34.76,-47.31,.54f,.14f,-1.03f,63);
  bar(40.23,-34.94,.68f,.15f,-.57f,82);
  bar(40.71,-36.23,.38f,.094f,-.32f,43);
  bar(9.86,-29.71,.48f,.085f,-.98f,47);
}
