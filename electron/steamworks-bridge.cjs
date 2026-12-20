/**
 * Steamworks SDK Integration Stub (steamworks.js)
 * When ready for Steam Depot upload:
 *   1. npm install steamworks.js electron electron-builder
 *   2. Replace STEAM_APP_ID with your Steamworks Partner AppID (480 = Spacewar test ID)
 */
const STEAM_APP_ID = Number(process.env.STEAM_APP_ID || 480);

function initSteamworks() {
  try {
    // Dynamically required so alpha dev builds run cleanly without native Steam DLLs
    // eslint-disable-next-line global-require
    const steamworks = require('steamworks.js');
    const client = steamworks.init(STEAM_APP_ID);
    steamworks.electronEnableSteamOverlay();
    console.log('[Steamworks] Initialized for user:', client.localplayer.getName());
    return client;
  } catch {
    console.log('[Steamworks] Running in standalone / alpha test mode (Steam client not attached).');
    return null;
  }
}

module.exports = { initSteamworks, STEAM_APP_ID };
