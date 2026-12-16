// Poki / CrazyGames SDK integration. The standalone build runs without any SDK.
// Portal rules this follows (Poki requirements + CrazyGames requirements):
// - gameplayStart/Stop never fire twice in a row, and no events fire while an ad plays.
// - The game is paused, muted and its UI blocked while an ad shows; on CrazyGames audio is muted
//   when the ad actually starts (adStarted), not when it is requested.
// - A reward is granted only when the ad finished; never on an error or with an ad blocker.
// - When ads are unavailable (CrazyGames Basic Launch, ad blocker, a no-ads build) rewarded
//   buttons are hidden instead of being shown without effect.
// - CrazyGames: progress is saved with the SDK Data module, the muteAudio setting wins over the
//   game's own sound toggle, and touch controls follow the SDK's device type.
'use strict'
const Portal = (() => {
  const SAVE_KEY = 'skybreak2'
  let sdk = null, platform = 'standalone', ready = false, playing = false, inAd = false
  // Rewarded ads: true = available, false = not (button hidden). A build can ship without ads.
  let rewardOK = !window.SKYBREAK_NO_ADS, cgMuted = false
  async function init() {
    try {
      if (window.PokiSDK) { platform = 'poki'; sdk = window.PokiSDK; await sdk.init() }
      else if (window.CrazyGames && window.CrazyGames.SDK) {
        platform = 'crazygames'; sdk = window.CrazyGames.SDK; await sdk.init()
        try { sdk.game.loadingStart && sdk.game.loadingStart() } catch (e) { }
        try {
          cgMuted = !!(sdk.game.settings && sdk.game.settings.muteAudio); if (cgMuted) Sound.setMuted(true)
          sdk.game.addSettingsChangeListener && sdk.game.addSettingsChangeListener(s => { cgMuted = !!s.muteAudio; Sound.setMuted(cgMuted) })
        } catch (e) { }
        // Touch controls by the platform's device type, not by touch detection.
        try { const t = sdk.user.systemInfo.device.type; if (t) { Input.setTouch(t !== 'desktop'); if (typeof Game !== 'undefined' && Game.resize) Game.resize() } } catch (e) { }
        // Cloud progress (Data module): the platform copy wins over this browser's copy.
        try { const s = sdk.data.getItem(SAVE_KEY); if (s) Object.assign(save, JSON.parse(s)); else sdk.data.setItem(SAVE_KEY, JSON.stringify(save)) } catch (e) { }
        try { if (await sdk.ad.hasAdblock()) rewardOK = false } catch (e) { }
      }
      ready = !!sdk
    } catch (e) { sdk = null; ready = false; platform = 'standalone' }
    if (window.SKYBREAK_NO_ADS) rewardOK = false
  }
  // Called by store(): keep the platform copy of the save in step.
  function persist(json) { if (platform === 'crazygames' && ready) try { sdk.data.setItem(SAVE_KEY, json) } catch (e) { } }
  function loaded() {
    if (!ready) return
    try { platform === 'poki' ? sdk.gameLoadingFinished() : sdk.game.loadingStop && sdk.game.loadingStop() } catch (e) { }
  }
  // auto: a pause caused by the tab losing focus. CrazyGames asks for no events on focus changes.
  function gameplay(on, auto) {
    if (!ready || playing === on || inAd) return
    if (auto && platform === 'crazygames') return
    playing = on
    try { const target = platform === 'poki' ? sdk : sdk.game; on ? target.gameplayStart() : target.gameplayStop() } catch (e) { }
  }
  // Transparent layer that swallows clicks while an ad plays.
  function block(on) {
    let el = document.getElementById('adBlock')
    if (!el) { el = document.createElement('div'); el.id = 'adBlock'; el.style.cssText = 'position:fixed;inset:0;z-index:9999;background:transparent'; document.body.appendChild(el) }
    el.hidden = !on
  }
  function adStart() { Sound.suspend() }
  function adEnd() { inAd = false; block(false); Sound.resume() }
  // Ad at a natural break (between flights). The platforms cap the frequency themselves.
  async function commercialBreak() {
    if (!ready || window.SKYBREAK_NO_ADS) return
    gameplay(false); inAd = true; block(true)
    try {
      if (platform === 'poki') { adStart(); await sdk.commercialBreak() }
      else await new Promise(res => sdk.ad.requestAd('midgame', { adStarted: adStart, adFinished: res, adError: res }))
    } catch (e) { }
    adEnd()
  }
  // Rewarded ad. Resolves true only when the ad was watched and the reward should be granted.
  async function rewarded() {
    if (!rewardOK) return false
    if (!ready) return true // standalone builds without a portal grant the reward directly
    gameplay(false); inAd = true; block(true)
    let ok = false
    try {
      if (platform === 'poki') { adStart(); ok = await sdk.rewardedBreak() }
      else ok = await new Promise(res => sdk.ad.requestAd('rewarded', {
        adStarted: adStart, adFinished: () => res(true),
        adError: err => { const c = err && err.code; if (c === 'adsDisabled' || c === 'adblock') rewardOK = false; res(false) }
      }))
    } catch (e) { ok = false }
    adEnd()
    if (!rewardOK) document.dispatchEvent(new Event('rewardunavailable'))
    return !!ok
  }
  function happy() { try { if (platform === 'crazygames') sdk.game.happytime() } catch (e) { } }
  return {
    init, loaded, gameplay, commercialBreak, rewarded, happy, persist,
    get platform() { return platform }, get ready() { return ready }, get rewardOK() { return rewardOK }, get cgMuted() { return cgMuted }
  }
})()
