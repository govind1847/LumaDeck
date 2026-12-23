import React, { memo } from 'react';
import { Snowflake } from 'lucide-react';

function Lights() {
  return <svg className="festoon" viewBox="0 0 400 40" preserveAspectRatio="none">
    <path d="M0 0 Q100 42 200 0 Q300 42 400 0" stroke="currentColor" opacity=".35" fill="none" />
    {Array.from({ length: 20 }, (_, i) => {
      const x = 10 + i * 20;
      const t = (x % 200) / 200;
      const color = ['#ffd783', '#f98078', '#ffedba', '#7bdfcc'][i % 4];
      return <g key={i} transform={'translate(' + x + ' ' + (84*t*(1-t)) + ')'}>
        <path d="M0 0v5" stroke="currentColor" />
        <ellipse cy="7" rx="2.6" ry="3.6" fill={color}
          style={{ color, animationDelay: -i*0.73 + 's' }} />
      </g>;
    })}
  </svg>;
}

// Stable positions keep the snow continuous across telemetry updates.
export const Atmosphere = memo(function Atmosphere({ effect }) {
  if (effect === 'Off') return null;
  const winter = effect === 'Christmas';
  return <div className="atmosphere" aria-hidden="true">
    {winter && <Lights />}
    {[0,1,2].map(depth => (
      <div className={'drift plane-' + depth} key={depth}>
        {Array.from({ length: [42, 23, 10][depth] }, (_, i) => {
          const size = [1.6, 3, 6][depth] * (.75 + (i*17 % 13)/20);
          const duration = [34, 21, 12][depth] + i%7;
          const flake = winter && depth === 2 && i%3 === 0;
          return <i key={i} style={{
            left: (i*61.803 + depth*29) % 100 + '%',
            animationDuration: duration + 's',
            animationDelay: -duration*((i*0.421+depth*.17)%1) + 's',
            '--drift': (i%2 ? 1 : -1)*(8 + 9*depth) + 'px',
            width: size, height: size,
          }}>{flake && <Snowflake size={14} strokeWidth={1.4} />}</i>;
        })}
      </div>
    ))}
  </div>;
});
