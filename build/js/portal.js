// Poki / CrazyGames SDK integration. The standalone build runs without any SDK.
'use strict'
const Portal = (() => {
  let sdk = null, platform = 'standalone', ready = false, playing = false, lastBreak = 0
  async function init() {
    try {
      if (window.PokiSDK) { platform = 'poki'; sdk = window.PokiSDK; await sdk.init() }
      else if (window.CrazyGames && window.CrazyGames.SDK) {
        platform = 'crazygames'; sdk = window.CrazyGames.SDK; await sdk.init()
        try { if (sdk.game.settings && sdk.game.settings.muteAudio) Sound.setMuted(true); sdk.game.addSettingsChangeListener && sdk.game.addSettingsChangeListener(s => Sound.setMuted(!!s.muteAudio)) } catch (e) { }
        try { sdk.game.loadingStart && sdk.game.loadingStart() } catch (e) { }
      }
      ready = !!sdk
    } catch (e) { console.warn('Portal SDK unavailable; running standalone.', e); sdk = null; ready = false; platform = 'standalone' }
  }
  function loaded() {
    if (!ready) return
    try { platform === 'poki' ? sdk.gameLoadingFinished() : sdk.game.loadingStop && sdk.game.loadingStop() } catch (e) { }
  }
  function gameplay(on) {
    if (!ready || playing === on) return
    playing = on
    try { const target = platform === 'poki' ? sdk : sdk.game; on ? target.gameplayStart() : target.gameplayStop() } catch (e) { }
  }
  // Ad between flights. Resolves when the game may continue. Poki and CrazyGames cap the ad
  // frequency themselves, so every natural break is offered to them.
  async function commercialBreak() {
    if (!ready) return
    lastBreak = performance.now()
    gameplay(false); Sound.suspend()
    try {
      if (platform === 'poki') await sdk.commercialBreak()
      else await new Promise(res => sdk.ad.requestAd('midgame', { adStarted() { }, adFinished: res, adError: res }))
    } catch (e) { }
    Sound.resume()
  }
  // Rewarded ad. Resolves true when the reward should be granted.
  async function rewarded() {
    if (!ready) return true // standalone/dev builds grant the reward directly
    gameplay(false); Sound.suspend()
    let ok = false
    try {
      if (platform === 'poki') ok = await sdk.rewardedBreak()
      else ok = await new Promise(res => sdk.ad.requestAd('rewarded', { adStarted() { }, adFinished: () => res(true), adError: () => res(false) }))
    } catch (e) { ok = false }
    Sound.resume()
    return !!ok
  }
  function happy() { try { if (platform === 'crazygames') sdk.game.happytime() } catch (e) { } }
  return { init, loaded, gameplay, commercialBreak, rewarded, happy, get platform() { return platform }, get ready() { return ready } }
})()
