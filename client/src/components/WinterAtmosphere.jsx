import { useEffect, useRef, useState } from 'react';
import winterLampImg from '../assets/winter-lamp.jpg';

export default function WinterAtmosphere() {
  const canvasRef = useRef(null);
  const [hasVideo, setHasVideo] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let animId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;

    const syncSize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    syncSize();
    window.addEventListener('resize', syncSize);

    const flakes = Array.from({ length: 72 }, (_, i) => {
      const depth = i % 3; // 0 = far, 1 = mid, 2 = near
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        r: depth === 2 ? 2.1 + Math.random() * 1.8 : depth === 1 ? 1.3 + Math.random() * 1.2 : 0.8 + Math.random() * 0.9,
        vy: depth === 2 ? 1.15 + Math.random() * 0.7 : depth === 1 ? 0.65 + Math.random() * 0.5 : 0.35 + Math.random() * 0.3,
        vx: -0.35 + Math.random() * 0.85,
        phase: Math.random() * Math.PI * 2,
        baseAlpha: depth === 2 ? 0.62 : depth === 1 ? 0.42 : 0.25,
      };
    });

    const renderFrame = (time) => {
      ctx.clearRect(0, 0, width, height);

      // Approximate streetlamp glow center in the backdrop image
      const lampX = width * 0.51;
      const lampY = height * 0.3;
      const haloRadius = Math.max(220, Math.min(width, height) * 0.42);

      for (const f of flakes) {
        if (!prefersReducedMotion) {
          f.y += f.vy;
          f.x += f.vx + Math.sin(time * 0.0011 + f.phase) * 0.38;

          if (f.y > height + 10) {
            f.y = -10;
            f.x = Math.random() * width;
          }
          if (f.x > width + 10) f.x = -10;
          if (f.x < -10) f.x = width + 10;
        }

        const dx = f.x - lampX;
        const dy = f.y - lampY;
        const dist = Math.hypot(dx, dy);
        const warmth = Math.max(0, 1 - dist / haloRadius);

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r * (1 + warmth * 0.45), 0, Math.PI * 2);

        if (warmth > 0.12) {
          const alpha = Math.min(0.95, f.baseAlpha + warmth * 0.55);
          ctx.fillStyle = `rgba(254, 240, 199, ${alpha})`;
        } else {
          ctx.fillStyle = `rgba(226, 240, 255, ${f.baseAlpha})`;
        }
        ctx.fill();
      }

      if (!prefersReducedMotion) {
        animId = window.requestAnimationFrame(renderFrame);
      }
    };

    animId = window.requestAnimationFrame(renderFrame);

    return () => {
      window.cancelAnimationFrame(animId);
      window.removeEventListener('resize', syncSize);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#030914] select-none"
    >
      {/* Living photo backdrop with slow cinematic drift */}
      <img
        src={winterLampImg}
        alt=""
        className="lamp-kenburns origin-top absolute inset-0 h-full w-full object-cover object-top opacity-90"
      />

      {/* Optional raw MP4 video background if dropped into client/public/bg-winter.mp4 */}
      <video
        autoPlay
        loop
        muted
        playsInline
        poster={winterLampImg}
        onCanPlay={() => setHasVideo(true)}
        onError={() => setHasVideo(false)}
        className={`absolute inset-0 h-full w-full object-cover object-top transition-opacity duration-700 ${hasVideo ? 'opacity-95' : 'opacity-0'
          }`}
      >
        <source src="/bg-winter.mp4" type="video/mp4" />
      </video>

      {/* Warm streetlamp bloom halo */}
      <div
        className="lamp-halo absolute left-[51%] top-[35%] h-[420px] w-[420px] rounded-full blur-3xl"
        style={{
          background:
            'radial-gradient(circle, rgba(254,240,138,0.28) 0%, rgba(245,158,11,0.12) 38%, transparent 72%)',
        }}
      />

      {/* Interactive illuminated snowfall canvas */}
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />

      {/* Subtle readability vignette */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 51% 30%, rgba(4,10,22,0.08) 0%, rgba(3,8,18,0.42) 60%, rgba(2,5,13,0.72) 100%)',
        }}
      />
    </div>
  );
}
