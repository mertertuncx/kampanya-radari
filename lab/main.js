import './lab.css'
import data from './data.json'
import { gsap, reduceMotion, todayTr } from './shared.js'
import signal from './d2-signal.js'
import wallet from './d3-wallet.js'

/** Yönler — sıra = sunum sırası. Her biri mount(el, data) → cleanup döner. */
const DIRECTIONS = [
  { id: 'sinyal', label: 'A · Tek renk sinyal', note: 'Kemik zemin, tek asit sarısı. Dev rakamlar, akan yeni kampanya bandı, geniş/kompakt ızgara.', mod: signal },
  { id: 'cuzdan', label: 'B · Cüzdan', note: 'Her şirket bir kart destesi: dokun, açılsın; kampanyaya dokun, detay kartı büyüsün.', mod: wallet },
]

// Snapshot eskiyse bile bugün (TR) bitmiş kampanya hiçbir yerde canlı görünmez.
const TODAY = todayTr()
const live = { ...data, campaigns: data.campaigns.filter((c) => !c.endDate || c.endDate >= TODAY) }

const stage = document.getElementById('stage')
const tabs = document.querySelector('.lab-bar__tabs')
const note = document.querySelector('.lab-bar__note')
let cleanup = null
let current = null

tabs.innerHTML = DIRECTIONS.map(
  (d) => `<button type="button" role="tab" class="lab-tab" data-id="${d.id}" aria-selected="false">${d.label}</button>`,
).join('')

function show(id) {
  const dir = DIRECTIONS.find((d) => d.id === id) ?? DIRECTIONS[0]
  if (current === dir.id) return
  current = dir.id
  tabs.querySelectorAll('.lab-tab').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.id === dir.id)))
  note.textContent = dir.note
  history.replaceState(null, '', `#${dir.id}`)
  const swap = () => {
    if (cleanup) cleanup()
    stage.replaceChildren()
    stage.dataset.dir = dir.id
    document.documentElement.dataset.dir = dir.id
    window.scrollTo(0, 0)
    cleanup = dir.mod(stage, live) ?? null
  }
  if (reduceMotion() || !stage.firstChild) {
    swap()
    return
  }
  gsap.to(stage, {
    opacity: 0,
    duration: 0.2,
    ease: 'power2.in',
    onComplete: () => {
      swap()
      gsap.to(stage, { opacity: 1, duration: 0.35, ease: 'power2.out' })
    },
  })
}

tabs.addEventListener('click', (e) => {
  const btn = e.target.closest('.lab-tab')
  if (btn) show(btn.dataset.id)
})
window.addEventListener('hashchange', () => show(location.hash.slice(1)))
show(location.hash.slice(1))
