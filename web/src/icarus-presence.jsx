import React from 'react';
import './icarus-presence.css';

// This mark is decorative: existing accessible status text and controls
// convey the actual state independently of color, motion or artwork.
export function PresenceMark({className=''}) {
  return <i className={`presence-mark ${className}`} aria-hidden="true"/>;
}

export function PresenceFrame({motion='idle'}) {
  return <span className="presence-diamond" data-presence-state={motion} aria-hidden="true">
    <span className="presence-diamond-inner"/>
  </span>;
}
