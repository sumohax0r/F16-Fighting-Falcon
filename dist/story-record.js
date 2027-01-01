// Pre-flight copy may use only earlier chapters, even on a replay with a full save.
// All branch text is authored here. No profile strings enter the HTML.
export function campaignBrief(c,flags){
  const f=flags??{};
  switch(c.number){
    case 1:return 'Lume’s island clinics are down to hours of oxygen. Vey has the plant. Aster owns the runway. June Vale has counted a hundred patients twice and two uninvited aircraft once. You’re her neutral escort, Falcon One.';
    case 2:return 'Mina Sato heard herself try to kill a hundred patients. If she reports a stolen voice, the Sounding Office gets to decide whether she’s lying. Bring her the noise underneath the words.';
    case 3:return 'The harbor pilot has the keeper’s only copy of the watch book. '+(f.c02?
      'Your three sweeps put the seawall launcher on the sight. Hit it before the cutter runs out of interceptors.':
      'Cedar Range left a gap in the bearing. Close to 3.3 NM of his white pennant for a fix. The Vey cutter is friendly.');
    case 4:return 'Seven years of harbor entries fit in a biscuit tin. The charts don’t. One hit soaks them. '+(f.c03?
      'The pilot is back on the water drawing fire. You have 12 extra seconds before the first rocket.':
      'The pilot’s boat is in dry dock. The drivers have to cross the levee in plain sight.');
    case 5:return 'Aster wants to close the strait. One hostile jet in Vey colors will settle the vote. Kite needs a picture of a genuine tail to put beside the one you’re chasing. Get it before the patrol turns.';
    case 6:return 'Both borders closed overnight. June invoked the rescue clause to reach three technicians trapped under the hut. '+(f.c01?
      'Both transports passed inspection. June can send a second crew, cutting each lift to four seconds.':
      'One crew is still with the transports after the ridge crossing. Each lift will take seven seconds.');
    case 7:return 'A shoot order bears Sato’s seal. One of the three pilots has stripped his rails and wants asylum. '+(f.c05?
      'Kite can match the interceptors to your tail file for early warning. Only the double dip identifies the surrender.':
      'Without a tail comparison the interceptors will be close before you see them. Look for the double dip.');
    case 8:return 'Kite risked her commission flying last so nobody could mistake Lev for a pursuer. '+(f.c07?
      'He wrote down the heading you held together. Now it’s Kite who needs a wing to follow.':
      'The moment Lev crossed, her oil warning came on. She needs a clear line around the cape.');
    case 9:return 'Link first under ridge fire to keep the ward on mains and shorten both mountain uploads. Direct silences the ridge after West, but puts the ward on batteries. '+(f.c07?
      'Lev helped the staff find 20 extra seconds of reserve.':'The staff have only the bedside batteries.');
    case 10:return 'Left saves June’s crew. They can stop one missile at the gates. Right buys 180 m more camera coverage per bank at dawn. '+(f.c04?
      'The book truck already brought one fix.':'The truck charts were ruined. This is your last fix.')+(f.c06?
      ' The ice crew buys 24 seconds on reloads.':' The ice crew is grounded.');
    case 11:return 'Rusk swore this channel was mud. '+(f.boat==='evidence'?
      'June’s wounded crew asked to see what the charts bought you. The survey boat adds a fix.':
      f.boat==='people'?'June’s crew is fitting out for the gates. The survey boat lost its charts.':
      'Both boats took fire. June’s crew is in the ward.')+
      (f.c04?' The book truck gives you another 180 m on each side.':' The truck charts are unreadable.')+' Reach 90% on both banks to open the north gate early.';
    case 12:return 'Rusk controls the switchboard. Fishing crews check a doubtful report by asking the weather station across the pass to read it back. Send the warning to both. '+(f.c09?
      'The ward can spare power. Allow 58 seconds per mast.':'The ward batteries are recharging. Allow 75 seconds per mast.');
    case 13:return 'If the deck lease lapses at sunset, Rusk keeps control of the harbor audit. '+(f.c08?
      'Kite’s jet is back on the line. She’ll take the far fighter.':'Kite’s jet is in the depot. Keep a missile for the last skimmer.')+
      (f.c12?' Your clear radio check saved Vey 30 seconds of holding fuel.':' Vey is already burning holding fuel.');
    case 14:return 'The ferry is carrying 86 witnesses into the gates that took the Kestrel. '+(f.c11?
      'Your survey cleared the north gate for an early signal.':'Wait until the bow passes the south gate to signal the north.')+
      (f.boat==='people'?' June’s launch can intercept one shot.':' The launch crew is still recovering. Every missile is yours.');
    case 15:return 'Same turn, same false clearance. This time the original tape is on your knee. '+(f.c14?
      'The ferry crew will delay the first shot by 7.5 seconds. Kite has your wing.':
      f.c13?'The ferry crew stayed behind for repairs. The deck can still launch Kite.':'Repairs have tied up both crews. You face all three raiders alone.')+' Bring the tape home to Sato on 36.';
    default:return c.intro;
  }
}

