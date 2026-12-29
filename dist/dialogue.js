import {satoVoices} from './sato-voices.js';
import {mercyVoices} from './mercy-voices.js';
import {kiteVoices} from './kite-voices.js';
import {levVoices} from './lev-voices.js';
import {keeperVoices} from './keeper-voices.js';
import {ruskVoices} from './rusk-voices.js';
import {sortieVoices} from './sortie-voices.js';
import {tugVoices,finchVoices,overwatchVoices} from './crew-voices.js';

// Index by exact caption. The audio itself is fetched only for the active cast.
export const dialogue=[
  {file:'ninth-sato',cues:satoVoices},
  {file:'mercy',cues:mercyVoices},
  {file:'kite',cues:kiteVoices},
  {file:'lev',cues:levVoices},
  {file:'keeper',cues:keeperVoices},
  {file:'rusk',cues:ruskVoices},
  {file:'sorties',cues:sortieVoices,flights:[20,22,25]},
  {file:'tug',cues:tugVoices,flights:[21]},
  {file:'finch',cues:finchVoices,flights:[23]},
  {file:'overwatch',cues:overwatchVoices,flights:[0]},
];
