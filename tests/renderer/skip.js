// Recover the original full-density sampling cost for A/B comparisons.
// All three reads have zero weight at the outer fade limit.
export function transform(source){
  for(const expression of [
    'rangeFade=1.-smoothstep(6700.,23500.,travel)',
    'edge=rise+rangeFade*(frill+fringe)',
    '(.063*(inner.b-.52)+.035*(inner.a-.5))*rangeFade',
    'rangeFade*((curl.b-inner.b)*.99+(curl.a-inner.a)*.59+fringe*4.35)',
    'rangeFade*.42*(curl.g-inner.g)'
  ]){
    if(!source.includes(expression))throw Error('Recheck cloud detail weights before enabling the skip test');
  }
  for(const name of ['curl','lace','inner']){
    // Undo only the range optimization, preserving the low-tier fallback.
    const prefix='vec4 '+name+'='+(name==='lace'?'detailTier<1.?vec4(.5):':'');
    const load=prefix+'rangeFade==0.?vec4(0.):textureLod(noiseTex,whorl';
    if(!source.includes(load))throw Error('Missing cloud sample '+name);
    source=source.replace(load,prefix+'textureLod(noiseTex,whorl');
  }
  return source;
}
