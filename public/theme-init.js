(function () {
  var theme = 'light'
  var prefersDark = Boolean(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches)
  try {
    var raw = window.localStorage.getItem('archboard-theme')
    if (raw === 'light' || raw === 'dark') theme = raw
    else if (prefersDark) theme = 'dark'
  } catch (e) {
    if (prefersDark) theme = 'dark'
  }
  var root = document.documentElement
  var bg = theme === 'dark' ? '#121316' : '#fafafa'
  root.dataset.theme = theme
  root.style.backgroundColor = bg
  root.style.colorScheme = theme
  var meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', bg)
})()
