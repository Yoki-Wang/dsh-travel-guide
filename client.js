window.__ModuleLoader__.load({
  id: 'dsh-travel-guide',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const PANEL = 'travel-guide'
    const APP_URL = '/travel-guide/app'

    // The page is the product prototype itself, served verbatim by the host
    // half. Keeping it as its own document means the prototype's CSS, ids and
    // scripts stay untouched, and the next visual pass only edits web/app.html.
    function App() {
      return h('div', {
        style: {
          position: 'relative',
          height: '100%',
          overflow: 'hidden',
          background: '#F4F1EC',
        },
      }, h('iframe', {
        src: APP_URL,
        title: '即刻出发',
        allow: 'geolocation; clipboard-write',
        allowfullscreen: false,
        style: {
          position: 'absolute',
          inset: '0',
          width: '100%',
          height: '100%',
          border: '0',
          display: 'block',
        },
      }))
    }

    function Mark({ size }) {
      return h('svg', {
        xmlns: 'http://www.w3.org/2000/svg',
        width: size || 16,
        height: size || 16,
        viewBox: '0 0 24 24',
        fill: 'none',
        'aria-hidden': 'true',
      },
      h('path', { d: 'M4 18V6l5-2 6 2 5-2v12l-5 2-6-2-5 2Z', stroke: 'currentColor', strokeWidth: 1.6, strokeLinejoin: 'round' }),
      h('path', { d: 'M9 4v12M15 6v12', stroke: 'currentColor', strokeWidth: 1.2, opacity: 0.7 }))
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        const show = (panel) => {
          const layout = ctx.get('layout')
          if (!layout || typeof layout.selectPanel !== 'function') return
          try {
            layout.selectPanel(panel)
          } catch {
            layout.selectPanel(null)
          }
        }
        ctx.slots.inject('main', () => ctx.slots.register(
          { name: 'main', key: PANEL },
          App
        ))
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register(
          { name: 'sidebar.panellist', id: PANEL, order: 30, label: () => '即刻出发' },
          (owner) => h(Mark, { size: owner && owner.size ? owner.size : 18 })
        ))
      },
    }
  },
})
