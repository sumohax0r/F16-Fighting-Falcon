#pragma once
#include <iterator>

// Raise the backcountry AFTER carving the Sable. Work in the same elevation
// raster as terrain, ground queries, collisions, and the tactical map.
void alderUplands(){
  // Resample folds and drainage from the Teton survey already placed by
  // ranges(). The source and destination never overlap. Coordinates in km.
  auto survey=[](float x,float z){
    float u=1608+40*x,v=2448+40*z;
    int i=int(u),j=int(v);
    return lerp(lerp(newdem[j][i],newdem[j][i+1],u-i),
                lerp(newdem[j+1][i],newdem[j+1][i+1],u-i),v-j);
  };
  auto segment=[](float x,float z,Pt a,Pt b){
    float dx=b[0]-a[0],dz=b[1]-a[1];
    float u=x-a[0],v=z-a[1],t=sat((dx*u+dz*v)/(dx*dx+dz*dz));
    return hypotf(u-t*dx,v-t*dz);
  };

  // The winding levee and bridge approaches carry a low road and the book
  // truck convoy. Leave a margin around these chords for curves and verges.
  constexpr Pt road[]={
    {-29.51f,-30.29f},{-29.08f,-30.25f},{-28.46f,-29.80f},{-27.75f,-29.50f},
    {-27.03f,-29.08f},{-26.71f,-29.01f},{-25.87f,-29.23f},{-25.56f,-29.10f},
    {-25.24f,-28.62f},{-25.f,-27.87f},{-25.f,-24.56f},{-25.18f,-24.11f},
    {-25.87f,-23.32f},{-26.10f,-22.52f},{-25.99f,-22.21f},{-24.89f,-21.63f},
    {-24.47f,-21.26f},{-24.13f,-20.36f},{-24.1f,-19.93f},{-23.85f,-19.39f},
    {-23.16f,-18.98f},{-21.95f,-18.77f},{-20.f,-17.51f}
  };

  // A rugged, heavily dissected headland north of Port Alder, one long
  // offset range overlooking the estuary, and lower tilted spurs that
  // taper toward the floodplain and the farms beyond the levee.
  struct Ridge {
    float x,z,length,width,yaw,lift;
    float sourceX,sourceZ,bearing,scale;
  };
  constexpr Ridge ridges[]={
    {-29.65,-34.46,3.31,1.85, .53,650,40.61,-10.65, 1.89,1.29},
    {-31.10,-33.33,2.01,1.01,-.69,355,34.64,-19.95, -.45,1.52},
    {-27.48,-32.04,2.32,1.33,-.96,328,37.67,-15.79,  .35,1.37},
    {-28.54,-25.23,3.41,1.79,-.42,864,40.82,-11.27, -.76,1.19},
    {-31.17,-23.92,2.79,1.53,-.81,637,33.07,-12.78, 2.41,1.11},
    {-31.59,-23.06,2.79,1.02,-.88,436,39.85,-15.14,  .91,1.54},
    {-28.76,-20.71,2.96,1.74, .41,446,34.41, -7.19, 1.21,1.28},
    {-22.92,-27.12,3.95,1.43,1.38,310,40.33, -9.74,-1.41,1.28},
    {-23.68,-23.16,2.36,1.03,-.63,211,37.08, -5.23, 2.71,1.49},
    {-25.46,-33.06,3.85,2.01, .86,265,38.45,-17.42,  .46,1.34}
  };

  // Include silt plugs inside abandoned channels in the post-incision
  // shoreline. All wet and tidal cells plus a 25 m margin remain untouched.
  shelf::distances(newdem,false,2);
  constexpr int left=1608-34*40,right=1608-22*40,top=2448-38*40,bottom=2448-17*40;
  for(int j=top;j<bottom;j++)for(int i=left;i<right;i++){
    float old=newdem[j][i],inland=shelf::d[j][i];
    scratch[j][i]=old;
    if(old<2||inland<=25)continue;
    float x=.025f*(i-1608),z=.025f*(j-2448);
    float city=hypotf(x+31,z+30.6f);
    if(city<=2.31f)continue;
    float margin=min(min(x+34,-22-x),min(z+38,-17-z));
    float roadGap=2;
    for(size_t k=1;k<size(road);k++)
      roadGap=min(roadGap,segment(x,z,road[k-1],road[k]));
    if(roadGap<=.18f)continue;

    float roll=brown(.48f*x+5.7f,.37f*z,4,.46f);
    float fold=brown(.39f*z+8.2f,-.52f*x,4,.43f);
    float u=x+.23f*roll,v=z+.19f*fold;
    float lift=0;
    for(const auto& r:ridges){
      float d=island(u,v,r.x,r.z,r.length,r.width,r.yaw)/r.width;
      if(d<=0)continue;
      float a=(u-r.x)*r.scale,b=(v-r.z)*r.scale;
      float s=sin(r.bearing),c=cos(r.bearing);
      float y=survey(r.sourceX+c*a+s*b,r.sourceZ+c*b-s*a);
      float amount=r.lift*ss(0,1.08f,d)*(.18f+max(0.f,y-590)*.00048f);
      lift=smax(lift,amount,min(78.f,amount*.42f+.001f));
    }

    // Broken bedrock high on the flanks, lower rounded pasture interfluves
    // elsewhere. The surface transitions into the unaltered alluvial flats.
    float high=ss(28,510,lift);
    float rock=multi(1.81f*u-.79f*v,.88f*u+1.22f*v,4)-.62f;
    float gullies=abs(brown(1.32f*u+.31f*v,.62f*v,4,.46f));
    lift+=(13+49*high)*rock+(17+37*high)*(.43f-gullies);
    lift+=45+40*roll+22*fold+14*brown(x*.89f,z*.94f,4);
    lift=max(0.f,lift)*ss(0,1.36f,margin);

    // Keep the survey flight and radar sightline open. Break the transition
    // into shorter slopes so the city doesn't end at a circular embankment.
    float bypass=segment(x,z,{-25,-27.8},{-22.4,-35.5});
    float approach=segment(x,z,{-24.2,-33.3},{-24.2,-29.45});
    float hollow=ss(-.85f,.94f,.81f*roll-.78f*fold+.32f*rock);
    lift*=ss(2.31f,3.15f+hollow,city);
    lift*=ss(.18f,.66f+.56f*hollow,roadGap);
    lift*=ss(.24f,1.12f+.64f*hollow,approach);
    lift*=lerp(.3f,1.f,ss(.76f,1.79f+.61f*hollow,bypass));
    // The floodplain widens on gentler banks. Limit rise by distance for
    // the steep outer cuts, preserving irregular cliffs along the channel.
    float bank=ss(-.74f,.85f,n2(.32f*z,-.45f*x)-.37f*n2(.33f*x,.31f*z));
    float ceiling=(inland-25)*lerp(.17f,.96f,bank);
    ceiling+=ss(40,520,inland)*high*(28*rock+16*roll-22*gullies);
    scratch[j][i]+=max(0.f,smin(lift,ceiling,75));
  }
  // The normal map encodes the change across two grid steps in a signed
  // byte. Trim overly steep steps and lone samples on the warped crests.
  // Two sweeps propagate the slope limit up both faces of a ridge.
  for(int j=top+1;j<bottom-1;j++)for(int i=left+1;i<right-1;i++){
    float& y=scratch[j][i];
    y=min(y,min(scratch[j][i-1],scratch[j-1][i])+60);
  }
  for(int j=bottom-2;j>top;j--)for(int i=right-2;i>left;i--){
    float& y=scratch[j][i];
    y=min(y,min(scratch[j][i+1],scratch[j+1][i])+60);
  }
  for(int j=top+1;j<bottom-1;j++)for(int i=left+1;i<right-1;i++){
    float y=scratch[j][i];
    if(y<=newdem[j][i])continue;
    float a=scratch[j][i-1],b=scratch[j][i+1];
    float c=scratch[j-1][i],d=scratch[j+1][i];
    y=min(y,max({a,b,c,d})+12);
    newdem[j][i]=max(int(newdem[j][i]),int(roundf(y)));
  }
}
