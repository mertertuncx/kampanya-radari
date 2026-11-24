// CSS sırası = paketteki kaskad sırası. Jetonlar + temel (reset/yardımcı sınıflar)
// bileşen CSS'inden ÖNCE gelmeli: aksi hâlde aynı özgüllükteki `.label` /
// `:focus-visible` bileşenin kendi renk/boyut/köşe kararlarını sessizce eziyordu.
// print.css ise SONDA kalır (baskıda ekran kromunu gizleyen kuralları kazanmalı).
import './styles/tokens.css'
import './styles/base.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import MotionProvider from './motion/MotionProvider.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import AppCrash from './components/AppCrash.jsx'
import { applyFontStylesheet } from './lib/fonts.js'
import './styles/print.css'

// Web fontları: preload'ı render-bloklamadan stylesheet olarak uygula.
applyFontStylesheet()

// Kök hata sınırı: render'da yakalanmayan bir hata beyaz sayfa bırakmasın —
// MotionProvider dahil tüm ağacı sarar; yedek bağımsızdır (hook/motion yok).
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary fallback={<AppCrash />}>
      <MotionProvider>
        <App />
      </MotionProvider>
    </ErrorBoundary>
  </StrictMode>,
)
