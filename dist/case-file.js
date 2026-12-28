// The record can be consulted without flying a chapter again. Only disclose
// information already earned in the pilot's original playthrough.
const record=[
  ['Disconnected microphone','The control tower logged a descent in Mina Sato’s voice. Her microphone was unplugged. Both transports and all one hundred patients crossed the ridge.'],
  ['Chair spring','All three transmitters carry the same squeak. It dates the voice to the year the Kestrel sank, when Aster blamed Vey and the two governments stopped sharing a harbor watch.'],
  ['White pennant','A Vey cutter covered a neutral pilot under fire. He got the keeper’s handwritten harbor book off the waterfront before the Sounding Office could seize it.'],
  ['Night payroll','The book records two crews at work on flood night. Director Ivo Rusk swore the second gate was out of service. He had both crews paid.'],
  ['The number under the paint','Four one seven belongs to Palisade. Its pilots wear borrowed Vey markings and draw a wage from the very office that holds the inquiry tapes.'],
  ['Watch log','The ice crew signed off sixty seconds after the official tape ends. Somebody removed the last minute before Sato signed the transcript at nineteen.'],
  ['Survey pilot','Lev Arden built the relays for Palisade. He says their job was to get families to higher ground during floods. He wants protection in exchange for his circuit drawings.'],
  ['A call from the deck','Kite’s brother Tomas was on late watch aboard the Kestrel. He called her before the gate closed. His name appears nowhere in the official passenger count.'],
  ['The missing minute','The keeper gave the ferry another route. Rusk cut the return line and sealed the main gate to protect a town. His report says the second channel was impassable.'],
  ['Two boats','Both boats returned.'],
  ['The dredge cut','The photographs show the channel is deep enough. The harbor book places a crew at its gate. The warning told Kestrel how to reach it.'],
  ['Independent copies','Both weather stations received the uncut tape. For the first time in seven years the two governments can check an order against a source outside the Sounding Office.'],
  ['Two signatures','Aster and Vey signed the deck extension. The ferry has a neutral port and Lev can give evidence without returning to Palisade custody.'],
  ['Eighty-six witnesses','Both gates opened under load. The crossing that Rusk said was impossible brought eighty-six people to shore. Sato will add her own testimony.'],
  ['Correction to the record','The clerk enters Tomas on the Kestrel list. The joint hearing now holds the tape, the gate payroll and the photographs. The strait remains open under the two governments’ signatures.']
];

export function caseEntry(number,flags={}){
  const [title,text]=record[number-1];
  if(number!==10)return {title,text};
  if(flags.boat==='lost')return {title,text:'Both boats took fire. The charts flooded and the wounded rescue crew cannot cover the gates.'};
  return {title,text:flags.boat==='evidence'?
    'The charts survived the attack. Two rescue hands were carried ashore on stretchers. Their launch cannot cover the gates.':
    'The charts went overboard. The rescue launch is intact and its crew can guard the crossing.'};
}

// Brief the player using facts they have already learned, including consequences
// from the first clear. Never reveal the current chapter's evidence in advance.
export function fieldNotes(n,f){
  const [title,text]=brief(n,f??{});
  return {title,text};
}
function brief(n,f){
  switch(n){
    case 1:return ['Your orders','You fly Falcon One on loan to Lume. An old ferry disaster has Aster and Vey close to war. Neither side can refuse a medical flight without breaking the treaty. June Vale, call sign Mercy, is counting on that.'];
    case 2:return ['The joint rescue service','The Sounding Office once put pilots from both countries on a common frequency. Now Director Rusk alone certifies a recording as genuine. Sato needs something he cannot sign away.'];
    case 3:return ['From Cedar Range',f.c02?'Three intact sweeps give you the seawall battery’s position. Look for the launcher on your first pass.':'The tapes survived but the bearing is incomplete. Close on the white pennant for a fix. The Vey cutter is friendly.'];
    case 4:return ['Chain of custody','The keeper writes down every vessel by hand. Neither the rescue service nor its private guards can alter those pages by changing what comes over the air. Protect the charts as well as the book.'];
    case 5:return ['Rules of engagement','The Vey cabinet wants the old inquiry reopened before it signs another treaty. Aster is one hostile tail number away from closing its coast. Your wingmate Kite is a Vey naval pilot.'];
    case 6:return ['Medical flight',f.c01?'Mercy’s two transports came through untouched. June can spare a second crew. Each lift takes four seconds.':'After the close call on North Coast one crew is tied up with the inspection. Allow seven seconds for every lift.'];
    case 7:return ['Surrender protocol',f.c05?'Kite has both tail photographs from the deck. She can flag the forged markings. Watch for the signal before you commit.':'The tail comparison is incomplete. Stay back far enough to see all three aircraft and look for two dips.'];
    case 8:return ['The price of asylum','Vey’s pilots could lose their commissions for bringing an armed contractor across the line. Kite flew last in the formation to make sure Lev could never be mistaken for the pursuer.'];
    case 9:return ['The stolen minute','Sato signed the original inquiry at nineteen. Lev says the Office is still masking that missing minute. His drawing of the hospital grid is seven years old.'];
    case 10:return ['From Frost Crown',f.c06?'The ice crew can delay a gunboat’s next salvo by 24 seconds. You still have to pick a boat. The first one you defend determines who can help you later.':'The lift took fire and the ice crew cannot jam the gunboats. Save the charts for tomorrow’s survey or the launch crew for the ferry crossing.'];
    case 11:return ['Survey materials',(f.c04?'The truck delivered the keeper’s original survey notes. ':'The truck lost the survey notes. ')+(f.boat==='evidence'?'The chart boat gives you an additional fix.':'The charts went overboard with the first hit. Watch for breaks in your coverage.')];
    case 12:return ['Available power',f.c09?'The hospital’s spare circuit can boost both receivers. Hold each upload for 58 seconds.':'The hospital is running on its spare circuit. Each receiver needs 75 seconds. You can break your orbit and resume the upload.'];
    case 13:return ['Deck assignment',f.c08?'Your approach kept Kite’s jet serviceable. She can take the far fighter in the eastern wave. Watch the water for missiles.':'Kite’s jet is still in the depot. You have six missiles for the entire raid. Keep a shot in reserve for the last sea skimmer.'];
    case 14:return ['Passage plan',(f.c11?'Your survey cleared the second gate for an early opening. ':'Wait for the ferry to pass the south gate before signaling the north. ')+(f.boat==='people'?'June’s launch crew can intercept a shot.':'The launch crew is recovering. You are the only cover on the river.')];
    case 15:return ['The last crossing',(f.c13||f.c14?'Kite has a jet for the last crossing. She will cover the second raider.':'Both escort flights are repairing damage. You will face all three raiders alone.')+(f.c14?' The ferry crew can delay the opening shot.':' Get to Mercy quickly.')];
  }
}
