(function () {
  var query = new URLSearchParams(window.location.search)
  // The read-only embed: it takes its theme from the address or the system, and never touches storage.
  var embed = query.has('embed')
  var clear = embed && query.get('background') === '0'
  var media = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)')

  function apply() {
    var theme = media && media.matches ? 'dark' : 'light'
    try {
      var raw = embed ? query.get('theme') : window.localStorage.getItem('archboard-theme')
      if (raw === 'light' || raw === 'dark') theme = raw
    } catch (e) {
      // Storage is blocked: the system theme it is.
    }
    var root = document.documentElement
    var bg = theme === 'dark' ? '#121316' : '#fafafa'
    root.dataset.theme = theme
    root.style.backgroundColor = clear ? 'transparent' : bg
    // A browser paints a frame opaque when its color scheme differs from the iframe element's. 'normal' matches
    // any host page that does not set one, whatever the theme of the diagram.
    root.style.colorScheme = clear ? 'normal' : theme
    if (clear) root.dataset.clear = ''
    var meta = document.querySelector('meta[name="theme-color"]')
    if (meta) meta.setAttribute('content', bg)
  }

  apply()
  // The app follows the system through its own theme code.
  if (embed && media) media.addEventListener('change', apply)
})()
