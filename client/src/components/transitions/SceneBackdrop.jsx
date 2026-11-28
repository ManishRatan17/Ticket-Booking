// The ONE environment shared by all four category animations and the Coming soon pages: a twilight
// sky in the brand's colours, stars, a glow on the horizon, two ranges of hills drifting slowly, the
// ground. Each category only places its own moving objects inside (children). Colours: styles/tokens.css.
import './SceneBackdrop.css'

const PETALS = Array.from({ length: 14 }, (_, i) => i)

export function SceneBackdrop({ className = '', children }) {
  return (
    <div className={`scene ${className}`} aria-hidden="true">
      <div className="scene__stars" />
      <div className="scene__glow" />
      <div className="scene__hills scene__hills--far" />
      <div className="scene__hills scene__hills--near" />
      <div className="scene__ground" />
      {/* sakura petals: shown only by the Anime Sakura theme (styles/themes.css) */}
      <div className="scene__petals">
        {PETALS.map((i) => (
          <span key={i} style={{ '--i': i }} />
        ))}
      </div>
      {children}
    </div>
  )
}
