// Keep the relay captions and their offsets in radio/relay.mp3 together.
// The short identifiers are also used by the closing film and replay tools.
export const relayText={
  relayIntro:'Engineer · It only works when I can see the bottom of your jet. Follow the river.',
  relayLost:'Engineer · Signal dropped. Low over the river, hit Boost!',
  relay1:'Scout · Heard you! Follow the left bank to the bend.',
  relay2:'Medic · The avalanche cut the road. We’re on foot now.',
  relay3:'Lines crew · Cables ahead. Stay low under the sag.',
  relay4:'Scout · Hard right. I can see your wing through the mist.',
  relay5:'Driver · The bridge is still standing. Take the high window.',
  relay6:'Engineer · Clear of the bridge. The other team can hear us.',
  relay7:'Medic · We’ve got the stretcher over the ice.',
  relay8:'Scout · Left wall dropped away. Right turn after the notch.',
  relay9:'Engineer · Last packet ahead. Let me hear the count.',
  relay10:'Medic · That’s everyone. We can hear both sides.',
};
export const relayCalls={
  relayIntro:[0, 3.78],
  relayLost:[4, 3.08],
  relay1:[12.70, 2.47],
  relay2:[15.39, 2.89],
  relay3:[18.50, 2.61],
  relay4:[21.33, 2.71],
  relay5:[24.26, 2.55],
  relay6:[7.3, 2.68],
  relay7:[27.03, 2.04],
  relay8:[29.29, 3.54],
  relay9:[10.2, 2.28],
  relay10:[33.05, 2.73],
};
for(const [key,line] of Object.entries(relayText))relayCalls[line]=relayCalls[key];
