// Room codes (short, easy to read out and type: K7QF) and the secret tokens a player keeps to take their seat back.
const crypto = require('crypto');

// No letters or digits that look alike: no 0/O, 1/I/L, 5/S, 2/Z, 8/B, U/V.
const CODE_LETTERS = 'ACDEFGHJKMNPQRTWXY34679';

function newRoomCode(isTaken, length = 4) {
  for (let tries = 0; tries < 200; tries++) {
    const size = length + Math.floor(tries / 50);   // if four letters keep clashing, use more (never past 6 with 20 rooms)
    let code = '';
    for (let i = 0; i < Math.min(size, 6); i++) code += CODE_LETTERS[crypto.randomInt(CODE_LETTERS.length)];
    if (!isTaken(code)) return code;
  }
  throw new Error('no free room code');
}
// What a player typed, made comparable: capitals, nothing but code letters.
const cleanCode = text => typeof text === 'string' ? text.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) : '';

const newToken = () => crypto.randomBytes(18).toString('base64url');
// Compares a token a client sent with a player's, in time that does not depend on where they first differ.
function sameToken(given, token) {
  if (typeof given !== 'string' || typeof token !== 'string' || given.length !== token.length) return false;
  return crypto.timingSafeEqual(Buffer.from(given), Buffer.from(token));
}
const newSeed = () => 1 + crypto.randomInt(2147483646);

module.exports = { newRoomCode, cleanCode, newToken, newSeed, sameToken, CODE_LETTERS };
