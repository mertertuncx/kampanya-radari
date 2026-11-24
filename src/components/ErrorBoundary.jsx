import { Component } from 'react'

/**
 * Küçük hata sınırı — bir alt-ağaç render'da patlarsa (ya da lazy chunk
 * yüklenemezse) `fallback` gösterir (varsayılan: null); sayfanın geri kalanı
 * etkilenmez. Hata YUTULMAZ: `globalThis.reportError` ile tarayıcının global
 * hata kanalına iletilir (konsol / izleme aracı görür; src'de console yasak).
 *
 * @extends {Component<{ fallback?: import('react').ReactNode, children?: import('react').ReactNode }, { failed: boolean }>}
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { failed: false }
  }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error) {
    globalThis.reportError?.(error)
  }

  render() {
    if (this.state.failed) return this.props.fallback ?? null
    return this.props.children
  }
}
