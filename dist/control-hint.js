// Match the flight buttons' <kbd> treatment on canvas. A gesture gets the
// touch trigger's ring instead of a key that might look tappable.
export function drawControlHint(c,x,y,width,size,label,...keys){
  c.save();
  c.textBaseline='middle';
  const end=x+width,font=Math.round(size*.83),height=font+6;
  if(keys.length){
    c.font='500 '+font+'px Mono,monospace';
    c.textAlign='center';
    for(const key of keys){
      const w=Math.max(height+2,Math.ceil(key.length*font*.62)+10);
      c.beginPath();c.roundRect(x+.5,y-height*.5+.5,w-1,height-1,3);
      c.fillStyle='#273847b3';c.fill();
      c.strokeStyle='#aec7d949';c.lineWidth=1;c.stroke();
      c.fillStyle='#f5f9fd';c.fillText(key,x+w*.5,y,w-6);
      x+=w+3;
    }
    x+=2;
  }else{
    c.beginPath();c.arc(x+4,y,3,0,Math.PI*2);
    c.strokeStyle='#99ffc1';c.lineWidth=1.5;c.stroke();
    x+=13;
  }
  c.textAlign='left';c.font='600 '+size+'px Cond,sans-serif';
  c.fillStyle='#effaf8';c.fillText(label,x,y,Math.max(1,end-x));
  c.restore();
}
