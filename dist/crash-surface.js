// Local X crosses the track. UV.y runs from first contact to the moving jet.
import * as T from './three.module.js';

export function patch(parent,uniforms,mode){
  const mat=new T.ShaderMaterial({
    uniforms:{...uniforms,mode:{value:mode},wet:{value:0},blast:{value:0},power:{value:0},fade:{value:0}},
    transparent:true,side:T.DoubleSide,depthWrite:false,forceSinglePass:true,
    vertexShader:`
      uniform float seconds,wet,mode,blast;
      varying vec2 st;
      varying vec3 wave;
      void main(){
        vec3 v=position;
        st=uv;
        // Compute the shared wave radii and damping once per corner.
        wave=vec3(0.);
        if(mode<.5){
          if(wet>.5){
            float lag=max(0.,seconds-.24);
            wave.x=.95*(1.-exp(-seconds*.89));
            wave.y=.79*(1.-exp(-lag*.82));
            wave.z=smoothstep(0.,.19,lag)*exp(-lag*.49);
          }else{
            wave.x=.88*(1.-exp(-seconds*3.65));
            wave.y=blast*smoothstep(0.,.07,seconds)*(1.-smoothstep(.15,1.03,seconds));
            wave.z=blast*exp(-seconds*3.75);
            // Crop geometry and UV together so the scar stays fixed.
            if(wave.y<=0.){
              v.xz*=.61;
              st=(uv-.5)*.61+.5;
            }
          }
        }
        gl_Position=projectionMatrix*modelViewMatrix*vec4(v,1.);
      }`,
    fragmentShader:`
      uniform sampler2D grain;
      uniform float wet,mode,power,fade,blast;
      varying vec2 st;
      varying vec3 wave;
      void main(){
        vec2 p=st*2.-1.;
        float d=length(p);
        // Skip the empty perimeter once the brief ground pulse has passed.
        if(mode<.5 && d>(wet>.5 || wave.y>0. ? 1. : .61))discard;
        vec2 fb=texture2D(grain,p*.68).rg;
        vec2 grit=texture2D(grain,p*2.1+.13*fb).rg;
        float n=grit.x;
        float r=d+.088*(fb.x-.5)+.038*(n-.5);
        float a=0.;
        vec3 col=vec3(.017,.014,.011);
        if(mode>1.5){
          float x=abs(p.x+.042*(fb.x-.5));
          float ends=smoothstep(.0,.13,st.y)*(1.-smoothstep(.91,1.,st.y));
          if(wet>.5){
            // Diverging foam lines trail a narrow bow, with churn between.
            float span=.24+.54*(1.-st.y)+.13*(fb.y-.5);
            float lip=1.-smoothstep(.015,.21,abs(x-span));
            float churn=1.-smoothstep(.0,span+.1,x);
            float bubbles=smoothstep(.23,.76,n+.3*(grit.y-.5));
            col=mix(vec3(.095,.32,.39),vec3(.87,1.14,1.27),bubbles);
            a=ends*(.69*lip+.57*churn)*(.39+.61*bubbles)*(1.-smoothstep(.9,1.,abs(p.x)));
          }else{
            // Interrupted wheel scuffs flank a broader belly scrape.
            float offset=abs(x-.54+.039*(grit.y-.5));
            float rut=1.-smoothstep(.023,.15,offset);
            float scrape=1.-smoothstep(.02,.25,x);
            float groove=1.-smoothstep(.008,.046,abs(x-.12));
            float wear=smoothstep(.16,.7,n+.29*(fb.y-.5));
            float dust=.15*(1.-smoothstep(.54,.89,x));
            a=ends*(.38+.58*wear)*(.71*rut+.42*scrape+.21*groove+dust);
            col+=vec3(.074,.047,.025)*(1.-wear);
          }
        }else if(mode>.5){
          a=(1.-smoothstep(.09,.93,r))*(.68+n*.22);
          if(wet>.5){col=vec3(.046,.172,.194);a*=.62;}
        }else if(wet>.5){
          float crest=1.-smoothstep(.004,.091,abs(r-wave.x));
          float echo=1.-smoothstep(.004,.085,abs(r-wave.y));
          float ripple=.5+.5*sin((r-wave.x)*67.+1.32*(n-.5));
          float foam=(1.-smoothstep(.02,wave.x*.65+.03,r))*
            (.26+.74*smoothstep(.32,.76,n+.22*fb.y));
          float rings=crest+.73*wave.z*echo;
          col=mix(vec3(.045,.174,.235),vec3(.81,1.19,1.41),max(ripple,foam));
          a=(foam+rings*(.23+.7*ripple)+.14*(1.-smoothstep(.12,.99,d)))*
            (1.-smoothstep(.86,1.,d));
        }else{
          // A static, broken soot edge remains when the flash and dust die.
          float edge=r+blast*(.18*(fb.y-.5)+.095*(grit.y-.5)+.09*p.x);
          float extent=.1+.27*power+.06*blast;
          float ash=(1.-smoothstep(extent*.14,extent,edge))*(1.-smoothstep(.51,.61,d));
          float heat=wave.z*(1.-smoothstep(.001,.54,r))*power;
          col+=vec3(3.1,.38,.038)*heat;
          a=ash*(.63+.26*n)+heat;
          if(wave.y>0.){
            float delta=r-wave.x+.07*p.x-.044*p.y;
            float rim=1.-smoothstep(.01,.094,abs(delta));
            float dust=wave.y*rim*(.06+.23*fb.y)*(.39+.61*grit.y)*
              (1.-smoothstep(.85,.99,d));
            col=mix(col,vec3(.55,.42,.27),dust/max(.001,a+dust));
            a+=dust;
          }
        }
        gl_FragColor=vec4(col,clamp(a*fade,0.,1.));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(new T.PlaneGeometry(2,2).rotateX(-Math.PI/2),mat);
  mesh.renderOrder=3;
  mesh.name=['impact mark','contact shadow','skid marks'][mode];
  parent.add(mesh);
  return mesh;
}
