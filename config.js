/* Daun Royale client configuration. */
/* Address of the multiplayer server. When the server serves this page, use the
 * current origin by default. For separate static hosting or cloud backend,
 * set window.SERVER_URL = 'https://daun-royale.example.com'; before this script. */
const loc = window.location || {};
const servedOverHttp = loc.protocol === 'http:' || loc.protocol === 'https:';
const sameOrigin = servedOverHttp ? loc.origin : '';

// Do not overwrite an explicitly configured backend address.
const SERVER_URL = window.SERVER_URL || sameOrigin || 'http://localhost:3000';

window.SERVER_URL = SERVER_URL;
