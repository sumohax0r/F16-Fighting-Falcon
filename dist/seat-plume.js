// Twin plumes in the seat's own frame. Each cross section has a separate
// depth so the cockpit and pilot occlude it from any angle. All sections,
// sparks and expanding smoke share one short-lived transparent draw.
import * as T from './three.module.js';
import {ignitionSeconds,burnoutSeconds} from './rescue-limits.js';

export function createPlume(seat){
  const plane=new T.PlaneGeometry(1,1),geo=new T.InstancedBufferGeometry();
  geo.index=plane.index;geo.attributes.position=plane.attributes.position;
  const data=[];
  // Back to front within each motor. Split the original 25 smoke, 44
  // flame and 22 spark slices per bell without increasing the quad budget.
  const counts=[16,9,32,7,4,1,12,6,4];
  for(const [type,count] of counts.entries()){
    for(let i=count-1;i>=0;i--)for(const side of [-1,1]){
      const source=type===7?6:type;
      data.push(side,(i+.18)/counts[source],type,Math.sin(i*58.833+source*31+side*42.61)*135);
    }
  }
  geo.instanceCount=data.length/4;
  geo.setAttribute('jet',new T.InstancedBufferAttribute(new Float32Array(data),4));
  const age={value:0},power={value:0};
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{age,power},
    vertexShader:`
      uniform float age,power;
      attribute vec4 jet;
      varying vec4 tint;
      varying vec2 disc;
      varying vec2 shock;
      void main(){
        float s=jet.x,u=jet.y,k=jet.w;
        vec3 p=vec3(s*.135,.576,-.074);
        float d,stretch=1.;
        vec3 axis=vec3(0.,-1.,0.);
        float start=smoothstep(.06,.112,age);
        float drive=power*start;
        float decay=1.-power;
        if(jet.z<1.5){
          float curl=step(.5,jet.z);
          float f=fract(u+age*(1.95-.38*curl));
          float w=sin(k+f*6.);
          float theta=k+f*9.*s;
          p+=vec3((.64*w+.49*s)*f,-.38-f*6.4,f*(f*2.78+cos(k)*.51));
          // Cooler entrained eddies peel off the wake and lift at the edges.
          p+=curl*f*vec3(1.12*cos(theta),.52+.26*sin(theta),1.12*sin(theta));
          d=(.35+(2.45+.63*w)*f)*(1.-.42*curl);
          tint=vec4(mix(vec3(.61,.60,.57),vec3(.31,.345,.39),f)+.105*curl,
                    (.40-.17*curl)*start*sqrt(power)*(1.-f)*smoothstep(f,f+.07,age*2.6));
        }else if(jet.z<5.5){
          float a=drive*(1.+.088*sin(109.*age+2.*s)+.06*cos(79.*age));
          float flow=age*93.-u*26.+s;
          float flicker=.81+.19*cos(flow);
          float r=u*u*a;
          if(jet.z<2.5){
            p+=vec3(r*(.11*s+.089*sin(flow*.58)), -u*(1.97*a+.24),r*(.46+.084*cos(flow*.73)));
            d=.126+(u*.33+.066*sin(flow)*u+.18*r)*flicker;
            stretch=1.42;
            tint=vec4(mix(vec3(1.,.76,.36),vec3(1.,.16,.014),smoothstep(.14,.92,u)),
                      drive*flicker*(1.-u*u*.91));
          }else if(jet.z<3.5){
            // White throat starts inside the 88 mm bore.
            p.y-=u*(.08+.42*a);
            d=.084+.077*u;
            stretch=1.9;
            tint=vec4(1.,.96,.79,drive*(1.-.58*u));
          }else if(jet.z<4.5){
            float h=(.065+u*.86)*a;
            p+=vec3(.026*s*h*h,-h,.095*h*h);
            d=.095+.126*h;
            stretch=1.6;
            tint=vec4(1.,.95,.77,drive*(1.-.68*u)*flicker);
          }else{
            float flash=1.-smoothstep(.10,.155,age);
            p.y-=.095;
            d=.31+.38*(1.-flash);
            tint=vec4(1.,.89,.54,drive*flash);
          }
        }else{
          float f=fract(u+age*(2.72+.83*cos(k)));
          axis=vec3(.15*s+.75*sin(k),-(2.14+cos(k)),.39+.66*sin(3.*k));
          float life=start*power*(1.-f)*smoothstep(f,f+.06,age*5.);
          d=.016+.023*(.5+.5*sin(k));
          stretch=4.;
          if(jet.z<6.5){
            p+=axis*f;
            tint=vec4(1.,.67,.18,life);
          }else if(jet.z<7.5){
            // A hot grain breaks into two daughters on the same trajectory.
            float split=max(0.,f-.32);
            p+=axis*f+vec3(.67*s,-.22,.46*cos(k))*split;
            stretch=2.4;
            tint=vec4(1.,.42,.07,life*smoothstep(0.,.08,split));
          }else{
            // Residual cinders coast out as the luminous jet collapses.
            p+=axis*(.11+decay*(.45+.46*u));
            d*=1.7;
            stretch=2.;
            tint=vec4(mix(vec3(1.,.47,.08),vec3(.29,.21,.18),decay),start*4.*power*decay);
          }
        }
        disc=position.xy*2.;
        vec4 mv=modelViewMatrix*vec4(p,1.);
        // Project the exhaust direction so streaks follow a rolling seat.
        vec3 dir=mat3(modelViewMatrix)*normalize(axis);
        shock=jet.z==4.?dir.xy:vec2(0.);
        vec2 offset=position.xy;
        offset+=(stretch-1.)*dir.xy*dot(dir.xy,offset);
        mv.xy+=d*offset;
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:`
      varying vec4 tint;
      varying vec2 disc;
      varying vec2 shock;
      void main(){
        float radius=dot(disc,disc);
        // Pinch compression cells along the motor axis, circular end-on.
        radius+=2.*abs(dot(disc,shock)*dot(disc,vec2(-shock.y,shock.x)));
        float alpha=tint.a*pow(max(0.,1.-radius),2.);
        gl_FragColor=vec4(tint.rgb,alpha);
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(geo,mat);
  mesh.name='Twin seat motors';mesh.frustumCulled=false;mesh.renderOrder=5;
  mesh.visible=false;seat.add(mesh);
  return t=>{
    const d=t-ignitionSeconds;
    mesh.visible=d>=0&&t<burnoutSeconds;
    if(!mesh.visible)return;
    age.value=d;
    power.value=Math.min(1,.58+d*19,(burnoutSeconds-t)/.175);
  };
}
