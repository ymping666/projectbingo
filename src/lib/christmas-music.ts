import type { Template } from './templates';

export const christmasMusicId = 'christmas-music-bingo';
export const christmasMusicCardCount = 12;

export const christmasMusicTemplate: Template = {
  id: christmasMusicId,
  name: 'Christmas Music',
  seoTitle: 'Free Printable Christmas Music Bingo Cards',
  icon: '♫',
  size: 3,
  category: 'Celebrations',
  mode: 'observed',
  description:
    'Print 12 Christmas Music Bingo cards with a song checklist and rules, or customize the 28-title list for your own holiday playlist.',
  tip: 'Shuffle the songs in your own player and play the same length of clip each time. Mark each title after it plays and keep track of the songs on the host checklist.',
  words: [
    'Jingle Bells',
    'Deck the Halls',
    'Silent Night',
    'Joy to the World',
    'O Christmas Tree',
    'The First Noel',
    'We Three Kings',
    'O Holy Night',
    'Carol of the Bells',
    'Away in a Manger',
    'Little Drummer Boy',
    'Silver Bells',
    'Good King Wenceslas',
    'Blue Christmas',
    'White Christmas',
    'I Saw Three Ships',
    'Jolly Old Saint Nicholas',
    'Up on the Housetop',
    'Winter Wonderland',
    'Sleigh Ride',
    'Frosty the Snowman',
    'Here Comes Santa Claus',
    'Let It Snow!',
    'Holly Jolly Christmas',
    'Feliz Navidad',
    'Last Christmas',
    'Jingle Bell Rock',
    'The Christmas Song',
  ],
  notes: [
    'Use the printable pack for up to 12 players. Give each player a different card and keep the song checklist by your music player. Pick recordings your group is likely to recognize.',
    'Play songs in any order without repeats. For a more accessible round, reveal the title after each clip. Use your checklist to verify every marked song in a claimed row, column or diagonal.',
    'Customize the cards for a bigger group. For a longer round, try a 5 × 5 grid with one card per sheet to give song titles more room.',
  ],
  relatedIds: ['christmas-bingo', 'music-bingo', 'winter-bingo'],
};
