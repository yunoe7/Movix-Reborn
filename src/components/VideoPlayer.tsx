import React from 'react';
import { getFrembedBase } from '../utils/frembedConfig';

interface VideoPlayerProps {
  movieId: string;
  nextMovie?: any;
}

/**
 * Frembed owns its internal player UI. Keep the external frame fluid so it
 * scales with the available width on phones instead of forcing a desktop
 * 500px height into a narrow viewport.
 */
const VideoPlayer: React.FC<VideoPlayerProps> = ({ movieId }) => (
  <div className="relative w-full overflow-hidden rounded-xl bg-black aspect-video">
    <iframe
      title="Lecteur vidéo"
      src={`${getFrembedBase()}/api/film.php?id=${encodeURIComponent(movieId)}`}
      className="absolute inset-0 h-full w-full border-0"
      allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
      allowFullScreen
      referrerPolicy="strict-origin-when-cross-origin"
      scrolling="no"
      style={{ overflow: 'hidden' }}
      sandbox="allow-scripts allow-same-origin allow-forms allow-presentation"
    />
  </div>
);

export default VideoPlayer;
