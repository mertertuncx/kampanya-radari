import { Component } from 'react'

/**
 * Küçük hata sınırı — bir alt-ağaç render'da patlarsa `fallback` gösterir
 * (varsayılan: null). Lazy WebGL chunk'ı yüklenemez/patlar ise hero'nun statik
 * poster'a düşmesini sağlar; sayfanın geri kalanı etkilenmez.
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

  componentDidCatch() {
    // Sessizce yutulur: fallback gösterilir, kullanıcı akışı bozulmaz.
  }

  render() {
    if (this.state.failed) return this.props.fallback ?? null
    return this.props.children
  }
}
