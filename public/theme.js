// Runs before the page shows, so dark mode does not flash white. A file of its own, as inline scripts are blocked.
const saved = localStorage.getItem('theme')
const dark = saved ? saved === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches
document.documentElement.classList.toggle('dark', dark)