// Written material follows the recorded radio takes. Rebuild it from the same
// flags as the flight, so old saves and alternate replay outcomes work alike.
const note=(source,text)=>({source,text});
export function storyLetters(number,flags){
  const f=flags??{},clean=f['c'+String(number).padStart(2,'0')];
  if(typeof clean!=='boolean')return [];
  switch(number){
    case 1:return [note('June Vale · Patient manifest',clean?
      'All hundred signed in. Both crews free for rescue duty. The woman in seat six wants the name of the pilot who showed us which way was up.':
      'All hundred signed in. I left one crew with the inspectors. The woman in seat six made me promise to thank the pilot she could see out her window.')];
    case 2:return [note('Mina Sato · Tape sleeve',clean?
      'I used to sit right on the edge to keep that chair quiet. Thank goodness I leaned back. The boat got a bearing on the Port Alder guns, too.':
      'The boat couldn’t pin down the guns. But that spring came through three times. I’d know it in my sleep. I was nineteen the last time I sat in that chair.')];
    case 3:return [note('Harbor pilot · Pennant hem',clean?
      'Vey cutter 61. If the Office asks who fired first, tell them who caught the shell. I’m taking the boat upriver to draw the guns off your trucks.':
      'Vey cutter 61. I wrote it here before they hauled my boat out for repairs. The papers will say Vey fired on the harbor. I want the crew named for what they saved.')];
    case 4:return [note('Keeper · Inside the tin',clean?
      'The charts are dry. Look where the surveyor rested his cup. That brown ring goes right across the second gate. I made him buy me a new set. I kept these too.':
      'The charts ran blue down the cab door. The tin held. I can still read the two gate crews’ wages, right down to the half hour they docked me for supper.')];
    case 5:return [note('Kite · Back of the photograph',clean?
      'Two prints, side by side. My squadron paints the band over the rivets. Palisade left a row bare. I can pick them out early next time.':
      'PA-417 is legible. The deck won’t certify a match to our patrol, so we’ll have to get close again. My mother saw those bands on the news. She asked if it was me.')];
    case 6:return [note('June Vale · Rescue Six log',clean?
      'Three aboard. First thing the youngest asked for was a radio. I offered him a call home. He wanted to know which frequency the gunboats use.':
      'Three aboard. The youngest sat on the hangar floor beside the hole in the helicopter. He kept his thumb on the last line of the log until I signed for it.')];
    case 7:return [note('Lev Arden · Asylum application',clean?
      'Eight seconds in formation. Long enough to get my hands steady. I drew the hospital feeders for your crew and marked the loads the nurses can shed.':
      'The form asks who brought me across. I wrote Falcon One. It asks who built the transmitters. I had to borrow another pen before I could write my own name.')];
    case 8:return [note('Kite · Unsent letter',clean?
      'Mum, the jet will fly again. Mina asked what Tomas said when he called from the deck. I couldn’t tell her it was just “Do we need milk?”':
      'Mum, they’re keeping the jet in the depot. I told Mina that Tomas rang to ask if we needed milk. I still can’t remember if I said goodbye.')];
    case 9:return [note('Night sister · Ward register',clean?
      'The lamps stayed on through the strike. Our spare circuit is yours for the pass. In the cot by the window, a girl born at 20:51 slept through the whole thing.':
      'We counted the seconds on the battery dial. Then the corridor lit up and somebody laughed. The girl born at 20:51 was still asleep. We’ll need the spare circuit to recharge.')];
    case 10:return [f.boat==='people'?
      note('June Vale · Duty roster','I put the launch crew down for the crossing. The surveyor stood beside me wringing water out of an empty chart case. I gave him the pencil. He’s drawing what he remembers.'):
      f.boat==='evidence'?note('June Vale · Duty roster','I crossed two names off the launch roster. One of them made me bring the chart to his bed. He wants to see where you’ll fly in the morning.'):
      note('June Vale · Duty roster','Both boats limped in. The charts are pulp. The launch crew is in the ward next to the surveyor. I counted every wet pair of boots outside. Everyone’s here.')];
    case 11:return [note('Kite · Contact sheet',clean?
      'I set the dividers to the width of the Kestrel and walked them down your photographs. She fits. The gate crew signed off on an early opening. I tried it once more anyway.':
      'I set the dividers to the width of the Kestrel. She fits. There are gaps where the gate crew will have to take soundings. I keep going back to the narrowest part. She fits.')];
    case 12:return [note('Mina Sato · Listening desk',clean?
      'West Ice in one ear. East Ice in the other. I lined up the two squeaks and heard one chair. Your jet came back clean enough to clear Vey’s route before they took off.':
      'I heard the hit on both receivers. I had to take the headphones off. When I put them back on, the two stations were reading the warning to each other.')];
    case 13:return [note('Deck officer · Lease addendum',clean?
      'Signed against a toolbox lid in the rotor wash. Lume gets to appoint its own auditor. Deck and helicopter clear for duty. Kite has already penciled herself in for North Coast.':
      'Signed against a toolbox lid while we called for repairs. No fighter spare for North Coast yet. At the bottom of the page, in very small print, Lume gets to appoint its own auditor.')];
    case 14:return [note('Keeper · Harbor book',clean?
      'Eighty-six ashore. Hull sound. Crew released for North Coast. I turned the page for Mina and found her name already there, practicing her signature in the margin seven years ago.':
      'Eighty-six ashore. Crew staying to patch the hull. Mina asked if I had room for one more name. I turned to a fresh page. She can have as much room as she likes.')];
    case 15:return [
      note('June Vale · North Coast',clean?
        'Both aircraft cleared for service. I caught up with the woman from seat six. I told her your call sign. She said she knew that. She wanted your name.':
        'Maintenance took the keys. I walked the tape in with you. Outside the hearing room a woman from seat six was waiting to meet the pilot who led us over the ridge.'),
      note('Public inquiry · Six weeks later',f.boat==='evidence'?
        'The survey chart and your photographs put the second channel on the public record. From the front row, two men on crutches watched Lev trace the line Rusk cut.':
        f.boat==='people'?
        'June’s launch crew took the inquiry through both gates. At the narrowest point they stopped the engines and let the current carry them through. Lev marked the cut line under oath.':
        'With the charts lost and the launch crew recovering, the clerk laid your two strips of film beside the harbor book. Lev marked the cut line under oath.'),
      note('Lume audit · Finding 01',f.c04?
        'The gate on the dry charts led auditors to a second set of books. Rusk diverted the gate budget to Palisade. Opening the channel would have exposed his accounts. Lume now holds the books.':
        'The truck charts were lost, but the night payroll led the auditors to a second set of books. Rusk paid Palisade with the gate budget. The Office lost control of the harbor.'),
      note('Kite · First sailing','Mina took the late watch. Two clerks on opposite shores read the list to each other, right down to the last deckhand. Mum and I took the ferry. We bought milk on the way home.')
    ];
    default:return [];
  }
}
