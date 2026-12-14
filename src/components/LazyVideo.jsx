import React, { useEffect, useRef, useState } from "react";

// A muted looping video that downloads only when it comes near the screen, and pauses when it leaves.
// Until then the poster (or nothing) is shown, so pages load fast and phones don't waste data.
export function LazyVideo({ src, poster, className, width, height }) {
  const ref = useRef(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    const video = ref.current;
    if (!video || typeof IntersectionObserver === "undefined") {
      setNear(true);
      return undefined;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setNear(true);
        video.play?.().catch(() => {});
      } else if (!video.paused) {
        video.pause();
      }
    }, { rootMargin: "200px 0px" });
    observer.observe(video);
    return () => observer.disconnect();
  }, []);

  return (
    <video
      ref={ref}
      src={near ? src : undefined}
      poster={poster}
      className={className}
      width={width}
      height={height}
      autoPlay
      muted
      loop
      playsInline
      preload="none"
      aria-hidden="true"
    />
  );
}
